export type Via = "typed" | "link" | "search" | "history";
export type EntryKind = "page" | "nowhere" | "search";

export interface Person {
  id: string;
  name: string;
  sites: number;
}

export interface SearchResult {
  address: string;
  pageId: string;
  title: string;
  snippet: string;
}

export interface FramePage {
  id: string;
  rev: number;
  authorId: string;
  html: string;
  css: string;
}

export interface Entry {
  id: string;
  index: number;
  kind: EntryKind;
  address: string;
  pageId?: string;
  title: string;
  scrollY: number;
  query?: string;
  results?: SearchResult[];
  at: string;
  /** Times this person had arrived at this address before this entry. */
  priorVisits: number;
  page?: FramePage;
}

export interface SessionView {
  personId: string;
  rev: number;
  index: number;
  length: number;
  canBack: boolean;
  canForward: boolean;
  current: Entry | null;
}

export interface Visit {
  id: string;
  address: string;
  title: string;
  found: boolean;
  via: Via;
  at: string;
}

export interface HistoryPage {
  items: Visit[];
  nextCursor: string | null;
}

export interface SiteSummary {
  address: string;
  authorId: string;
  title: string;
  rev: number;
}

export interface PublishInput {
  address: string;
  title?: string;
  html: string;
  authorId: string;
}

export interface PublishResult {
  address: string;
  pageId: string;
  rev: number;
  title: string;
  created: boolean;
}

export interface PreviewResult {
  address: string;
  title: string;
  html: string;
  css: string;
}
