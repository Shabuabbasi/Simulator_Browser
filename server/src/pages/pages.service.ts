import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Page, pageId } from './page.schema';
import { Site } from './site.schema';
import { Person } from '../people/person.schema';
import { parseAddress } from '../common/address';
import { MAX_HTML_LENGTH, sanitizePage } from '../common/sanitize';
import { Clock } from '../common/clock';

export interface PublishInput {
  address: string;
  title?: string;
  html: string;
  authorId: string;
}

export interface PageView {
  id: string;
  address: string;
  rev: number;
  title: string;
  html: string;
  css: string;
  authorId: string;
  createdAt: Date;
}

const isDuplicateKey = (e: unknown) => (e as { code?: number })?.code === 11000;

@Injectable()
export class PagesService {
  constructor(
    @InjectModel(Page.name) private readonly pages: Model<Page>,
    @InjectModel(Site.name) private readonly sites: Model<Site>,
    @InjectModel(Person.name) private readonly people: Model<Person>,
    private readonly clock: Clock,
  ) {}

  toView(page: Page): PageView {
    return {
      id: page._id,
      address: page.address,
      rev: page.rev,
      title: page.title,
      html: page.html,
      css: page.css,
      authorId: page.authorId,
      createdAt: page.createdAt,
    };
  }

  /** The page currently live at an address, or null: nothing was ever published there. */
  async getLive(address: string): Promise<Page | null> {
    const site = await this.sites.findById(address).lean();
    if (!site) return null;
    return this.pages.findById(site.currentPageId).lean<Page>();
  }

  async getPage(id: string): Promise<Page> {
    const page = await this.pages.findById(id).lean<Page>();
    if (!page) throw new NotFoundException(`No page ${id}`);
    return page;
  }

  async listSites() {
    const sites = await this.sites.find().sort({ _id: 1 }).lean();
    const pages = await this.pages.find({ _id: { $in: sites.map((s) => s.currentPageId) } }, { title: 1, rev: 1 }).lean();
    const byId = new Map(pages.map((p) => [p._id, p]));
    return sites.map((s) => ({
      address: s._id,
      authorId: s.authorId,
      title: byId.get(s.currentPageId)?.title ?? s._id,
      rev: byId.get(s.currentPageId)?.rev ?? 1,
    }));
  }

  /** What a page would look like once sanitised, without saving anything. */
  preview(input: { address?: string; title?: string; html: string }) {
    const raw = input.html ?? '';
    if (raw.length > MAX_HTML_LENGTH) {
      throw new BadRequestException(`HTML is limited to ${MAX_HTML_LENGTH.toLocaleString('en')} characters`);
    }
    const parsed = parseAddress(input.address ?? '');
    const clean = sanitizePage(raw, parsed.address);
    const title = input.title?.trim() ? input.title.trim().slice(0, 200) : clean.title || parsed.address;
    return { address: parsed.address, title, html: clean.html, css: clean.css };
  }

  /**
   * Publish a page at an address. First publish claims the address for the
   * author; later publishes by the same author add a revision. Anyone else
   * gets a 409. Nothing is ever overwritten.
   */
  async publish(input: PublishInput) {
    const parsed = parseAddress(input.address);
    if (!parsed.valid) {
      throw new BadRequestException(
        'Addresses look like "tidepool.zz": lowercase letters, digits and single hyphens, ending in .zz',
      );
    }
    const address = parsed.address;

    const raw = input.html ?? '';
    if (!raw.trim()) throw new BadRequestException('A page needs some HTML');
    if (raw.length > MAX_HTML_LENGTH) {
      throw new BadRequestException(`HTML is limited to ${MAX_HTML_LENGTH.toLocaleString('en')} characters`);
    }

    const author = await this.people.findById(input.authorId).lean();
    if (!author) throw new BadRequestException(`Unknown author "${input.authorId}"`);

    const clean = sanitizePage(raw, address);
    if (!clean.html.trim()) {
      throw new BadRequestException('Nothing is left of that page once unsafe markup is removed');
    }
    const title = input.title?.trim() ? input.title.trim().slice(0, 200) : clean.title || address;

    for (let attempt = 0; attempt < 10; attempt++) {
      const site = await this.sites.findById(address).lean();
      if (site && site.authorId !== input.authorId) {
        throw new ConflictException(`${address} already belongs to ${site.authorId}`);
      }
      const last = await this.pages.findOne({ address }).sort({ rev: -1 }).lean();
      const rev = (last?.rev ?? 0) + 1;
      const id = pageId(address, rev);
      const now = this.clock.now();
      try {
        await this.pages.create({
          _id: id,
          address,
          rev,
          title,
          html: clean.html,
          css: clean.css,
          text: clean.text,
          rawHtml: raw,
          authorId: input.authorId,
          createdAt: now,
        });
      } catch (e) {
        if (isDuplicateKey(e)) continue; // someone else took this revision number
        throw e;
      }
      try {
        await this.sites.updateOne(
          { _id: address },
          { $set: { currentPageId: id }, $setOnInsert: { authorId: input.authorId, createdAt: now } },
          { upsert: true },
        );
      } catch (e) {
        if (isDuplicateKey(e)) continue;
        throw e;
      }
      return { address, pageId: id, rev, title, created: rev === 1 };
    }
    throw new ConflictException('Could not publish right now, please try again');
  }
}

