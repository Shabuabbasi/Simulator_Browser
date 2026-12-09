import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Person, PersonSchema } from './person.schema';
import { PeopleController } from './people.controller';
import { PagesModule } from '../pages/pages.module';

@Module({
  imports: [MongooseModule.forFeature([{ name: Person.name, schema: PersonSchema }]), PagesModule],
  controllers: [PeopleController],
  exports: [MongooseModule],
})
export class PeopleModule {}
