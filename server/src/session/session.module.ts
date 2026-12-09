import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Session, SessionSchema } from './session.schema';
import { SessionService } from './session.service';
import { SessionController } from './session.controller';
import { Person, PersonSchema } from '../people/person.schema';
import { PagesModule } from '../pages/pages.module';
import { VisitsModule } from '../visits/visits.module';
import { SearchModule } from '../search/search.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: Person.name, schema: PersonSchema },
    ]),
    PagesModule,
    VisitsModule,
    SearchModule,
  ],
  controllers: [SessionController],
  providers: [SessionService],
  exports: [SessionService],
})
export class SessionModule {}
