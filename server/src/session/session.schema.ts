import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export const ENTRY_KINDS = ['page', 'nowhere', 'search'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

@Schema({ _id: false })
export class SearchResultSnapshot {
  @Prop({ required: true }) address: string;
  @Prop({ required: true }) pageId: string;
  @Prop({ required: true }) title: string;
  @Prop({ default: '' }) snippet: string;
}
const SearchResultSnapshotSchema = SchemaFactory.createForClass(SearchResultSnapshot);

/**
 * What was on screen. An entry points at an immutable page revision (or holds
 * a snapshot of a search's results), so going back shows exactly what you left
 * even if the author has since published something new at that address.
 */
@Schema({ _id: false })
export class SessionEntry {
  /** `<personId>:<seq>`; stable for the life of the entry. */
  @Prop({ required: true }) id: string;
  @Prop({ type: String, required: true, enum: ENTRY_KINDS }) kind: EntryKind;
  /** Normalised address, or what was typed for a nowhere page. Empty for search. */
  @Prop({ default: '' }) address: string;
  @Prop() pageId?: string;
  @Prop({ required: true }) title: string;
  @Prop({ default: 0 }) scrollY: number;
  @Prop() query?: string;
  @Prop({ type: [SearchResultSnapshotSchema], default: undefined }) results?: SearchResultSnapshot[];
  @Prop({ required: true }) at: Date;
}
export const SessionEntrySchema = SchemaFactory.createForClass(SessionEntry);

/**
 * The back/forward stack for one person: an ordered list of entries and the
 * index of the one being shown. This is the only place that stack lives.
 */
@Schema({ collection: 'sessions' })
export class Session {
  /** The person id. */
  @Prop({ type: String }) _id: string;
  @Prop({ type: [SessionEntrySchema], default: [] }) entries: SessionEntry[];
  /** -1 when nothing has been visited yet. */
  @Prop({ default: -1 }) index: number;
  /** Optimistic concurrency token; bumped by every change to entries/index. */
  @Prop({ default: 0 }) rev: number;
  /** Count of entries ever created; used to mint entry ids. */
  @Prop({ default: 0 }) seq: number;
}

export type SessionDocument = HydratedDocument<Session>;
export const SessionSchema = SchemaFactory.createForClass(Session);
