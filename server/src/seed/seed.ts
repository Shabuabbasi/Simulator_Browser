import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { DEFAULT_MONGODB_URI } from '../app.module';
import { ManualClock } from '../common/clock';
import { CommonModule } from '../common/common.module';
import { PeopleModule } from '../people/people.module';
import { PagesModule } from '../pages/pages.module';
import { VisitsModule } from '../visits/visits.module';
import { SearchModule } from '../search/search.module';
import { SessionModule } from '../session/session.module';
import { HOUR_START, runSeed } from './replay';

/** `npm run seed`: wipes and rebuilds the small web and an hour of browsing. */
async function main() {
  const clock = new ManualClock(HOUR_START);
  const uri = process.env.MONGODB_URI ?? DEFAULT_MONGODB_URI;

  @Module({
    imports: [
      MongooseModule.forRoot(uri),
      CommonModule.register(clock),
      PeopleModule,
      PagesModule,
      VisitsModule,
      SearchModule,
      SessionModule,
    ],
  })
  class SeedModule {}

  const app = await NestFactory.createApplicationContext(SeedModule, { logger: ['error', 'warn'] });
  try {
    console.log(`Seeding ${uri} ...`);
    const summary = await runSeed(app, clock);
    console.log(
      `\n${summary.sites} sites (${summary.pages} page revisions), ${summary.people} people, ${summary.visits} visits\n`,
    );
    console.table(summary.perPerson);
    console.log(`
Suggested walk (browse as "mara" or anyone):
  saltmere.zz -> tidepool.zz -> kelp-forest.zz -> ferry-log.zz -> tide-tables.zz   (a trail four+ deep)
  then Back x3 and Forward, search "lamp" and go back to the results
  leviathan.zz is a link that leads nowhere; mischief.zz (via gull-watch.zz) tries to escape and cannot
  publish your own page and find it by searching for a word you wrote
`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
