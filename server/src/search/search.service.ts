import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Page } from '../pages/page.schema';

export interface SearchResultItem {
  address: string;
  pageId: string;
  title: string;
  snippet: string;
}

export const MAX_RESULTS = 50;
export const MAX_QUERY_LENGTH = 200;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Plain-text excerpt around the first query term found in the page text. */
export function buildSnippet(text: string, query: string, radius = 90): string {
  const terms = (query.match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 1);
  let hit = -1;
  for (const term of terms) {
    // Search is stemmed ("pools" finds "pool"), so match on a trimmed prefix.
    const stem = term.length > 4 ? term.slice(0, term.length - 2) : term;
    const m = new RegExp(escapeRegExp(stem), 'iu').exec(text);
    if (m && (hit === -1 || m.index < hit)) hit = m.index;
  }
  if (hit === -1) return text.slice(0, radius * 2).trim() + (text.length > radius * 2 ? '…' : '');
  const start = Math.max(0, hit - radius);
  const end = Math.min(text.length, hit + radius);
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

@Injectable()
export class SearchService {
  constructor(@InjectModel(Page.name) private readonly pages: Model<Page>) {}

  /**
   * Full-text search across the current revision of every site, by what is
   * written in the page (title counts ten times as much as body text).
   */
  async search(query: string): Promise<SearchResultItem[]> {
    const q = (query ?? '').trim().slice(0, MAX_QUERY_LENGTH);
    if (!q) throw new BadRequestException('Search for something');

    const rows = await this.pages.aggregate<{ _id: string; address: string; title: string; text: string; score: number }>([
      { $match: { $text: { $search: q } } },
      { $addFields: { score: { $meta: 'textScore' } } },
      // Only the page that is live at its address counts; older revisions do not.
      { $lookup: { from: 'sites', localField: 'address', foreignField: '_id', as: 'site' } },
      { $match: { $expr: { $eq: [{ $arrayElemAt: ['$site.currentPageId', 0] }, '$_id'] } } },
      { $sort: { score: -1, address: 1 } },
      { $limit: MAX_RESULTS },
      { $project: { address: 1, title: 1, text: 1, score: 1 } },
    ]);

    return rows.map((r) => ({
      address: r.address,
      pageId: r._id,
      title: r.title,
      snippet: buildSnippet(r.text ?? '', q),
    }));
  }
}
