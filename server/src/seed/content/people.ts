export interface SeedPerson {
  id: string;
  name: string;
}

/**
 * Six people. Mara and Tobias each author three sites, Imogen and Dev two.
 * Wren has been nearly everywhere (see trails.ts).
 */
export const PEOPLE: SeedPerson[] = [
  { id: 'mara', name: 'Mara Okafor' },
  { id: 'tobias', name: 'Tobias Lindqvist' },
  { id: 'imogen', name: 'Imogen Reyes' },
  { id: 'dev', name: 'Dev Prakash' },
  { id: 'sol', name: 'Sol Haraldsen' },
  { id: 'wren', name: 'Wren Adeyemi' },
];
