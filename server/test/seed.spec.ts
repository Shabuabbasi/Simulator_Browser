import request from 'supertest';
import { createTestApp, TestContext } from './helpers';
import { runSeed, HOUR_START } from '../src/seed/replay';
import { SITES } from '../src/seed/content/sites';
import { PEOPLE } from '../src/seed/content/people';
import { DEAD_ADDRESSES } from '../src/seed/trails';

/** Everything the seed writes, in a stable order, for comparing two runs. */
async function dump(ctx: TestContext) {
  const out: Record<string, unknown[]> = {};
  for (const name of ['people', 'pages', 'sites', 'sessions', 'visits']) {
    out[name] = await ctx.connection.collection(name).find({}).sort({ _id: 1 }).toArray();
  }
  return out;
}

describe('seed', () => {
  let ctx: TestContext;
  const server = () => ctx.app.getHttpServer();

  beforeAll(async () => {
    ctx = await createTestApp(HOUR_START);
  });
  afterAll(() => ctx.close());

  it('builds the web, the people and an hour of history', async () => {
    const summary = await runSeed(ctx.app, ctx.clock);
    expect(summary.people).toBe(PEOPLE.length);
    expect(summary.sites).toBe(SITES.length);
    expect(SITES.length).toBeGreaterThanOrEqual(10);
    expect(summary.pages).toBe(SITES.length + 1); // + the saltworks edit
    expect(summary.visits).toBeGreaterThan(100);
  });

  it('is repeatable: seeding twice gives identical data, not double', async () => {
    const first = await dump(ctx);
    await runSeed(ctx.app, ctx.clock);
    const second = await dump(ctx);
    expect(second).toEqual(first);
    expect(second.sites).toHaveLength(SITES.length);
  });

  it('gives each address a fixed place, so the same walk can be walked again', async () => {
    const sites = (await request(server()).get('/sites').expect(200)).body;
    expect(sites.map((s: { address: string }) => s.address)).toEqual(SITES.map((s) => s.address).sort());
    const page = await request(server()).get('/pages/tidepool.zz@1').expect(200);
    expect(page.body.title).toBe('The Tidepool');
  });

  it('has authors with more than one site', async () => {
    const people = (await request(server()).get('/people').expect(200)).body;
    const multi = people.filter((p: { sites: number }) => p.sites > 1);
    expect(multi.length).toBeGreaterThanOrEqual(2);
  });

  it('links sites to each other deeply, and to addresses that never existed', async () => {
    const live = new Set(SITES.map((s) => s.address));
    const dead = new Set<string>();
    const graph = new Map<string, string[]>();
    for (const s of SITES) {
      const targets = [...s.html.matchAll(/href="(?:zz:\/\/)?([a-z0-9-]+\.zz)\/?"/g)].map((m) => m[1]);
      graph.set(s.address, targets.filter((t) => live.has(t)));
      targets.filter((t) => !live.has(t)).forEach((t) => dead.add(t));
    }
    expect([...dead].sort()).toEqual([...DEAD_ADDRESSES].sort());
    // from the directory you can wander at least 6 steps without repeating a page
    const longest = (at: string, seen: Set<string>): number =>
      Math.max(0, ...(graph.get(at) ?? []).filter((n) => !seen.has(n)).map((n) => 1 + longest(n, new Set([...seen, n]))));
    expect(longest('saltmere.zz', new Set(['saltmere.zz']))).toBeGreaterThanOrEqual(6);
  });

  it('keeps all browsing inside the one hour, with repeat visits and trails', async () => {
    const visits = await ctx.connection.collection('visits').find({}).toArray();
    const start = HOUR_START.getTime();
    for (const v of visits) {
      expect(v.at.getTime()).toBeGreaterThanOrEqual(start);
      expect(v.at.getTime()).toBeLessThanOrEqual(start + 60 * 60_000);
    }
    const byPerson = new Map<string, string[]>();
    for (const v of visits.sort((a, b) => a.at - b.at)) {
      byPerson.set(v.personId, [...(byPerson.get(v.personId) ?? []), v.address]);
    }
    expect(byPerson.size).toBe(PEOPLE.length);
    // repeat visits exist
    const someRepeat = [...byPerson.values()].some((a) => new Set(a).size < a.length);
    expect(someRepeat).toBe(true);
    // mara's long trail
    expect(byPerson.get('mara')!.slice(0, 8)).toEqual([
      'saltmere.zz', 'tidepool.zz', 'kelp-forest.zz', 'ferry-log.zz', 'tide-tables.zz', 'weather-diary.zz', 'lighthouse-keepers.zz', 'saltworks.zz',
    ]);
  });

  it('has someone who has been nearly everywhere', async () => {
    const wren = new Set(
      (await ctx.connection.collection('visits').find({ personId: 'wren' }).toArray()).map((v) => v.address),
    );
    const everywhere = [...SITES.map((s) => s.address), ...DEAD_ADDRESSES];
    const missed = everywhere.filter((a) => !wren.has(a));
    expect(missed.length).toBeLessThanOrEqual(2);
  });

  it('includes broken links in history as not found', async () => {
    const dead = await ctx.connection.collection('visits').countDocuments({ found: false });
    expect(dead).toBeGreaterThan(3);
  });

  it('leaves every person with a session that matches their history', async () => {
    for (const p of PEOPLE) {
      const s = (await request(server()).get(`/people/${p.id}/session`).expect(200)).body;
      expect(s.length).toBeGreaterThan(0);
      expect(s.index).toBeGreaterThanOrEqual(0);
      expect(s.index).toBeLessThan(s.length);
    }
  });

  it('lets some people see the old saltworks page and some the new one', async () => {
    const pageIds = new Set(
      (await ctx.connection.collection('sessions').find({}).toArray())
        .flatMap((s) => s.entries)
        .filter((e: { address: string }) => e.address === 'saltworks.zz')
        .map((e: { pageId: string }) => e.pageId),
    );
    expect(pageIds).toEqual(new Set(['saltworks.zz@1', 'saltworks.zz@2']));
  });

  it('contains the hostile page: published, but nothing live survives', async () => {
    const page = (await request(server()).get('/pages/mischief.zz@1').expect(200)).body;
    expect(page.html).not.toMatch(/<script|<iframe|<form|onerror|onmouseover|javascript:/i);
    expect(page.css).not.toMatch(/@import|url\s*\(/i);
    expect(page.html).toContain('Hover over me');
  });

  it('is searchable by what the pages say', async () => {
    const res = await request(server()).post('/people/mara/search').send({ q: 'hermit crabs' }).expect(200);
    expect(res.body.current.results[0].address).toBe('tidepool.zz');
  });
});
