import { prisma } from "../db";
import { addDays, karachiDay } from "../dates";
import { getSettings, saveSettings } from "../settings";
import { isDue } from "../schedule";
import { extractFromPage, extractFromPosts, extractionEnabled, reviewEvents } from "./extract";
import { fetchPage, isFetchBlockedHost } from "./fetchPage";
import { facebookPageEvents, instagramHashtagCandidates } from "./sources/meta";
import { webSearchCandidates } from "./sources/webSearch";
import { freshXToken, xCandidates } from "./sources/x";
import { upsertEvent } from "./upsert";
import { canonicalUrl, host, pool } from "./util";
import { emptyStats, type Candidate, type ExtractedEvent, type ProviderTokens, type SourceRef, type SyncContext } from "./types";

export type Trigger = "manual" | "scheduled" | "url" | "cli";
const STALE_MS = 30 * 60_000;

export class SyncBusyError extends Error {}

/** Tokens of people who connected an account: the person who pressed Sync, plus anyone who opted in to scheduled syncs. */
async function collectTokens(userId?: string | null): Promise<ProviderTokens> {
  const accounts = await prisma.account.findMany({
    where: { OR: [{ user: { allowScheduledSync: true } }, ...(userId ? [{ userId }] : [])] },
    select: { id: true, provider: true, access_token: true, refresh_token: true, expires_at: true, scope: true },
  });
  const t: ProviderTokens = { facebook: [], instagramGraph: [], x: [] };
  const now = Math.floor(Date.now() / 1000);
  for (const a of accounts) {
    if (a.provider === "facebook" && a.access_token && (!a.expires_at || a.expires_at > now)) {
      t.facebook.push(a.access_token);
      if (/instagram_basic/.test(a.scope ?? process.env.AUTH_FACEBOOK_SCOPES ?? "")) t.instagramGraph.push(a.access_token);
    }
    if (a.provider === "twitter") {
      const tok = await freshXToken(a);
      if (tok) t.x.push(tok);
    }
    // LinkedIn and Instagram-Login tokens identify the person but give no access to public posts, so they aren't used for search.
  }
  return t;
}

export async function createRun(trigger: Trigger, userId?: string | null) {
  // one sync at a time; a run that has been "running" for 30 minutes is considered dead
  const running = await prisma.syncRun.findFirst({ where: { status: "running" }, orderBy: { startedAt: "desc" } });
  if (running) {
    if (Date.now() - running.startedAt.getTime() < STALE_MS) throw new SyncBusyError("A sync is already running.");
    await prisma.syncRun.update({ where: { id: running.id }, data: { status: "failed", finishedAt: new Date(), log: running.log + "\nMarked failed: timed out." } });
  }
  return prisma.syncRun.create({ data: { trigger, triggeredById: userId ?? null, stats: "{}", log: "" } });
}

export interface RunOptions {
  runId: string;
  trigger: Trigger;
  userId?: string | null;
  /** Only read this URL ("Scan a link") */
  url?: string;
  maxSeconds?: number;
}

export async function executeRun(opts: RunOptions) {
  const settings = await getSettings();
  const started = Date.now();
  const maxMs = (opts.maxSeconds ?? Number(process.env.SYNC_MAX_SECONDS || 780)) * 1000;
  const deadline = started + maxMs;
  const lines: string[] = [];
  const today = karachiDay();
  const ctx: SyncContext = {
    runId: opts.runId,
    settings,
    today,
    minDay: addDays(today, -settings.lookbackDays),
    maxDay: addDays(today, 365),
    deadline,
    stats: emptyStats(),
    log: (m) => {
      if (lines.length < 400) lines.push(`${new Date().toISOString().slice(11, 19)} ${m}`);
    },
    tokens: await collectTokens(opts.userId),
    timeLeft: () => deadline - Date.now(),
  };
  const watchedHosts = new Set(settings.watchedUrls.map(host).filter(Boolean));
  const flush = () =>
    prisma.syncRun.update({ where: { id: opts.runId }, data: { log: lines.join("\n").slice(0, 60_000), stats: JSON.stringify(ctx.stats) } }).catch(() => {});

  // Upserts run one at a time so two copies of an event found in parallel can't collide.
  let chain = Promise.resolve();
  const save = (ev: ExtractedEvent, src: SourceRef) => {
    ctx.stats.bySource[src.platform] = (ctx.stats.bySource[src.platform] ?? 0) + 1;
    chain = chain.then(() =>
      upsertEvent(ctx, ev, src, watchedHosts).catch((e) => {
        ctx.stats.errors++;
        ctx.log(`Save failed for "${ev.title}": ${(e as Error).message.slice(0, 120)}`);
      }),
    );
    return chain;
  };

  let status: "done" | "partial" | "failed" = "done";
  try {
    if (!extractionEnabled()) ctx.log("ANTHROPIC_API_KEY is not set: only pages with structured (JSON-LD) event data and Facebook Page events can be read.");

    // 1. Collect candidates
    const candidates: Candidate[] = [];
    if (opts.url) {
      candidates.push({ url: canonicalUrl(opts.url), platform: "manual", fetch: true, priority: 5 });
    } else {
      for (const u of settings.watchedUrls) candidates.push({ url: u, platform: "watched", fetch: true, priority: 4 });
      for (const u of settings.listingUrls) candidates.push({ url: u, platform: "listing", fetch: true, karachiContext: true, priority: 3 });
      const [web, xs, ig, fb] = await Promise.all([
        webSearchCandidates(ctx),
        xCandidates(ctx),
        instagramHashtagCandidates(ctx),
        facebookPageEvents(ctx),
      ]);
      candidates.push(...web, ...xs, ...ig);
      for (const f of fb) await save(f.event, { url: f.url, platform: "facebook" });
    }
    await flush();

    // de-duplicate URLs, keep the highest priority copy
    const byUrl = new Map<string, Candidate>();
    for (const c of candidates) {
      const prev = byUrl.get(c.url);
      if (!prev || (c.priority ?? 0) > (prev.priority ?? 0)) byUrl.set(c.url, { ...c, text: c.text ?? prev?.text });
    }
    const all = [...byUrl.values()].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    ctx.stats.candidates = all.length;

    // 2. Pages to read (login-walled social sites are never fetched; their search snippet or caption is used instead)
    const maxPages = Number(process.env.SYNC_MAX_PAGES || 150);
    const toFetch = all.filter((c) => c.fetch && !isFetchBlockedHost(c.url)).slice(0, maxPages);
    const fetchSet = new Set(toFetch.map((c) => c.url));
    const posts = all.filter((c) => c.text && (!fetchSet.has(c.url) || !c.fetch));

    await pool(toFetch, 4, async (c) => {
      if (ctx.timeLeft() < 45_000) return;
      const res = await fetchPage(c.url);
      if (!res.ok) {
        if (res.reason !== "error") ctx.stats.pagesBlocked++;
        else ctx.log(`Could not read ${c.url}: ${res.detail}`);
        if (c.text) posts.push(c); // fall back to the snippet
        if (opts.url) ctx.log(`Could not read this link (${res.reason}${res.detail ? `: ${res.detail}` : ""}).`);
        return;
      }
      ctx.stats.pagesFetched++;
      if (ctx.stats.pagesFetched % 5 === 0) void flush(); // live progress on the Sync page
      const page = res.page;
      const src: SourceRef = { url: c.url, platform: c.platform, title: page.title || c.title, snippet: c.text?.slice(0, 600) };
      // Structured data first: exact and free
      const ld = page.jsonLdEvents.filter((e) => c.karachiContext || /karachi/i.test(`${e.venue ?? ""} ${e.title}`));
      for (const e of await reviewEvents(ctx, ld)) await save(e, src);
      if (ld.length >= 3 && c.platform === "listing") return; // listing page fully described by its JSON-LD
      try {
        const evs = await extractFromPage(ctx, page);
        for (const e of evs) await save(e, src);
      } catch (e) {
        ctx.stats.errors++;
        ctx.log(`Extraction failed for ${c.url}: ${(e as Error).message.slice(0, 120)}`);
      }
    });

    // 3. Short posts and snippets in batches
    if (posts.length && ctx.timeLeft() > 30_000) {
      try {
        const found = await extractFromPosts(ctx, posts.map((p) => ({ url: p.url, text: p.text!, publishedAt: p.publishedAt })));
        for (const f of found) {
          const p = posts[f.postIndex];
          await save({ ...f.event, excerpt: f.event.excerpt ?? p.text?.slice(0, 600) }, { url: p.url, platform: p.platform, title: p.title, snippet: p.text?.slice(0, 600) });
        }
      } catch (e) {
        ctx.stats.errors++;
        ctx.log(`Post extraction failed: ${(e as Error).message.slice(0, 120)}`);
      }
    }
    await chain;
    if (ctx.timeLeft() < 45_000) {
      status = "partial";
      ctx.log("Stopped early to stay within the time limit; the next run continues where this left off.");
    }
    ctx.log(
      `Finished: ${ctx.stats.created} new, ${ctx.stats.updated} updated, ${ctx.stats.pagesFetched} pages read, ${ctx.stats.pagesBlocked} skipped by robots.txt or login walls.`,
    );
  } catch (e) {
    status = "failed";
    ctx.stats.errors++;
    ctx.log(`Sync failed: ${(e as Error).message}`);
  }
  await chain;
  await prisma.syncRun.update({
    where: { id: opts.runId },
    data: { status, finishedAt: new Date(), log: lines.join("\n").slice(0, 60_000), stats: JSON.stringify(ctx.stats) },
  });
  return { status, stats: ctx.stats };
}

/** Called at 11:59 PM Karachi time (cron, hPanel cron job or the internal scheduler); runs only when the chosen frequency says it's due. */
export async function runScheduledIfDue(now = new Date(), opts: { background?: (job: () => Promise<unknown>) => void } = {}) {
  const s = await getSettings();
  if (!isDue(s.scheduleFrequency, s.lastScheduledRun, now)) return { ran: false as const, reason: `Not due (${s.scheduleFrequency}).` };
  const run = await createRun("scheduled");
  await saveSettings({ lastScheduledRun: now.toISOString() });
  const job = () => executeRun({ runId: run.id, trigger: "scheduled" });
  if (opts.background) {
    opts.background(job);
    return { ran: true as const, runId: run.id, status: "started" as const };
  }
  const result = await job();
  return { ran: true as const, runId: run.id, ...result };
}
