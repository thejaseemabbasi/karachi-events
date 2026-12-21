import { addDays, parts } from "../../dates";
import { canonicalUrl, fetchJson, sleep } from "../util";
import type { Candidate, SyncContext } from "../types";

interface BraveResult { url: string; title: string; description?: string; page_age?: string; age?: string }

/** Fills {month}/{year} for each month that the look-ahead window touches. */
export function expandQueries(templates: string[], today: string, lookaheadDays: number): string[] {
  const months = new Map<string, { month: string; year: number }>();
  for (let d = 0; d <= lookaheadDays; d += 7) {
    const p = parts(addDays(today, d));
    months.set(`${p.year}-${p.month}`, { month: p.month, year: p.year });
  }
  const out = new Set<string>();
  for (const t of templates) {
    if (!/\{month\}|\{year\}/.test(t)) {
      out.add(t);
      continue;
    }
    for (const { month, year } of months.values()) out.add(t.replaceAll("{month}", month).replaceAll("{year}", String(year)));
  }
  return [...out];
}

export async function webSearchCandidates(ctx: SyncContext): Promise<Candidate[]> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) {
    ctx.log("Web search skipped: BRAVE_SEARCH_API_KEY is not set.");
    return [];
  }
  const queries = expandQueries(ctx.settings.searchQueries, ctx.today, ctx.settings.lookaheadDays);
  const out: Candidate[] = [];
  let failures = 0;
  for (const q of queries) {
    if (ctx.timeLeft() < 120_000) break; // keep time for reading pages
    try {
      const u = new URL("https://api.search.brave.com/res/v1/web/search");
      u.search = new URLSearchParams({ q, count: "20", country: "PK", search_lang: "en", freshness: "pm" }).toString();
      const j = await fetchJson<{ web?: { results?: BraveResult[] } }>(u.toString(), {
        headers: { accept: "application/json", "x-subscription-token": key },
      });
      for (const r of j.web?.results ?? []) {
        out.push({
          url: canonicalUrl(r.url),
          platform: /linkedin\.com/.test(r.url) ? "linkedin" : /facebook\.com/.test(r.url) ? "facebook" : /instagram\.com/.test(r.url) ? "instagram" : /(x|twitter)\.com/.test(r.url) ? "x" : "web",
          title: r.title,
          text: [r.title, r.description].filter(Boolean).join("\n").replace(/<[^>]+>/g, ""),
          fetch: true,
          publishedAt: r.page_age,
          priority: 1,
        });
      }
      await sleep(1100); // free tier allows ~1 request/second
    } catch (e) {
      failures++;
      ctx.stats.errors++;
      if (failures <= 3) ctx.log(`Search failed for "${q}": ${(e as Error).message}`);
      if (failures >= 5) {
        ctx.log("Stopping web search after repeated failures.");
        break;
      }
    }
  }
  ctx.log(`Web search: ${queries.length} queries, ${out.length} results.`);
  return out;
}
