import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CommonModule } from './common/common.module';
import { PeopleModule } from './people/people.module';
import { PagesModule } from './pages/pages.module';

export const DEFAULT_MONGODB_URI = 'mongodb://localhost:27017/smallweb';

@Module({
  imports: [
    MongooseModule.forRoot(process.env.MONGODB_URI ?? DEFAULT_MONGODB_URI),
    CommonModule,
    PeopleModule,
    PagesModule,
  ],
})
export class AppModule {}


