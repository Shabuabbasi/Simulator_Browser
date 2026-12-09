import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/** The live pointer for an address: who owns it and which revision is current. */
@Schema({ collection: 'sites' })
export class Site {
  /** The address itself. */
  @Prop({ type: String }) _id: string;
  @Prop({ required: true, index: true }) authorId: string;
  @Prop({ required: true }) currentPageId: string;
  @Prop({ required: true }) createdAt: Date;
}

export type SiteDocument = HydratedDocument<Site>;
export const SiteSchema = SchemaFactory.createForClass(Site);
