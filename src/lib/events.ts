import type { Prisma } from "@prisma/client";
import { prisma, isMySql } from "./db";
import { dayToDate } from "./dates";
import { CATEGORY_KEYS, type CategoryKey } from "./categories";

export interface EventView {
  id: string;
  title: string;
  description: string | null;
  start: string;
  end: string | null;
  timeText: string | null;
  venue: string | null;
  organizer: string | null;
  category: CategoryKey;
  price: string | null;
  status: "confirmed" | "listed" | "expected";
  url: string;
  sourceCount: number;
}

export interface EventFilters {
  cats?: string[];
  status?: string;
  q?: string;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Case-insensitive "contains": MySQL collations already ignore case; PostgreSQL needs mode. */
const like = (q: string) => (isMySql() ? { contains: q } : { contains: q, mode: "insensitive" }) as Prisma.StringFilter<"Event">;

function where(from: string, to: string, f: EventFilters): Prisma.EventWhereInput {
  const w: Prisma.EventWhereInput = {
    hidden: false,
    startDate: { lte: dayToDate(to) },
    OR: [{ endDate: { gte: dayToDate(from) } }, { endDate: null, startDate: { gte: dayToDate(from) } }],
  };
  const and: Prisma.EventWhereInput[] = [];
  const cats = (f.cats ?? []).filter((c) => (CATEGORY_KEYS as string[]).includes(c));
  if (cats.length) and.push({ category: { in: cats } });
  if (f.status && ["confirmed", "listed", "expected"].includes(f.status)) and.push({ status: f.status });
  if (f.q) {
    const q = f.q.slice(0, 80);
    and.push({
      OR: [
        { title: like(q) },
        { venue: like(q) },
        { organizer: like(q) },
        { description: like(q) },
      ],
    });
  }
  if (and.length) w.AND = and;
  return w;
}

export async function getEventsBetween(from: string, to: string, f: EventFilters): Promise<EventView[]> {
  const rows = await prisma.event.findMany({
    where: where(from, to, f),
    orderBy: [{ startDate: "asc" }, { status: "asc" }, { title: "asc" }],
    include: { _count: { select: { sources: true } } },
    take: 2000,
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    start: day(r.startDate),
    end: r.endDate ? day(r.endDate) : null,
    timeText: r.timeText,
    venue: r.venue,
    organizer: r.organizer,
    category: (CATEGORY_KEYS as string[]).includes(r.category) ? (r.category as CategoryKey) : "professional",
    price: r.price,
    status: (["confirmed", "listed", "expected"].includes(r.status) ? r.status : "listed") as EventView["status"],
    url: r.url,
    sourceCount: r._count.sources,
  }));
}

/** Events touching `d`. */
export function onDay(events: EventView[], d: string) {
  const span = (e: EventView) => (e.end ? (Date.parse(e.end) - Date.parse(e.start)) / 86_400_000 : 0);
  const rank = { confirmed: 0, listed: 1, expected: 2 } as const;
  // single-day and short events first; festivals and exhibitions that run for weeks go last
  return events
    .filter((e) => e.start <= d && (e.end ?? e.start) >= d)
    .sort((a, b) => Number(span(a) >= 4) - Number(span(b) >= 4) || rank[a.status] - rank[b.status]);
}

export interface EventSourceView {
  url: string;
  host: string;
  platform: string;
  title: string | null;
  snippet: string | null;
  excerpt: string | null;
  foundAt: string;
  lastSeenAt: string;
}

export interface EventDetailView extends EventView {
  registrationUrl: string | null;
  contact: string | null;
  imageUrl: string | null;
  hidden: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  sources: EventSourceView[];
}

function hostOf(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

export async function getEventDetail(id: string): Promise<EventDetailView | null> {
  const r = await prisma.event.findUnique({ where: { id }, include: { sources: { orderBy: { foundAt: "asc" } } } });
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    start: day(r.startDate),
    end: r.endDate ? day(r.endDate) : null,
    timeText: r.timeText,
    venue: r.venue,
    organizer: r.organizer,
    category: (CATEGORY_KEYS as string[]).includes(r.category) ? (r.category as CategoryKey) : "professional",
    price: r.price,
    status: (["confirmed", "listed", "expected"].includes(r.status) ? r.status : "listed") as EventView["status"],
    url: r.url,
    sourceCount: r.sources.length,
    registrationUrl: r.registrationUrl,
    contact: r.contact,
    imageUrl: r.imageUrl,
    hidden: r.hidden,
    firstSeenAt: r.firstSeenAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
    sources: r.sources.map((s) => ({
      url: s.url,
      host: hostOf(s.url),
      platform: s.platform,
      title: s.title,
      snippet: s.snippet,
      excerpt: s.excerpt,
      foundAt: s.foundAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
    })),
  };
}
