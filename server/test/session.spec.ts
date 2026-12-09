import request from 'supertest';
import { createTestApp, seedPeople, TestContext } from './helpers';

describe('session: back, forward and what they restore', () => {
  let ctx: TestContext;
  const server = () => ctx.app.getHttpServer();

  const go = (person: string, address: string, via = 'typed', rev?: number) =>
    request(server()).post(`/people/${person}/navigate`).send({ address, via, rev });
  const back = (person: string) => request(server()).post(`/people/${person}/back`).send({});
  const forward = (person: string) => request(server()).post(`/people/${person}/forward`).send({});
  const session = async (person: string) => (await request(server()).get(`/people/${person}/session`).expect(200)).body;
  const publish = (address: string, html: string, authorId = 'ada') =>
    request(server()).post('/sites').send({ address, html, authorId }).expect(201);
  const visits = async (person: string) =>
    (await request(server()).get(`/people/${person}/history?limit=200`).expect(200)).body.items;

  beforeAll(async () => {
    ctx = await createTestApp();
    await seedPeople(ctx);
    await publish('a.zz', '<h1>A</h1>');
    await publish('b.zz', '<h1>B</h1>');
    await publish('c.zz', '<h1>C</h1>');
    await publish('d.zz', '<h1>D</h1>');
  });
  afterAll(() => ctx.close());

  it('starts empty: nothing to go back or forward to', async () => {
    const s = await session('ada');
    expect(s).toMatchObject({ index: -1, length: 0, canBack: false, canForward: false, current: null });
    await back('ada').expect(200);
    await forward('ada').expect(200);
    expect((await session('ada')).current).toBeNull();
  });

  it('walks a trail four deep, back across it and forward again', async () => {
    for (const a of ['a.zz', 'b.zz', 'c.zz', 'd.zz']) await go('ada', a, 'link').expect(200);
    let s = await session('ada');
    expect(s).toMatchObject({ index: 3, length: 4, canBack: true, canForward: false });
    expect(s.current.address).toBe('d.zz');

    const seen: string[] = [];
    for (let i = 0; i < 3; i++) seen.push((await back('ada').expect(200)).body.current.address);
    expect(seen).toEqual(['c.zz', 'b.zz', 'a.zz']);

    s = await session('ada');
    expect(s).toMatchObject({ index: 0, canBack: false, canForward: true });

    const fwd: string[] = [];
    for (let i = 0; i < 3; i++) fwd.push((await forward('ada').expect(200)).body.current.address);
    expect(fwd).toEqual(['b.zz', 'c.zz', 'd.zz']);
    expect(await session('ada')).toMatchObject({ canForward: false, canBack: true });
  });

  it('back at the start and forward at the end are no-ops that change nothing', async () => {
    await go('bo', 'a.zz').expect(200);
    const before = await session('bo');
    const b = (await back('bo').expect(200)).body;
    const f = (await forward('bo').expect(200)).body;
    expect(b).toEqual(before);
    expect(f).toEqual(before);
  });

  it('loses forward when you navigate from the middle of the stack', async () => {
    for (const a of ['a.zz', 'b.zz', 'c.zz']) await go('ada', a).expect(200);
    await back('ada');
    expect((await session('ada')).current.address).toBe('b.zz');
    expect((await session('ada')).canForward).toBe(true);

    const s = (await go('ada', 'd.zz', 'link').expect(200)).body;
    expect(s.current.address).toBe('d.zz');
    expect(s.canForward).toBe(false);
    // c.zz is gone from the forward stack, not merely hidden
    expect((await forward('ada').expect(200)).body.current.address).toBe('d.zz');
    const prev = (await back('ada').expect(200)).body.current.address;
    expect(prev).toBe('b.zz');
  });

  it('does not record visits for back/forward, only for arrivals', async () => {
    const before = (await visits('ada')).length;
    await back('ada');
    await forward('ada');
    await back('ada');
    expect((await visits('ada')).length).toBe(before);
    await go('ada', 'a.zz', 'typed');
    expect((await visits('ada')).length).toBe(before + 1);
  });

  it('navigating to the address you are already on adds an entry', async () => {
    await go('bo', 'b.zz');
    const length = (await session('bo')).length;
    const s = (await go('bo', 'b.zz', 'typed').expect(200)).body;
    expect(s.length).toBe(length + 1);
  });

  describe('restore on return', () => {
    it('going back shows the revision that was left, not the live page', async () => {
      await publish('shifty.zz', '<h1>version one</h1>');
      await go('ada', 'shifty.zz');
      await go('ada', 'a.zz');
      await publish('shifty.zz', '<h1>version two</h1>'); // author edits while ada is elsewhere

      const returned = (await back('ada').expect(200)).body.current;
      expect(returned.page.html).toBe('<h1>version one</h1>');
      expect(returned.pageId).toBe('shifty.zz@1');

      // A fresh arrival (typed/link/history) gets what is live now.
      const fresh = (await go('ada', 'shifty.zz').expect(200)).body.current;
      expect(fresh.page.html).toBe('<h1>version two</h1>');
      expect(fresh.pageId).toBe('shifty.zz@2');
    });

    it('remembers how far down the page you were', async () => {
      await go('ada', 'a.zz');
      const entry = (await session('ada')).current;
      await request(server()).patch('/people/ada/session/scroll').send({ entryId: entry.id, y: 420 }).expect(200);
      await go('ada', 'b.zz');
      const returned = (await back('ada').expect(200)).body.current;
      expect(returned.id).toBe(entry.id);
      expect(returned.scrollY).toBe(420);
      expect((await forward('ada').expect(200)).body.current.scrollY).toBe(0);
    });

    it('ignores a scroll save for an entry that no longer exists', async () => {
      await go('bo', 'a.zz');
      await go('bo', 'b.zz');
      const stale = (await session('bo')).current;
      await back('bo');
      await go('bo', 'c.zz'); // b.zz entry is discarded
      const res = await request(server()).patch('/people/bo/session/scroll').send({ entryId: stale.id, y: 999 }).expect(200);
      expect(res.body.saved).toBe(false);
      expect((await session('bo')).current.scrollY).toBe(0);
    });

    it('a nowhere page stays nowhere when returned to, even if someone publishes there later', async () => {
      await go('ada', 'later.zz').expect(200);
      expect((await session('ada')).current).toMatchObject({ kind: 'nowhere', address: 'later.zz' });
      await go('ada', 'a.zz');
      await publish('later.zz', '<p>now it exists</p>');
      const returned = (await back('ada').expect(200)).body.current;
      expect(returned).toMatchObject({ kind: 'nowhere', address: 'later.zz' });
      expect(returned.page).toBeUndefined();
      // arriving afresh finds it
      expect((await go('ada', 'later.zz').expect(200)).body.current.kind).toBe('page');
    });
  });

  it('counts how many times the person had been to an address before this arrival', async () => {
    await publish('counted.zz', '<p>x</p>');
    expect((await go('bo', 'counted.zz').expect(200)).body.current.priorVisits).toBe(0);
    await go('bo', 'a.zz');
    expect((await go('bo', 'counted.zz').expect(200)).body.current.priorVisits).toBe(1);
    ctx.clock.advance(1000);
    expect((await go('bo', 'counted.zz').expect(200)).body.current.priorVisits).toBe(2);
    // going back to an earlier entry reports what was true when it was reached
    await back('bo');
    expect((await session('bo')).current.priorVisits).toBe(1);
  });

  describe('addresses that lead nowhere', () => {
    it('records a nowhere entry and a not-found visit for a valid but unpublished address', async () => {
      const s = (await go('bo', 'leviathan.zz', 'link').expect(200)).body;
      expect(s.current).toMatchObject({ kind: 'nowhere', address: 'leviathan.zz', title: 'leviathan.zz' });
      const [latest] = await visits('bo');
      expect(latest).toMatchObject({ address: 'leviathan.zz', found: false, via: 'link' });
    });

    it('keeps what was typed for something that is not an address at all', async () => {
      const s = (await go('bo', 'http://example.com/x', 'typed').expect(200)).body;
      expect(s.current).toMatchObject({ kind: 'nowhere', address: 'http://example.com/x' });
      const [latest] = await visits('bo');
      expect(latest).toMatchObject({ address: 'http://example.com/x', found: false });
    });

    it('can go back and forward across nowhere pages like any other', async () => {
      await go('bo', 'a.zz');
      await go('bo', 'ghost-town.zz');
      await go('bo', 'b.zz');
      expect((await back('bo')).body.current.address).toBe('ghost-town.zz');
      expect((await back('bo')).body.current.address).toBe('a.zz');
      expect((await forward('bo')).body.current.address).toBe('ghost-town.zz');
    });

    it('normalises what was typed before looking it up', async () => {
      const s = (await go('bo', '  ZZ://A.ZZ/ ').expect(200)).body;
      expect(s.current).toMatchObject({ kind: 'page', address: 'a.zz' });
    });
  });

  describe('two windows for one person', () => {
    it('rejects a move based on a stale rev with 409 and leaves the stack intact', async () => {
      await go('ada', 'a.zz');
      const s = await session('ada');
      await go('ada', 'b.zz').expect(200); // another window moves on
      await go('ada', 'c.zz', 'typed', s.rev).expect(409);
      const after = await session('ada');
      expect(after.current.address).toBe('b.zz');
      expect(after.length).toBe(s.length + 1);
    });

    it('lets exactly one of two simultaneous moves from the same state win', async () => {
      const s = await session('bo');
      const [x, y] = await Promise.all([
        go('bo', 'c.zz', 'typed', s.rev),
        go('bo', 'd.zz', 'typed', s.rev),
      ]);
      expect([x.status, y.status].sort()).toEqual([200, 409]);
      const after = await session('bo');
      expect(after.length).toBe(s.length + 1);
      expect(after.rev).toBe(s.rev + 1);
    });

    it('rejects a back with a stale rev', async () => {
      const s = await session('ada');
      await go('ada', 'd.zz');
      await request(server()).post('/people/ada/back').send({ rev: s.rev }).expect(409);
    });
  });

  describe('input checking', () => {
    it('404s for an unknown person and 400s for an empty address or bad via', async () => {
      await request(server()).get('/people/nobody/session').expect(404);
      await go('nobody', 'a.zz').expect(404);
      await go('ada', '   ').expect(400);
      await go('ada', 'a.zz', 'teleport').expect(400);
    });

    it('keeps each person’s session separate', async () => {
      await go('ada', 'a.zz');
      const adas = await session('ada');
      await go('bo', 'd.zz');
      expect((await session('ada')).length).toBe(adas.length);
      expect((await session('bo')).current.address).toBe('d.zz');
    });
  });
});

