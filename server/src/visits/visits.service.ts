import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Visit } from './visit.schema';

export interface VisitView {
  id: string;
  address: string;
  title: string;
  found: boolean;
  via: string;
  at: string;
}

export interface HistoryPage {
  items: VisitView[];
  /** Pass back as `before` for the next (older) page; null at the end. */
  nextCursor: string | null;
}

export const MAX_HISTORY_LIMIT = 200;

@Injectable()
export class VisitsService {
  constructor(@InjectModel(Visit.name) private readonly visits: Model<Visit>) {}

  async record(visit: Visit): Promise<void> {
    await this.visits.replaceOne({ _id: visit._id }, visit, { upsert: true });
  }

  /** How many times this person had arrived at this address before arrival number `seq`. */
  async countBefore(personId: string, address: string, seq: number): Promise<number> {
    return this.visits.countDocuments({ personId, address, seq: { $lt: seq } });
  }

  /** Newest first, keyset-paginated on (at, seq) so inserts never shift pages. */
  async history(personId: string, before?: string, limit = 50): Promise<HistoryPage> {
    const size = Math.min(Math.max(Math.trunc(limit) || 50, 1), MAX_HISTORY_LIMIT);
    const filter: Record<string, unknown> = { personId };
    const cursor = before ? decodeCursor(before) : null;
    if (cursor) {
      filter.$or = [{ at: { $lt: cursor.at } }, { at: cursor.at, seq: { $lt: cursor.seq } }];
    }
    const rows = await this.visits
      .find(filter)
      .sort({ at: -1, seq: -1 })
      .limit(size + 1)
      .lean();
    const page = rows.slice(0, size);
    const last = page[page.length - 1];
    return {
      items: page.map((v) => ({
        id: v._id,
        address: v.address,
        title: v.title,
        found: v.found,
        via: v.via,
        at: v.at.toISOString(),
      })),
      nextCursor: rows.length > size && last ? encodeCursor(last.at, last.seq) : null,
    };
  }
}

function encodeCursor(at: Date, seq: number): string {
  return Buffer.from(`${at.getTime()}|${seq}`).toString('base64url');
}

function decodeCursor(cursor: string): { at: Date; seq: number } | null {
  try {
    const [ms, seq] = Buffer.from(cursor, 'base64url').toString().split('|');
    const time = Number(ms);
    const n = Number(seq);
    if (!Number.isFinite(time) || !Number.isFinite(n)) return null;
    return { at: new Date(time), seq: n };
  } catch {
    return null;
  }
}


