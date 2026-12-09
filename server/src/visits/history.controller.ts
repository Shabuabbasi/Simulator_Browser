import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { VisitsService } from './visits.service';
import { Person } from '../people/person.schema';

@Controller('people/:personId/history')
export class HistoryController {
  constructor(
    private readonly visits: VisitsService,
    @InjectModel(Person.name) private readonly people: Model<Person>,
  ) {}

  @Get()
  async history(@Param('personId') personId: string, @Query('before') before?: string, @Query('limit') limit?: string) {
    if (!(await this.people.exists({ _id: personId }))) throw new NotFoundException(`No person ${personId}`);
    return this.visits.history(personId, before, limit ? Number(limit) : undefined);
  }
}
