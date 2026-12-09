import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CommonModule } from './common/common.module';
import { PeopleModule } from './people/people.module';
import { PagesModule } from './pages/pages.module';
import { VisitsModule } from './visits/visits.module';
import { SearchModule } from './search/search.module';
import { SessionModule } from './session/session.module';

export const DEFAULT_MONGODB_URI = 'mongodb://localhost:27017/smallweb';

@Module({
  imports: [
    MongooseModule.forRoot(process.env.MONGODB_URI ?? DEFAULT_MONGODB_URI),
    CommonModule.register(),
    PeopleModule,
    PagesModule,
    VisitsModule,
    SearchModule,
    SessionModule,
  ],
})
export class AppModule {}


