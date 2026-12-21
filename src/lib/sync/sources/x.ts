import { prisma } from "../../db";
import { canonicalUrl, fetchJson } from "../util";
import type { Candidate, SyncContext } from "../types";

interface Tweet { id: string; text: string; created_at?: string; author_id?: string; entities?: { urls?: { expanded_url?: string }[] } }

/** Refreshes an expired X OAuth 2.0 user token (needs the offline.access scope, which we request). */
export async function freshXToken(account: { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null }) {
  const now = Math.floor(Date.now() / 1000);
  if (account.access_token && (!account.expires_at || account.expires_at > now + 60)) return account.access_token;
  if (!account.refresh_token || !process.env.AUTH_TWITTER_ID) return null;
  const basic = Buffer.from(`${process.env.AUTH_TWITTER_ID}:${process.env.AUTH_TWITTER_SECRET}`).toString("base64");
  try {
    const j = await fetchJson<{ access_token: string; refresh_token?: string; expires_in?: number }>("https://api.x.com/2/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${basic}` },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: account.refresh_token }).toString(),
    });
    await prisma.account.update({
      where: { id: account.id },
      data: { access_token: j.access_token, refresh_token: j.refresh_token ?? account.refresh_token, expires_at: j.expires_in ? now + j.expires_in : null },
    });
    return j.access_token;
  } catch {
    return null;
  }
}

export async function xCandidates(ctx: SyncContext): Promise<Candidate[]> {
  const tokens = [...ctx.tokens.x, ...(process.env.X_BEARER_TOKEN ? [process.env.X_BEARER_TOKEN] : [])];
  if (!tokens.length) {
    ctx.log("X skipped: no connected X account allowed for sync and no X_BEARER_TOKEN.");
    return [];
  }
  const u = new URL("https://api.x.com/2/tweets/search/recent");
  u.search = new URLSearchParams({
    query: ctx.settings.xQuery,
    max_results: "100",
    "tweet.fields": "created_at,entities,author_id",
    expansions: "author_id",
    "user.fields": "username",
  }).toString();
  for (const token of tokens) {
    try {
      const j = await fetchJson<{ data?: Tweet[]; includes?: { users?: { id: string; username: string }[] } }>(u.toString(), {
        headers: { authorization: `Bearer ${token}` },
      });
      const names = new Map((j.includes?.users ?? []).map((x) => [x.id, x.username]));
      const out: Candidate[] = [];
      for (const t of j.data ?? []) {
        const handle = names.get(t.author_id ?? "") ?? "i";
        out.push({ url: `https://x.com/${handle}/status/${t.id}`, platform: "x", text: t.text, fetch: false, publishedAt: t.created_at });
        for (const link of t.entities?.urls ?? []) {
          if (link.expanded_url && !/(x|twitter)\.com/.test(link.expanded_url))
            out.push({ url: canonicalUrl(link.expanded_url), platform: "web", fetch: true, priority: 2 });
        }
      }
      ctx.log(`X: ${j.data?.length ?? 0} posts.`);
      return out;
    } catch (e) {
      ctx.stats.errors++;
      ctx.log(`X search failed (${(e as Error).message.slice(0, 120)}). Search needs a paid X API tier.`);
    }
  }
  return [];
}
