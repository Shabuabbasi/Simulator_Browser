/**
 * Who browsed what during the seed's one hour. Scripted steps make sure the
 * interesting shapes exist (a long trail, back/forward, a broken link, an
 * edit seen by some and not others); `wander` steps are seeded random walks
 * through the real session service, which adds repeat visits and noise.
 */
export type Step =
  /** Jump the clock to an absolute minute of the hour. */
  | { do: 'at'; minute: number }
  /** Go somewhere: arrives by link if the current page links there, else typed. */
  | { do: 'visit'; address: string }
  | { do: 'history'; address: string }
  | { do: 'back'; times?: number }
  | { do: 'forward'; times?: number }
  | { do: 'search'; q: string; open?: number }
  | { do: 'wander'; count: number };

export interface Trail {
  personId: string;
  startMinute: number;
  steps: Step[];
}

const v = (address: string): Step => ({ do: 'visit', address });

export const DEAD_ADDRESSES = ['leviathan.zz', 'drowned-bell.zz', 'the-old-pier.zz', 'moon-calendar.zz'];

export const SEARCH_WORDS = ['tide', 'lamp', 'salt', 'gull', 'kelp', 'bread', 'ferry', 'storm', 'knot', 'anemone'];

export const TRAILS: Trail[] = [
  {
    // A long, eight-deep trail, then back across part of it, then somewhere new
    // from the middle (which discards the forward entries).
    personId: 'mara',
    startMinute: 1,
    steps: [
      v('saltmere.zz'),
      v('tidepool.zz'),
      v('kelp-forest.zz'),
      v('ferry-log.zz'),
      v('tide-tables.zz'),
      v('weather-diary.zz'),
      v('lighthouse-keepers.zz'),
      v('saltworks.zz'),
      { do: 'back', times: 3 },
      { do: 'forward' },
      v('harbour-bakery.zz'),
      { do: 'search', q: 'salt', open: 0 },
      { do: 'back', times: 2 },
      { do: 'wander', count: 12 },
    ],
  },
  {
    // Edits saltworks.zz at minute 25 (see REVISIONS) and checks it afterwards.
    personId: 'tobias',
    startMinute: 3,
    steps: [
      v('lighthouse-keepers.zz'),
      v('weather-diary.zz'),
      { do: 'back' },
      v('saltworks.zz'),
      v('tide-tables.zz'),
      v('tidepool.zz'),
      { do: 'wander', count: 8 },
      { do: 'at', minute: 27 },
      v('saltworks.zz'),
      { do: 'wander', count: 10 },
    ],
  },
  {
    // Reads saltworks.zz before the edit and returns to it after, through history.
    personId: 'imogen',
    startMinute: 0,
    steps: [
      v('saltmere.zz'),
      v('harbour-bakery.zz'),
      { do: 'at', minute: 20 },
      v('saltworks.zz'),
      { do: 'wander', count: 8 },
      { do: 'at', minute: 40 },
      { do: 'history', address: 'saltworks.zz' },
      { do: 'back', times: 2 },
      { do: 'wander', count: 6 },
    ],
  },
  {
    // Goes looking for trouble, and for things that do not exist.
    personId: 'dev',
    startMinute: 5,
    steps: [
      v('gull-watch.zz'),
      v('mischief.zz'),
      { do: 'back' },
      v('tidepool.zz'),
      v('kelp-forest.zz'),
      v('leviathan.zz'),
      { do: 'back', times: 2 },
      { do: 'wander', count: 15 },
      { do: 'search', q: 'gull', open: 0 },
      { do: 'wander', count: 4 },
    ],
  },
  {
    personId: 'sol',
    startMinute: 8,
    steps: [
      v('net-menders.zz'),
      v('kelp-forest.zz'),
      v('the-old-pier.zz'),
      { do: 'back' },
      v('saltworks.zz'),
      { do: 'wander', count: 14 },
      { do: 'search', q: 'knot' },
      { do: 'back' },
      { do: 'wander', count: 4 },
    ],
  },
  {
    // Has been nearly everywhere: every site except mischief.zz, and every dead end.
    personId: 'wren',
    startMinute: 0,
    steps: [
      v('saltmere.zz'),
      v('tidepool.zz'),
      v('kelp-forest.zz'),
      v('ferry-log.zz'),
      v('lighthouse-keepers.zz'),
      v('saltworks.zz'),
      v('tide-tables.zz'),
      v('harbour-bakery.zz'),
      v('gull-watch.zz'),
      v('net-menders.zz'),
      v('weather-diary.zz'),
      v('leviathan.zz'),
      v('drowned-bell.zz'),
      v('the-old-pier.zz'),
      v('moon-calendar.zz'),
      { do: 'back', times: 4 },
      { do: 'wander', count: 20 },
    ],
  },
];
