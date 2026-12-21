import { after, NextResponse } from "next/server";
import { runScheduledIfDue, SyncBusyError } from "@/lib/sync/run";

export const dynamic = "force-dynamic";
export const maxDuration = 800; // seconds; Vercel caps this by plan

/**
 * Scheduled sync trigger. Call it daily at 11:59 PM Karachi time (18:59 UTC); Settings decide
 * whether a run is due (every day / every other day / weekly / off).
 * Auth: "Authorization: Bearer <CRON_SECRET>" header, or ?key=<CRON_SECRET> for cron tools that can't set headers.
 * The sync continues in the background; the response returns right away so proxies don't time out.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const key = new URL(req.url).searchParams.get("key");
  if (!secret || (req.headers.get("authorization") !== `Bearer ${secret}` && key !== secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const r = await runScheduledIfDue(new Date(), { background: (job) => after(() => job().then(() => undefined)) });
    return NextResponse.json(r, { status: r.ran ? 202 : 200 });
  } catch (e) {
    if (e instanceof SyncBusyError) return NextResponse.json({ ran: false, reason: e.message });
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
