import { Injectable } from '@nestjs/common';

/** Injectable clock so the seed can replay an hour of history deterministically. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}

/** A clock the seed (and tests) can set and advance by hand. */
export class ManualClock extends Clock {
  constructor(private current: Date) {
    super();
  }
  override now(): Date {
    return new Date(this.current.getTime());
  }
  set(date: Date): void {
    this.current = new Date(date.getTime());
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
