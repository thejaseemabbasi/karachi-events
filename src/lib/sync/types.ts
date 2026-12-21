import type { AppSettings } from "../settings";
import type { CategoryKey, StatusKey } from "../categories";

export type Platform = "web" | "listing" | "watched" | "x" | "facebook" | "instagram" | "linkedin" | "manual" | "seed";

/** Something that may contain events: a page to fetch, or a post whose text we already have. */
export interface Candidate {
  url: string;
  platform: Platform;
  title?: string;
  /** Text we already have (post caption, search snippet). */
  text?: string;
  /** Fetch the URL and read the page. */
  fetch: boolean;
  /** Page is known to be about Karachi (listing pages), so JSON-LD events need no city check. */
  karachiContext?: boolean;
  /** When the post was published, helps resolve "this Saturday". */
  publishedAt?: string;
  priority?: number;
}

export interface ExtractedEvent {
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string | null;
  timeText?: string | null;
  venue?: string | null;
  organizer?: string | null;
  category: CategoryKey;
  price?: string | null;
  url?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  registrationUrl?: string | null;
  contact?: string | null;
  /** The sentences in the source that describe this event */
  excerpt?: string | null;
  tentative?: boolean;
}

export interface SourceRef {
  url: string;
  platform: Platform;
  /** Page or post title */
  title?: string;
  snippet?: string;
}

export interface SyncStats {
  candidates: number;
  pagesFetched: number;
  pagesBlocked: number;
  llmCalls: number;
  extracted: number;
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  bySource: Record<string, number>;
}

export interface SyncContext {
  runId: string;
  settings: AppSettings;
  today: string;
  minDay: string;
  maxDay: string;
  deadline: number;
  stats: SyncStats;
  log: (msg: string) => void;
  tokens: ProviderTokens;
  timeLeft: () => number;
}

export interface ProviderTokens {
  facebook: string[];
  instagramGraph: string[]; // Facebook-login tokens that carry instagram_basic
  x: string[];
}

export function emptyStats(): SyncStats {
  return { candidates: 0, pagesFetched: 0, pagesBlocked: 0, llmCalls: 0, extracted: 0, created: 0, updated: 0, skipped: 0, errors: 0, bySource: {} };
}

export type { CategoryKey, StatusKey };
