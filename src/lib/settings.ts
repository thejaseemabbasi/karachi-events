import { prisma } from "./db";

export type Frequency = "off" | "daily" | "alternate" | "weekly";

export interface AppSettings {
  scheduleFrequency: Frequency;
  /** Karachi local time the scheduler aims for, "HH:MM" (the cron must fire at this time; see README) */
  scheduleTime: string;
  /** How many days ahead each sync looks for events */
  lookaheadDays: number;
  /** Also keep events that started up to this many days ago when re-checking */
  lookbackDays: number;
  /** Search-engine queries. {month} and {year} are filled in for every month in the look-ahead window */
  searchQueries: string[];
  /** Event listing platforms fetched on every run */
  listingUrls: string[];
  /** Organisations' own event pages fetched on every run */
  watchedUrls: string[];
  /** X recent-search query */
  xQuery: string;
  /** Facebook Page ids or usernames whose upcoming events are read */
  facebookPages: string[];
  /** Instagram hashtags (without #) searched through the Instagram Graph API */
  instagramHashtags: string[];
  lastScheduledRun: string | null; // ISO timestamp
}

export const DEFAULT_SETTINGS: AppSettings = {
  scheduleFrequency: "alternate",
  scheduleTime: "23:59",
  lookaheadDays: 60,
  lookbackDays: 1,
  searchQueries: [
    "Karachi events {month} {year}",
    "Karachi concert {month} {year}",
    "Karachi festival {month} {year}",
    "Karachi exhibition expo {month} {year}",
    "Karachi conference summit {month} {year}",
    "Karachi seminar workshop {month} {year}",
    "Karachi theatre play {month} {year}",
    "Karachi qawwali mehfil {month} {year}",
    "Karachi seerat conference ijtema {month} {year}",
    "Karachi university event {month} {year}",
    "IBA Karachi event {month} {year}",
    "Habib University event {month} {year}",
    "University of Karachi seminar {month} {year}",
    "NED University event {month} {year}",
    "Bahria University Karachi event {month} {year}",
    "SZABIST Karachi event {month} {year}",
    "Arts Council Karachi {month} {year}",
    "Karachi rally jalsa {month} {year}",
    "Karachi marathon tournament {month} {year}",
    "Karachi startup tech meetup {month} {year}",
    "site:linkedin.com/posts Karachi event {month} {year}",
    "site:linkedin.com/events Karachi {year}",
    "site:facebook.com/events Karachi {month}",
    "site:instagram.com Karachi event {month} {year}",
    "site:x.com Karachi event {month} {year}",
    "site:eventbrite.com Karachi {month} {year}",
    "site:allevents.in Karachi {month} {year}",
  ],
  listingUrls: [
    "https://hiccuphq.com/",
    "https://pakevents.pk/karachi/concerts",
    "https://events.buyticket.pk/city/karachi",
    "https://ticketkaro.pk/events",
    "https://allevents.in/karachi/all",
    "https://stayhappening.com/karachi",
    "https://belong.events/city/karachi",
    "https://www.eventbrite.com/d/pakistan--karachi/events/",
    "https://www.meetup.com/find/pk--karachi/",
    "https://10times.com/karachi-pk",
  ],
  watchedUrls: [
    "https://www.artscouncil.org.pk/category/karachi/",
    "https://www.afkarachi.com/afk-events",
    "https://cee.iba.edu.pk/program-calendar.php",
    "https://iba.edu.pk/",
    "https://habib.edu.pk/HU-news/category/events/",
    "https://www.neduet.edu.pk/",
    "https://www.bahria.edu.pk/",
    "https://szabist.edu.pk/",
    "https://www.uok.edu.pk/",
    "https://www.aku.edu/events/pages/event-list.aspx",
    "https://icap.org.pk/events-learnings/events-conferences/cpd-calendar/",
    "https://dawateislami.org/",
    "https://www.dawateislami.net/activities/",
    "https://register.gdgkolachi.com/",
    "https://www.pmi.org/chapters/karachi",
    "https://isacakarachi.org/events/",
    "https://kpc.com.pk/",
  ],
  xQuery:
    "Karachi (event OR concert OR seminar OR conference OR workshop OR festival OR exhibition OR mehfil OR ijtema OR rally) -is:retweet",
  facebookPages: [],
  instagramHashtags: ["karachievents", "karachi", "eventsinkarachi", "karachiconcert"],
  lastScheduledRun: null,
};

const LIST_KEYS = new Set<keyof AppSettings>([
  "searchQueries",
  "listingUrls",
  "watchedUrls",
  "facebookPages",
  "instagramHashtags",
]);

export async function getSettings(): Promise<AppSettings> {
  const rows = await prisma.setting.findMany();
  const s: AppSettings = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) {
    const k = r.key as keyof AppSettings;
    if (!(k in s)) continue;
    try {
      (s as unknown as Record<string, unknown>)[k] = JSON.parse(r.value);
    } catch {
      /* ignore malformed value, keep default */
    }
  }
  return s;
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<void> {
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    await prisma.setting.upsert({
      where: { key: k },
      create: { key: k, value: JSON.stringify(v) },
      update: { value: JSON.stringify(v) },
    });
  }
}

/** Splits a textarea value into a clean list. */
export function toList(text: string, key: keyof AppSettings): string[] {
  const out = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (key === "instagramHashtags" ? l.replace(/^#/, "") : l));
  return LIST_KEYS.has(key) ? Array.from(new Set(out)) : out;
}
