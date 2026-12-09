import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Session, SessionEntry } from './session.schema';
import { Person } from '../people/person.schema';
import { PagesService } from '../pages/pages.service';
import { VisitsService } from '../visits/visits.service';
import { SearchService } from '../search/search.service';
import { Via } from '../visits/visit.schema';
import { parseAddress } from '../common/address';
import { Clock } from '../common/clock';

export interface EntryView {
  id: string;
  index: number;
  kind: SessionEntry['kind'];
  address: string;
  pageId?: string;
  title: string;
  scrollY: number;
  /** Times this person had arrived at this address before this entry (0 for search). */
  priorVisits: number;
  query?: string;
  results?: { address: string; pageId: string; title: string; snippet: string }[];
  at: string;
  /** The exact revision that was shown, so back/forward never refetch "the live page". */
  page?: { id: string; rev: number; authorId: string; html: string; css: string };
}

export interface SessionView {
  personId: string;
  rev: number;
  index: number;
  length: number;
  canBack: boolean;
  canForward: boolean;
  current: EntryView | null;
}

type NewEntry = Pick<SessionEntry, 'kind' | 'address' | 'title'> &
  Partial<Pick<SessionEntry, 'pageId' | 'query' | 'results'>>;

/** Entry ids are <personId>:<seq>; seq orders a person's arrivals. */
const seqOf = (entry: SessionEntry) => Number(entry.id.slice(entry.id.lastIndexOf(':') + 1));

const stale = () =>
  new ConflictException('The browser moved in another window. Reloaded the latest state.');

/**
 * The back/forward stack. Rules, in one place:
 *  - navigating cuts everything after the current entry, then appends;
 *  - back/forward only move the index and never refetch or record a visit;
 *  - every change is a single atomic write guarded by `rev`, so two windows
 *    for the same person can never interleave into a corrupt stack.
 */
@Injectable()
export class SessionService {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(Person.name) private readonly people: Model<Person>,
    private readonly pages: PagesService,
    private readonly visits: VisitsService,
    private readonly search: SearchService,
    private readonly clock: Clock,
  ) {}

  async getSession(personId: string): Promise<SessionView> {
    return this.view(await this.load(personId));
  }

  async navigate(personId: string, rawAddress: string, via: Via, expectedRev?: number): Promise<SessionView> {
    if (!rawAddress?.trim()) throw new BadRequestException('Type an address to go to');
    const session = await this.load(personId);
    this.checkRev(session, expectedRev);

    const parsed = parseAddress(rawAddress);
    let base: NewEntry;
    let found = false;
    if (parsed.valid) {
      const page = await this.pages.getLive(parsed.address);
      if (page) {
        found = true;
        base = { kind: 'page', address: parsed.address, pageId: page._id, title: page.title };
      } else {
        base = { kind: 'nowhere', address: parsed.address, title: parsed.address };
      }
    } else {
      base = { kind: 'nowhere', address: parsed.address, title: parsed.address };
    }

    const entry = await this.push(session, base);
    await this.visits.record({
      _id: entry.id,
      personId,
      seq: seqOf(entry),
      address: entry.address,
      title: entry.title,
      found,
      via,
      at: entry.at,
    });
    return this.getSession(personId);
  }

  /** A search is a stop in the session too, with its results frozen in it. */
  async runSearch(personId: string, query: string, expectedRev?: number): Promise<SessionView> {
    const session = await this.load(personId);
    this.checkRev(session, expectedRev);
    const q = query.trim();
    const results = await this.search.search(q);
    await this.push(session, { kind: 'search', address: '', title: `Search: ${q}`, query: q, results });
    return this.getSession(personId);
  }

  async back(personId: string, expectedRev?: number): Promise<SessionView> {
    const session = await this.load(personId);
    this.checkRev(session, expectedRev);
    if (session.index <= 0) return this.view(session);
    await this.moveTo(session, session.index - 1);
    return this.getSession(personId);
  }

  async forward(personId: string, expectedRev?: number): Promise<SessionView> {
    const session = await this.load(personId);
    this.checkRev(session, expectedRev);
    if (session.index >= session.entries.length - 1) return this.view(session);
    await this.moveTo(session, session.index + 1);
    return this.getSession(personId);
  }

  /**
   * Remember how far down the page someone was. Addressed by entry id rather
   * than position, so a late save can never land on a different entry. Does not
   * bump `rev`: scrolling must not invalidate a navigation in flight.
   */
  async saveScroll(personId: string, entryId: string, y: number): Promise<{ saved: boolean }> {
    const res = await this.sessions.updateOne(
      { _id: personId, 'entries.id': entryId },
      { $set: { 'entries.$.scrollY': Math.round(y) } },
    );
    return { saved: res.modifiedCount > 0 || res.matchedCount > 0 };
  }

  // -- internals ----------------------------------------------------------

  private async load(personId: string): Promise<Session> {
    if (!(await this.people.exists({ _id: personId }))) throw new NotFoundException(`No person ${personId}`);
    const existing = await this.sessions.findById(personId).lean<Session>();
    if (existing) return existing;
    try {
      await this.sessions.create({ _id: personId, entries: [], index: -1, rev: 0, seq: 0 });
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
    return (await this.sessions.findById(personId).lean<Session>())!;
  }

  private checkRev(session: Session, expected?: number) {
    if (expected !== undefined && expected !== session.rev) throw stale();
  }

  /** Cut the forward entries, append the new one, move to it: one atomic write. */
  private async push(session: Session, base: NewEntry): Promise<SessionEntry> {
    const seq = session.seq + 1;
    const entry: SessionEntry = {
      id: `${session._id}:${seq}`,
      kind: base.kind,
      address: base.address,
      title: base.title,
      scrollY: 0,
      at: this.clock.now(),
    };
    if (base.pageId) entry.pageId = base.pageId;
    if (base.query !== undefined) entry.query = base.query;
    if (base.results) entry.results = base.results;

    const keep = session.index + 1; // entries after the current one are discarded
    const entries =
      keep > 0
        ? { $concatArrays: [{ $slice: ['$entries', keep] }, [{ $literal: entry }]] }
        : [{ $literal: entry }];
    const res = await this.sessions.updateOne(
      { _id: session._id, rev: session.rev },
      // An aggregation-pipeline update, so truncate + append + move is one write.
      [{ $set: { entries, index: keep, seq, rev: session.rev + 1 } }] as never,
    );
    if (res.matchedCount === 0) throw stale();
    return entry;
  }

  private async moveTo(session: Session, index: number) {
    const res = await this.sessions.updateOne(
      { _id: session._id, rev: session.rev },
      { $set: { index }, $inc: { rev: 1 } },
    );
    if (res.matchedCount === 0) throw stale();
  }

  private async view(session: Session): Promise<SessionView> {
    const entry = session.index >= 0 ? session.entries[session.index] : undefined;
    let current: EntryView | null = null;
    if (entry) {
      current = {
        id: entry.id,
        index: session.index,
        kind: entry.kind,
        address: entry.address,
        pageId: entry.pageId,
        title: entry.title,
        scrollY: entry.scrollY ?? 0,
        priorVisits: entry.kind === 'search' ? 0 : await this.visits.countBefore(session._id, entry.address, seqOf(entry)),
        query: entry.query,
        results: entry.results?.map((r) => ({ address: r.address, pageId: r.pageId, title: r.title, snippet: r.snippet })),
        at: entry.at.toISOString(),
      };
      if (entry.kind === 'page' && entry.pageId) {
        const page = await this.pages.getPage(entry.pageId);
        current.page = { id: page._id, rev: page.rev, authorId: page.authorId, html: page.html, css: page.css };
      }
    }
    return {
      personId: session._id,
      rev: session.rev,
      index: session.index,
      length: session.entries.length,
      canBack: session.index > 0,
      canForward: session.index >= 0 && session.index < session.entries.length - 1,
      current,
    };
  }
}


