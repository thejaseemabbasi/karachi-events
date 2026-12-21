import { NextResponse } from "next/server";
import { getEventsBetween } from "@/lib/events";
import { isDay, karachiDay, addDays } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** Public JSON feed: /api/events?from=2026-12-01&to=2026-12-31 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const from = isDay(u.searchParams.get("from")) ? u.searchParams.get("from")! : karachiDay();
  const to = isDay(u.searchParams.get("to")) ? u.searchParams.get("to")! : addDays(from, 30);
  const events = await getEventsBetween(from, to, {});
  return NextResponse.json({ from, to, count: events.length, events });
}
