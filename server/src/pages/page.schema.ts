import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * One immutable revision of a site's page. Revisions are only ever appended:
 * an edit adds a new Page and moves the Site pointer, so a session entry that
 * references a page id keeps showing exactly what the person left.
 */
@Schema({ collection: 'pages' })
export class Page {
  /** Deterministic: `<address>@<rev>` */
  @Prop({ type: String }) _id: string;
  @Prop({ required: true, index: true }) address: string;
  @Prop({ required: true }) rev: number;
  @Prop({ required: true }) title: string;
  /** Sanitised body fragment. */
  @Prop({ required: true }) html: string;
  /** Scrubbed author CSS. */
  @Prop({ default: '' }) css: string;
  /** Plain text of the page, for search. */
  @Prop({ default: '' }) text: string;
  /** What the author actually submitted (never served). */
  @Prop({ required: true }) rawHtml: string;
  @Prop({ required: true }) authorId: string;
  @Prop({ required: true }) createdAt: Date;
}

export type PageDocument = HydratedDocument<Page>;
export const PageSchema = SchemaFactory.createForClass(Page);
PageSchema.index({ address: 1, rev: 1 }, { unique: true });
PageSchema.index({ title: 'text', text: 'text' }, { weights: { title: 10, text: 1 }, name: 'page_text' });

export const pageId = (address: string, rev: number) => `${address}@${rev}`;
