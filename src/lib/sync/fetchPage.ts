import * as cheerio from "cheerio";
import { host } from "./util";
import type { ExtractedEvent } from "./types";
import { cleanVenue, normalizeCategory } from "../categories";

const UA = process.env.SYNC_USER_AGENT || "KarachiEventsBot/1.0";
const MAX_BYTES = 1_500_000;
const robotsCache = new Map<string, { disallow: string[]; allow: string[] } | null>();

/** Sites that refuse automated reading or require a login. We never try to get around this. */
const NO_FETCH_HOSTS = ["linkedin.com", "facebook.com", "instagram.com", "x.com", "twitter.com", "threads.net", "threads.com", "tiktok.com"];

export function isFetchBlockedHost(url: string): boolean {
  const h = host(url);
  return NO_FETCH_HOSTS.some((b) => h === b || h.endsWith("." + b));
}

async function robotsFor(origin: string) {
  if (robotsCache.has(origin)) return robotsCache.get(origin)!;
  let rules: { disallow: string[]; allow: string[] } | null = null;
  try {
    const r = await fetch(origin + "/robots.txt", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(8000) });
    if (r.ok) rules = parseRobots(await r.text(), UA);
  } catch {
    rules = null;
  }
  robotsCache.set(origin, rules);
  return rules;
}

/** Minimal robots.txt reader: rules for our bot name, else for "*". */
export function parseRobots(txt: string, ua: string) {
  const token = ua.split("/")[0].toLowerCase();
  const groups: { agents: string[]; disallow: string[]; allow: string[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], disallow: [], allow: [] }));
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (k === "disallow" && v) cur.disallow.push(v);
    if (k === "allow" && v) cur.allow.push(v);
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== "*" && token.includes(a)));
  const star = groups.find((g) => g.agents.includes("*"));
  const g = mine ?? star;
  return g ? { disallow: g.disallow, allow: g.allow } : { disallow: [], allow: [] };
}

export function robotsAllows(rules: { disallow: string[]; allow: string[] } | null, path: string): boolean {
  if (!rules) return true;
  const match = (p: string) => {
    const re = new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    return re.test(path);
  };
  const longest = (list: string[]) => list.filter(match).reduce((a, p) => Math.max(a, p.length), -1);
  const d = longest(rules.disallow), a = longest(rules.allow);
  return d < 0 || a >= d;
}

export interface FetchedPage {
  url: string;
  title: string;
  text: string;
  jsonLdEvents: ExtractedEvent[];
  publishedAt?: string;
}

export type FetchResult = { ok: true; page: FetchedPage } | { ok: false; reason: "blocked" | "robots" | "error"; detail?: string };

export async function fetchPage(url: string): Promise<FetchResult> {
  if (isFetchBlockedHost(url)) return { ok: false, reason: "blocked", detail: "login-walled social site" };
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, reason: "error", detail: "bad url" };
  }
  const rules = await robotsFor(u.origin);
  if (!robotsAllows(rules, u.pathname + u.search)) return { ok: false, reason: "robots" };
  try {
    const r = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/pdf;q=0.5,*/*;q=0.3", "accept-language": "en,ur;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) return { ok: false, reason: "error", detail: `HTTP ${r.status}` };
    const type = r.headers.get("content-type") || "";
    if (!/html|xml|text\/plain/.test(type)) return { ok: false, reason: "error", detail: `unsupported ${type.split(";")[0]}` };
    const buf = await r.arrayBuffer();
    const html = new TextDecoder().decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf);
    return { ok: true, page: parseHtml(r.url || url, html) };
  } catch (e) {
    return { ok: false, reason: "error", detail: (e as Error).message.slice(0, 120) };
  }
}

export function parseHtml(url: string, html: string): FetchedPage {
  const $ = cheerio.load(html);
  const jsonLdEvents: ExtractedEvent[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      collectLdEvents(JSON.parse($(el).contents().text()), jsonLdEvents, url);
    } catch {
      /* malformed JSON-LD */
    }
  });
  const publishedAt =
    $('meta[property="article:published_time"]').attr("content") || $("time[datetime]").first().attr("datetime") || undefined;
  const title = ($("meta[property='og:title']").attr("content") || $("title").text() || "").trim();
  $("script,style,noscript,svg,iframe,form,header nav,footer,[aria-hidden=true]").remove();
  // keep link targets so the model can return a per-event details URL
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href");
    const t = $(a).text().trim();
    if (href && t && t.length > 3 && !href.startsWith("#") && !href.startsWith("javascript")) {
      try {
        $(a).text(`${t} <${new URL(href, url).toString()}>`);
      } catch {
        /* ignore */
      }
    }
  });
  const root = $("main").length ? $("main") : $("body");
  const text = root
    .text()
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 60_000);
  return { url, title, text, jsonLdEvents, publishedAt };
}

type Ld = Record<string, unknown>;
const EVENT_TYPES = /Event$/;

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+|#39);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

function str(v: unknown): string | undefined {
  if (typeof v === "string") return decodeEntities(v).replace(/<[^>]+>/g, "").trim() || undefined;
  if (Array.isArray(v)) return str(v[0]);
  if (v && typeof v === "object" && "name" in v) return str((v as Ld).name);
  return undefined;
}

function karachiDayOf(iso?: string): string | undefined {
  if (!iso) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return undefined;
  return new Date(t + 5 * 3_600_000).toISOString().slice(0, 10);
}

function timeOf(iso?: string): string | undefined {
  if (!iso) return undefined;
  const m = iso.match(/T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return undefined;
  let h = Number(m[1]), min = Number(m[2]);
  const off = m[3];
  // Many listings store "midnight UTC" when they have no time; treat that as no time
  if ((off === "Z" || off === "+00:00" || off === "+0000") && h === 0 && min === 0) return undefined;
  if (off && !/^\+05:?00$/.test(off)) {
    const d = new Date(Date.parse(iso) + 5 * 3_600_000);
    h = d.getUTCHours();
    min = d.getUTCMinutes();
  }
  if (h === 0 && min === 0) return undefined;
  return `${((h + 11) % 12) + 1}:${String(min).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function collectLdEvents(node: unknown, out: ExtractedEvent[], pageUrl: string) {
  if (Array.isArray(node)) return node.forEach((n) => collectLdEvents(n, out, pageUrl));
  if (!node || typeof node !== "object") return;
  const o = node as Ld;
  if (o["@graph"]) collectLdEvents(o["@graph"], out, pageUrl);
  if (o.itemListElement) collectLdEvents(o.itemListElement, out, pageUrl);
  if (o.item) collectLdEvents(o.item, out, pageUrl);
  const type = ([] as unknown[]).concat(o["@type"] ?? []).map(String);
  if (!type.some((t) => EVENT_TYPES.test(t))) return;
  const name = str(o.name);
  const start = karachiDayOf(str(o.startDate));
  if (!name || !start) return;
  const loc = o.location as Ld | undefined;
  const address = loc && typeof loc === "object" ? (loc.address as Ld | string | undefined) : undefined;
  const addressText = typeof address === "string" ? address : address ? [address.streetAddress, address.addressLocality, address.addressRegion].filter(Boolean).join(", ") : "";
  const venue = cleanVenue(decodeEntities([str(loc), addressText].filter(Boolean).join(", "))) || undefined;
  const offers = ([] as Ld[]).concat((o.offers as Ld) ?? []);
  const price = offers.length && offers[0].price != null ? `${offers[0].priceCurrency ?? "Rs"} ${offers[0].price}` : undefined;
  const offerUrl = offers.length ? str(offers[0].url) : undefined;
  const abs = (u?: string) => {
    try {
      return u ? new URL(u, pageUrl).toString() : undefined;
    } catch {
      return undefined;
    }
  };
  out.push({
    title: name,
    startDate: start,
    endDate: karachiDayOf(str(o.endDate)) ?? null,
    timeText: timeOf(str(o.startDate)) ?? null,
    venue: venue ?? null,
    organizer: str(o.organizer) ?? null,
    category: normalizeCategory(type.join(" ") + " " + name),
    price: price ?? null,
    url: abs(str(o.url)) ?? pageUrl,
    description: str(o.description)?.slice(0, 700) ?? null,
    imageUrl: abs(typeof o.image === "object" && o.image && "url" in (o.image as Ld) ? str((o.image as Ld).url) : str(o.image)) ?? null,
    registrationUrl: abs(offerUrl) ?? null,
    excerpt: str(o.description)?.slice(0, 400) ?? null,
  });
}
