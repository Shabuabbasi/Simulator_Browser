import { INestApplicationContext } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ManualClock } from '../common/clock';
import { Person } from '../people/person.schema';
import { Page } from '../pages/page.schema';
import { Site } from '../pages/site.schema';
import { Session } from '../session/session.schema';
import { Visit } from '../visits/visit.schema';
import { PagesService } from '../pages/pages.service';
import { SessionService, SessionView } from '../session/session.service';
import { VisitsService } from '../visits/visits.service';
import { PEOPLE } from './content/people';
import { REVISIONS, SITES } from './content/sites';
import { DEAD_ADDRESSES, SEARCH_WORDS, Step, TRAILS } from './trails';
import { between, hashSeed, mulberry32, pick } from './prng';

/** The browsing hour. Fixed, so the same command always gives the same web. */
export const HOUR_START = new Date('2026-03-14T14:00:00.000Z');
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export interface SeedSummary {
  people: number;
  sites: number;
  pages: number;
  visits: number;
  perPerson: { personId: string; visits: number; distinctAddresses: number; entries: number; at: string | null }[];
}

interface TimelineEvent {
  at: number;
  order: number;
  run: () => Promise<void>;
}

const hrefs = (html: string) => [...html.matchAll(/href="([^"#][^"]*)"/g)].map((m) => m[1]);
const normalise = (href: string) => href.replace(/^zz:\/\//, '').replace(/\/+$/, '');

/**
 * Wipe and rebuild everything: people, sites, then an hour of browsing that is
 * replayed through the real SessionService against a manual clock, so history
 * and every person's back/forward stack agree with each other by construction.
 */
export async function runSeed(
  app: INestApplicationContext,
  clock: ManualClock,
  log: (line: string) => void = () => undefined,
): Promise<SeedSummary> {
  const get = <T>(token: unknown) => app.get<T>(token as never, { strict: false });
  const models = {
    person: get<Model<Person>>(getModelToken(Person.name)),
    page: get<Model<Page>>(getModelToken(Page.name)),
    site: get<Model<Site>>(getModelToken(Site.name)),
    session: get<Model<Session>>(getModelToken(Session.name)),
    visit: get<Model<Visit>>(getModelToken(Visit.name)),
  };
  const pages = get<PagesService>(PagesService);
  const sessions = get<SessionService>(SessionService);
  const visits = get<VisitsService>(VisitsService);

  // 1. Start from nothing (collections, not the database, so indexes survive).
  for (const m of Object.values(models) as unknown as Model<Record<string, unknown>>[]) {
    await m.deleteMany({});
    await m.syncIndexes();
  }

  // 2. People.
  await models.person.insertMany(PEOPLE.map((p) => ({ _id: p.id, name: p.name })));

  // 3. Build the timeline: first publications, edits, then everyone's browsing.
  const events: TimelineEvent[] = [];
  let order = 0;
  const add = (at: number, run: () => Promise<void>) => events.push({ at, order: order++, run });

  SITES.forEach((site, i) => {
    const at = HOUR_START.getTime() - site.publishedDaysBefore * DAY + i * 1000;
    add(at, async () => {
      await pages.publish({ address: site.address, authorId: site.authorId, html: site.html });
    });
  });

  for (const rev of REVISIONS) {
    add(HOUR_START.getTime() + rev.atMinute * MINUTE, async () => {
      const current = SITES.find((s) => s.address === rev.address)!;
      await pages.publish({ address: rev.address, authorId: rev.authorId, html: rev.html(current.html) });
    });
  }

  const known = SITES.map((s) => s.address).filter((a) => a !== 'mischief.zz');
  const hourEnd = HOUR_START.getTime() + 60 * MINUTE;

  for (const trail of TRAILS) {
    const gapRng = mulberry32(hashSeed(`gaps:${trail.personId}`));
    const actRng = mulberry32(hashSeed(`acts:${trail.personId}`));
    const personId = trail.personId;
    let t = HOUR_START.getTime() + trail.startMinute * MINUTE;
    const tick = () => {
      t += between(gapRng, 25, 85) * 1000;
      if (t >= hourEnd) throw new Error(`Trail for ${personId} runs past the end of the hour`);
      return t;
    };

    const current = async () => (await sessions.getSession(personId)) as SessionView;
    const go = async (address: string, via: 'typed' | 'link' | 'search' | 'history') => {
      await sessions.navigate(personId, address, via);
    };

    const wander = async () => {
      const s = await current();
      const cur = s.current;
      const roll = actRng();
      const typed = async () => {
        const dead = actRng() < 0.12;
        await go(dead ? pick(actRng, DEAD_ADDRESSES) : pick(actRng, known), 'typed');
      };
      if (!cur) return typed();
      if (cur.kind === 'search') {
        const results = cur.results ?? [];
        if (results.length) return go(pick(actRng, results).address, 'search');
        return s.canBack ? void (await sessions.back(personId)) : typed();
      }
      const links = cur.kind === 'page' && cur.page ? hrefs(cur.page.html).filter((h) => normalise(h) !== cur.address) : [];
      if (roll < 0.52) {
        if (links.length) return go(pick(actRng, links), 'link');
        return s.canBack ? void (await sessions.back(personId)) : typed();
      }
      if (roll < 0.64 && s.canBack) return void (await sessions.back(personId));
      if (roll < 0.69 && s.canForward) return void (await sessions.forward(personId));
      if (roll < 0.79) return typed();
      if (roll < 0.87) {
        const recent = (await visits.history(personId, undefined, 30)).items;
        if (recent.length) return go(pick(actRng, recent).address, 'history');
        return typed();
      }
      if (roll < 0.93) return void (await sessions.runSearch(personId, pick(actRng, SEARCH_WORDS)));
      if (s.canBack) return void (await sessions.back(personId));
      return typed();
    };

    const schedule = (step: Step) => {
      switch (step.do) {
        case 'at':
          t = Math.max(t, HOUR_START.getTime() + step.minute * MINUTE);
          return;
        case 'visit':
          add(tick(), async () => {
            const cur = (await current()).current;
            const linked = cur?.page ? hrefs(cur.page.html).map(normalise).includes(step.address) : false;
            await go(step.address, linked ? 'link' : 'typed');
          });
          return;
        case 'history':
          add(tick(), () => go(step.address, 'history'));
          return;
        case 'back':
          for (let i = 0; i < (step.times ?? 1); i++) add(tick(), async () => void (await sessions.back(personId)));
          return;
        case 'forward':
          for (let i = 0; i < (step.times ?? 1); i++) add(tick(), async () => void (await sessions.forward(personId)));
          return;
        case 'search':
          add(tick(), async () => {
            const s = await sessions.runSearch(personId, step.q);
            if (step.open !== undefined) {
              const target = s.current?.results?.[step.open];
              if (target) {
                // opening a result is its own arrival, a moment later
                clock.advance(between(gapRng, 8, 20) * 1000);
                await go(target.address, 'search');
              }
            }
          });
          return;
        case 'wander':
          for (let i = 0; i < step.count; i++) add(tick(), wander);
          return;
      }
    };
    trail.steps.forEach(schedule);
  }

  // 4. Run it in time order, with the clock set to each event's moment.
  events.sort((a, b) => a.at - b.at || a.order - b.order);
  for (const e of events) {
    clock.set(new Date(e.at));
    await e.run();
  }
  clock.set(new Date(hourEnd));

  // 5. Summarise.
  const perPerson: SeedSummary['perPerson'] = [];
  for (const p of PEOPLE) {
    const rows = await models.visit.find({ personId: p.id }).lean();
    const s = await sessions.getSession(p.id);
    perPerson.push({
      personId: p.id,
      visits: rows.length,
      distinctAddresses: new Set(rows.map((r) => r.address)).size,
      entries: s.length,
      at: s.current?.address || s.current?.title || null,
    });
  }
  const summary: SeedSummary = {
    people: await models.person.countDocuments(),
    sites: await models.site.countDocuments(),
    pages: await models.page.countDocuments(),
    visits: await models.visit.countDocuments(),
    perPerson,
  };
  log(JSON.stringify(summary));
  return summary;
}
