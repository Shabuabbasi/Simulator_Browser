import request from 'supertest';
import { createTestApp, seedPeople, TestContext } from './helpers';

describe('publishing', () => {
  let ctx: TestContext;
  const server = () => ctx.app.getHttpServer();

  beforeAll(async () => {
    ctx = await createTestApp();
    await seedPeople(ctx);
  });
  afterAll(() => ctx.close());

  const publish = (body: Record<string, unknown>) => request(server()).post('/sites').send(body);

  it('publishes a new site as revision 1 and serves sanitised html', async () => {
    const res = await publish({
      address: 'Tidepool.zz',
      authorId: 'ada',
      html: '<title>Tidepool</title><h1>Tides</h1><p>Low tide.</p><script>alert(1)</script>',
    }).expect(201);
    expect(res.body).toMatchObject({ address: 'tidepool.zz', rev: 1, pageId: 'tidepool.zz@1', title: 'Tidepool', created: true });

    const page = await request(server()).get('/pages/tidepool.zz@1').expect(200);
    expect(page.body.html).toBe('<h1>Tides</h1><p>Low tide.</p>');
    expect(page.body).not.toHaveProperty('rawHtml');
  });

  it('adds a revision for the same author and leaves the old one intact', async () => {
    const res = await publish({ address: 'tidepool.zz', authorId: 'ada', html: '<h1>Tides v2</h1>' }).expect(201);
    expect(res.body).toMatchObject({ rev: 2, created: false });
    const old = await request(server()).get('/pages/tidepool.zz@1').expect(200);
    expect(old.body.html).toContain('Low tide.');
    const sites = await request(server()).get('/sites').expect(200);
    expect(sites.body.find((s: { address: string }) => s.address === 'tidepool.zz')).toMatchObject({ rev: 2, title: 'Tides v2' });
  });

  it('refuses to let someone else publish at an address that is taken', async () => {
    await publish({ address: 'tidepool.zz', authorId: 'bo', html: '<p>mine now</p>' }).expect(409);
  });

  it('rejects bad addresses, empty pages, unknown authors and unsafe-only pages', async () => {
    await publish({ address: 'http://example.com', authorId: 'ada', html: '<p>x</p>' }).expect(400);
    await publish({ address: 'a.b.zz', authorId: 'ada', html: '<p>x</p>' }).expect(400);
    await publish({ address: 'empty.zz', authorId: 'ada', html: '   ' }).expect(400);
    await publish({ address: 'ghost.zz', authorId: 'nobody', html: '<p>x</p>' }).expect(400);
    await publish({ address: 'evil.zz', authorId: 'ada', html: '<script>alert(1)</script>' }).expect(400);
    await publish({ address: 'big.zz', authorId: 'ada', html: 'x'.repeat(100_001) }).expect(400);
    await publish({ authorId: 'ada', html: '<p>x</p>' }).expect(400);
  });

  it('serialises concurrent publishes into distinct revisions', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) => publish({ address: 'race.zz', authorId: 'bo', html: `<p>v${n}</p>` })),
    );
    const revs = results.map((r) => r.body.rev).sort();
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(revs).toEqual([1, 2, 3, 4]);
  });

  it('lists people with how many sites they authored', async () => {
    const res = await request(server()).get('/people').expect(200);
    expect(res.body).toEqual([
      { id: 'ada', name: 'Ada', sites: 1 },
      { id: 'bo', name: 'Bo', sites: 1 },
    ]);
  });

  it('previews the sanitised result without saving anything', async () => {
    const res = await request(server())
      .post('/sites/preview')
      .send({ address: 'Preview.zz', html: '<title>T</title><p onclick=alert(1)>hi</p><script>x</script><style>p{color:red}</style>' })
      .expect(200);
    expect(res.body).toEqual({ address: 'preview.zz', title: 'T', html: '<p>hi</p>', css: 'p{color:red}' });
    const sites = await request(server()).get('/sites').expect(200);
    expect(sites.body.some((s: { address: string }) => s.address === 'preview.zz')).toBe(false);
  });

  it('404s for a page that does not exist', async () => {
    await request(server()).get('/pages/nope.zz@1').expect(404);
  });
});

