import { prisma } from "../db";
import { addDays, dayToDate } from "../dates";
import { cleanVenue, looksLikeNonEvent } from "../categories";
import { fingerprint, sameEvent } from "./dedupe";
import { createHash } from "node:crypto";
import { host } from "./util";
import type { ExtractedEvent, SourceRef, SyncContext } from "./types";

/** Sources we treat as "confirmed": the organisers' own sites, government, universities and newspapers. */
const OFFICIAL = [
  /\.edu\.pk$/, /\.gov\.pk$/, /\.edu$/, /\.ac\.uk$/,
  /(^|\.)dawn\.com$/, /(^|\.)tribune\.com\.pk$/, /(^|\.)thenews\.com\.pk$/, /(^|\.)brecorder\.com$/, /(^|\.)geo\.tv$/,
  /(^|\.)arynews\.tv$/, /(^|\.)app\.com\.pk$/, /(^|\.)dailytimes\.com\.pk$/, /(^|\.)nation\.com\.pk$/,
  /(^|\.)artscouncil\.org\.pk$/, /(^|\.)afkarachi\.com$/, /(^|\.)dawateislami\.(org|net)$/, /(^|\.)icap\.org\.pk$/,
  /(^|\.)aku\.edu$/, /(^|\.)pmi\.org$/, /(^|\.)napa\.org\.pk$/, /(^|\.)kpc\.com\.pk$/,
];

export function statusFor(ev: ExtractedEvent, src: SourceRef, watchedHosts: Set<string>): "confirmed" | "listed" | "expected" {
  if (ev.tentative) return "expected";
  const h = host(src.url);
  if (OFFICIAL.some((re) => re.test(h)) || watchedHosts.has(h)) return "confirmed";
  return "listed";
}

const rank = { expected: 0, listed: 1, confirmed: 2 } as const;

export async function upsertEvent(ctx: SyncContext, ev: ExtractedEvent, src: SourceRef, watchedHosts: Set<string>) {
  ctx.stats.extracted++;
  if (ev.startDate < ctx.minDay || ev.startDate > ctx.maxDay || looksLikeNonEvent(ev.title, ev.venue)) {
    ctx.stats.skipped++;
    return;
  }
  ev = { ...ev, venue: cleanVenue(ev.venue) };
  const status = statusFor(ev, src, watchedHosts);
  const fp = fingerprint(ev.title, ev.startDate);
  let existing = await prisma.event.findUnique({ where: { fingerprint: fp } });
  if (!existing) {
    const near = await prisma.event.findMany({
      where: {
        startDate: { gte: dayToDate(addDays(ev.startDate, -7)), lte: dayToDate(addDays(ev.endDate || ev.startDate, 1)) },
      },
      take: 400,
    });
    existing =
      near.find((n) =>
        sameEvent(
          { title: n.title, startDate: n.startDate.toISOString().slice(0, 10), endDate: n.endDate?.toISOString().slice(0, 10), venue: n.venue },
          ev,
        ),
      ) ?? null;
  }
  const urlHash = createHash("sha256").update(src.url).digest("hex").slice(0, 40);
  const srcData = {
    url: src.url,
    urlHash,
    platform: src.platform,
    title: src.title?.slice(0, 300) ?? null,
    snippet: src.snippet?.slice(0, 600) ?? null,
    excerpt: ev.excerpt?.slice(0, 800) ?? null,
  };

  if (existing) {
    const keepText = existing.manual;
    const better = rank[status] > rank[existing.status as keyof typeof rank];
    await prisma.event.update({
      where: { id: existing.id },
      data: {
        lastSeenAt: new Date(),
        status: better && !keepText ? status : undefined,
        timeText: !keepText && !existing.timeText && ev.timeText ? ev.timeText : undefined,
        venue: !keepText && !existing.venue && ev.venue ? ev.venue : undefined,
        organizer: !keepText && !existing.organizer && ev.organizer ? ev.organizer : undefined,
        price: !keepText && !existing.price && ev.price ? ev.price : undefined,
        // keep the fuller description
        description: !keepText && ev.description && ev.description.length > (existing.description?.length ?? 0) ? ev.description : undefined,
        registrationUrl: !keepText && !existing.registrationUrl && ev.registrationUrl ? ev.registrationUrl : undefined,
        contact: !keepText && !existing.contact && ev.contact ? ev.contact : undefined,
        imageUrl: !keepText && !existing.imageUrl && ev.imageUrl ? ev.imageUrl : undefined,
        endDate: !keepText && !existing.endDate && ev.endDate ? dayToDate(ev.endDate) : undefined,
        // prefer the organiser's own page as the main link once we have it
        url: !keepText && better && ev.url ? ev.url : undefined,
        sources: {
          upsert: {
            where: { eventId_urlHash: { eventId: existing.id, urlHash } },
            create: srcData,
            update: { lastSeenAt: new Date(), excerpt: srcData.excerpt ?? undefined, title: srcData.title ?? undefined },
          },
        },
      },
    });
    ctx.stats.updated++;
    return;
  }

  await prisma.event.create({
    data: {
      title: ev.title,
      description: ev.description ?? null,
      startDate: dayToDate(ev.startDate),
      endDate: ev.endDate ? dayToDate(ev.endDate) : null,
      timeText: ev.timeText ?? null,
      venue: ev.venue ?? null,
      organizer: ev.organizer ?? null,
      category: ev.category,
      price: ev.price ?? null,
      status,
      url: ev.url || src.url,
      imageUrl: ev.imageUrl ?? null,
      registrationUrl: ev.registrationUrl ?? null,
      contact: ev.contact ?? null,
      fingerprint: fp,
      sources: { create: srcData },
    },
  });
  ctx.stats.created++;
}
