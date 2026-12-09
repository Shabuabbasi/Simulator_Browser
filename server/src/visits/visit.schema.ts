import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export const VIA = ['typed', 'link', 'search', 'history'] as const;
export type Via = (typeof VIA)[number];

/**
 * A recorded fact: this person arrived at this address at this time, and got
 * there this way. History is derived from visits. Going back and forward moves
 * through the session instead and is deliberately not an arrival.
 */
@Schema({ collection: 'visits' })
export class Visit {
  /** `<personId>:<entry id>`, deterministic and unique. */
  @Prop({ type: String }) _id: string;
  @Prop({ required: true }) personId: string;
  /** Per-person arrival counter; breaks ties between visits in the same millisecond. */
  @Prop({ required: true }) seq: number;
  /** Normalised address, or whatever was typed when it was not a valid address. */
  @Prop({ required: true }) address: string;
  /** The title that was shown (the address itself for a nowhere page). */
  @Prop({ required: true }) title: string;
  /** False when there was nothing at that address. */
  @Prop({ required: true }) found: boolean;
  @Prop({ type: String, required: true, enum: VIA }) via: Via;
  @Prop({ required: true }) at: Date;
}

export type VisitDocument = HydratedDocument<Visit>;
export const VisitSchema = SchemaFactory.createForClass(Visit);
VisitSchema.index({ personId: 1, at: -1, seq: -1 });

