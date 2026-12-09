import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Clock, ManualClock } from '../src/common/clock';
import { configureApp } from '../src/configure-app';

export interface TestContext {
  app: INestApplication;
  clock: ManualClock;
  connection: Connection;
  close(): Promise<void>;
}

/** Boots the full Nest app against a throwaway in-memory MongoDB. */
export async function createTestApp(start = new Date('2026-01-01T09:00:00.000Z')): Promise<TestContext> {
  const mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri('smallweb-test');
  const { AppModule } = await import('../src/app.module');
  const clock = new ManualClock(start);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Clock)
    .useValue(clock)
    .compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  const connection = app.get<Connection>(getConnectionToken());
  // Make sure unique/text indexes exist before the first write.
  await connection.syncIndexes();
  return {
    app,
    clock,
    connection,
    async close() {
      await app.close();
      await mongo.stop();
    },
  };
}

export const PEOPLE = [
  { _id: 'ada', name: 'Ada' },
  { _id: 'bo', name: 'Bo' },
];

export async function seedPeople(ctx: TestContext) {
  await ctx.connection.collection('people').deleteMany({});
  await ctx.connection.collection('people').insertMany(PEOPLE as never[]);
}
