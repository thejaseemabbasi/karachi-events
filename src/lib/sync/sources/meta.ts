import { normalizeCategory } from "../../categories";
import { fetchJson } from "../util";
import type { Candidate, ExtractedEvent, SyncContext } from "../types";

const G = "https://graph.facebook.com/v21.0";

interface FbEvent { id: string; name: string; description?: string; start_time?: string; end_time?: string; place?: { name?: string; location?: { city?: string; street?: string } } }

const kDay = (iso?: string) => (iso ? new Date(Date.parse(iso) + 5 * 3_600_000).toISOString().slice(0, 10) : undefined);

/** Upcoming events of the Facebook Pages listed in settings. */
export async function facebookPageEvents(ctx: SyncContext): Promise<{ event: ExtractedEvent; url: string }[]> {
  const pages = ctx.settings.facebookPages;
  if (!pages.length) return [];
  const tokens = [...ctx.tokens.facebook, ...(process.env.FACEBOOK_APP_TOKEN ? [process.env.FACEBOOK_APP_TOKEN] : [])];
  if (!tokens.length) {
    ctx.log("Facebook Pages skipped: no connected Facebook account allowed for sync and no FACEBOOK_APP_TOKEN.");
    return [];
  }
  const out: { event: ExtractedEvent; url: string }[] = [];
  for (const page of pages) {
    let done = false;
    for (const token of tokens) {
      try {
        const j = await fetchJson<{ data?: FbEvent[] }>(
          `${G}/${encodeURIComponent(page)}/events?time_filter=upcoming&limit=50&fields=id,name,description,start_time,end_time,place&access_token=${encodeURIComponent(token)}`,
        );
        for (const e of j.data ?? []) {
          const city = e.place?.location?.city;
          if (city && !/karachi/i.test(city)) continue;
          const start = kDay(e.start_time);
          if (!start) continue;
          const url = `https://www.facebook.com/events/${e.id}`;
          out.push({
            url,
            event: {
              title: e.name,
              startDate: start,
              endDate: kDay(e.end_time) !== start ? kDay(e.end_time) ?? null : null,
              venue: [e.place?.name, e.place?.location?.street].filter(Boolean).join(", ") || null,
              organizer: page,
              category: normalizeCategory(`${e.name} ${e.description ?? ""}`),
              description: e.description?.slice(0, 700) ?? null,
              excerpt: e.description?.slice(0, 400) ?? null,
              url,
            },
          });
        }
        done = true;
        break;
      } catch (e) {
        ctx.stats.errors++;
        ctx.log(`Facebook page ${page}: ${(e as Error).message.slice(0, 140)}`);
      }
    }
    if (!done) continue;
  }
  ctx.log(`Facebook Pages: ${out.length} events from ${pages.length} pages.`);
  return out;
}

/** Recent public posts for each hashtag, through the Instagram Graph API (needs a linked business account). */
export async function instagramHashtagCandidates(ctx: SyncContext): Promise<Candidate[]> {
  const tags = ctx.settings.instagramHashtags;
  if (!tags.length) return [];
  if (!ctx.tokens.instagramGraph.length) {
    ctx.log("Instagram hashtags skipped: needs a Facebook login with instagram_basic and a linked Instagram business account.");
    return [];
  }
  for (const token of ctx.tokens.instagramGraph) {
    try {
      const pages = await fetchJson<{ data?: { instagram_business_account?: { id: string } }[] }>(
        `${G}/me/accounts?fields=instagram_business_account&access_token=${encodeURIComponent(token)}`,
      );
      const igId = pages.data?.find((p) => p.instagram_business_account)?.instagram_business_account?.id;
      if (!igId) continue;
      const out: Candidate[] = [];
      for (const tag of tags.slice(0, 30)) {
        const h = await fetchJson<{ data?: { id: string }[] }>(
          `${G}/ig_hashtag_search?user_id=${igId}&q=${encodeURIComponent(tag)}&access_token=${encodeURIComponent(token)}`,
        );
        const hid = h.data?.[0]?.id;
        if (!hid) continue;
        const media = await fetchJson<{ data?: { caption?: string; permalink?: string; timestamp?: string }[] }>(
          `${G}/${hid}/recent_media?user_id=${igId}&fields=caption,permalink,timestamp&limit=50&access_token=${encodeURIComponent(token)}`,
        );
        for (const m of media.data ?? [])
          if (m.caption && m.permalink) out.push({ url: m.permalink, platform: "instagram", text: m.caption, fetch: false, publishedAt: m.timestamp });
      }
      ctx.log(`Instagram: ${out.length} posts from ${tags.length} hashtags.`);
      return out;
    } catch (e) {
      ctx.stats.errors++;
      ctx.log(`Instagram hashtag search failed: ${(e as Error).message.slice(0, 140)}`);
    }
  }
  return [];
}
