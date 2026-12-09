import request from 'supertest';
import { createTestApp, seedPeople, TestContext } from './helpers';

describe('history and search', () => {
  let ctx: TestContext;
  const server = () => ctx.app.getHttpServer();

  const go = (person: string, address: string, via = 'typed') =>
    request(server()).post(`/people/${person}/navigate`).send({ address, via });
  const searchFor = (person: string, q: string) => request(server()).post(`/people/${person}/search`).send({ q });
  const publish = (address: string, html: string, authorId = 'ada') =>
    request(server()).post('/sites').send({ address, html, authorId }).expect(201);
  const history = (person: string, qs = '') => request(server()).get(`/people/${person}/history${qs}`);

  beforeAll(async () => {
    ctx = await createTestApp();
    await seedPeople(ctx);
    await publish('tidepool.zz', '<title>Tidepool</title><p>Anemones and starfish cling to the rocks while the sea is out.</p>');
    await publish('lighthouse.zz', '<title>The Lighthouse</title><p>A keeper tends the lamp. Once a tidepool formed on the rocks beneath it.</p>');
    await publish('saltworks.zz', '<title>Saltworks</title><p>Seawater is left in shallow pans until only salt remains.</p>');
    await publish('cooking.zz', '<title>Tidepool Recipes</title><p>Nothing here concerns the shore at all.</p>');
  });
  afterAll(() => ctx.close());

  describe('history', () => {
    it('lists arrivals newest first with how each was reached', async () => {
      for (const [a, via] of [['tidepool.zz', 'typed'], ['saltworks.zz', 'link'], ['nope.zz', 'link'], ['tidepool.zz', 'history']]) {
        ctx.clock.advance(60_000);
        await go('ada', a, via).expect(200);
      }
      const { body } = await history('ada').expect(200);
      expect(body.items.map((i: { address: string }) => i.address)).toEqual(['tidepool.zz', 'nope.zz', 'saltworks.zz', 'tidepool.zz']);
      expect(body.items.map((i: { via: string }) => i.via)).toEqual(['history', 'link', 'link', 'typed']);
      expect(body.items.map((i: { found: boolean }) => i.found)).toEqual([true, false, true, true]);
      expect(body.items[0].title).toBe('Tidepool');
      expect(body.nextCursor).toBeNull();
    });

    it('is per person', async () => {
      await go('bo', 'saltworks.zz');
      const bo = (await history('bo').expect(200)).body.items;
      const ada = (await history('ada').expect(200)).body.items;
      expect(bo).toHaveLength(1);
      expect(ada).toHaveLength(4);
      await history('nobody').expect(404);
    });

    it('pages through with a cursor without skipping or repeating, even with identical timestamps', async () => {
      // 12 arrivals, several sharing one millisecond
      for (let i = 0; i < 12; i++) {
        if (i % 3 === 0) ctx.clock.advance(1000);
        await go('bo', i % 2 ? 'tidepool.zz' : 'saltworks.zz').expect(200);
      }
      const all = (await history('bo', '?limit=200').expect(200)).body.items;
      expect(all).toHaveLength(13);

      const ids: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const { body }: { body: { items: { id: string }[]; nextCursor: string | null } } = await history(
          'bo',
          `?limit=5${cursor ? `&before=${cursor}` : ''}`,
        ).expect(200);
        ids.push(...body.items.map((i) => i.id));
        cursor = body.nextCursor;
        pages++;
      } while (cursor);
      expect(pages).toBe(3);
      expect(ids).toEqual(all.map((i: { id: string }) => i.id));
      expect(new Set(ids).size).toBe(13);
    });

    it('ignores a garbage cursor instead of failing', async () => {
      await history('bo', '?before=%%%').expect(200);
    });
  });

  describe('search', () => {
    it('finds pages by what is written in them, not just their titles', async () => {
      const { body } = await searchFor('ada', 'starfish').expect(200);
      expect(body.current.kind).toBe('search');
      expect(body.current.results.map((r: { address: string }) => r.address)).toEqual(['tidepool.zz']);
      expect(body.current.results[0].snippet.toLowerCase()).toContain('starfish');
    });

    it('is stemmed, so plurals and singulars find each other', async () => {
      const { body } = await searchFor('ada', 'anemone').expect(200);
      expect(body.current.results.map((r: { address: string }) => r.address)).toEqual(['tidepool.zz']);
    });

    it('ranks a title match above a body match', async () => {
      const { body } = await searchFor('ada', 'tidepool').expect(200);
      const addresses = body.current.results.map((r: { address: string }) => r.address);
      expect(addresses).toHaveLength(3);
      expect(addresses.slice(0, 2).sort()).toEqual(['cooking.zz', 'tidepool.zz']); // title hits
      expect(addresses[2]).toBe('lighthouse.zz'); // body-only hit comes after
    });

    it('returns nothing for a word nobody wrote, and rejects an empty query', async () => {
      const { body } = await searchFor('ada', 'zeppelin').expect(200);
      expect(body.current.results).toEqual([]);
      await searchFor('ada', '   ').expect(400);
    });

    it('only searches the current revision of a site', async () => {
      await publish('mutable.zz', '<p>Contains the word quokka.</p>');
      expect((await searchFor('ada', 'quokka')).body.current.results).toHaveLength(1);
      await publish('mutable.zz', '<p>Now it is about wombats.</p>');
      expect((await searchFor('ada', 'quokka')).body.current.results).toHaveLength(0);
      expect((await searchFor('ada', 'wombat')).body.current.results).toHaveLength(1);
    });

    it('treats the results as plain text, never markup', async () => {
      await publish('markup.zz', '<p>Let us discuss unusualword: &lt;img src=x onerror=alert(1)&gt; in prose.</p>');
      const { body } = await searchFor('ada', 'unusualword').expect(200);
      expect(body.current.results[0].snippet).toContain('<img src=x onerror=alert(1)>'); // literal text; the client renders text nodes only
    });

    describe('as a stop in the session', () => {
      it('is a session entry, and back returns to the same results after the web changes', async () => {
        await go('ada', 'saltworks.zz').expect(200);
        const results = (await searchFor('ada', 'salt').expect(200)).body;
        expect(results.current.address).toBe('');
        expect(results.current.title).toBe('Search: salt');
        const frozen = results.current.results;

        await go('ada', frozen[0].address, 'search').expect(200); // open a result
        await publish('salty-newcomer.zz', '<h1>Salt salt salt</h1><p>salt everywhere</p>');

        const returned = (await request(server()).post('/people/ada/back').send({}).expect(200)).body.current;
        expect(returned.kind).toBe('search');
        expect(returned.query).toBe('salt');
        expect(returned.results).toEqual(frozen); // the same results that were left

        const fresh = (await searchFor('ada', 'salt')).body.current.results.map((r: { address: string }) => r.address);
        expect(fresh).toContain('salty-newcomer.zz');
        expect(frozen.map((r: { address: string }) => r.address)).not.toContain('salty-newcomer.zz');
      });

      it('does not itself count as a visit, but opening a result does, with via=search', async () => {
        const before = (await history('ada', '?limit=200')).body.items.length;
        await searchFor('ada', 'lamp').expect(200);
        expect((await history('ada', '?limit=200')).body.items.length).toBe(before);
        await go('ada', 'lighthouse.zz', 'search').expect(200);
        const [latest] = (await history('ada')).body.items;
        expect(latest).toMatchObject({ address: 'lighthouse.zz', via: 'search' });
      });

      it('restores scroll position on a search entry too', async () => {
        const entry = (await searchFor('ada', 'rocks')).body.current;
        await request(server()).patch('/people/ada/session/scroll').send({ entryId: entry.id, y: 310 }).expect(200);
        await go('ada', 'tidepool.zz', 'search');
        const back = (await request(server()).post('/people/ada/back').send({})).body.current;
        expect(back.scrollY).toBe(310);
      });
    });
  });
});
