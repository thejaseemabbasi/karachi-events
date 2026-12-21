import { getEventDetail } from "@/lib/events";
import { addDays } from "@/lib/dates";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const d = (day: string) => day.replaceAll("-", "");

/** "Add to calendar" file (all-day event; the published time is in the description). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await getEventDetail(id);
  if (!e || e.hidden) return new Response("Not found", { status: 404 });
  const page = new URL(`/events/${e.id}`, req.url).toString();
  const desc = [e.timeText && `Time: ${e.timeText}`, e.price && `Entry: ${e.price}`, e.description, `Details: ${e.url}`, page].filter(Boolean).join("\n");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Karachi Events//EN",
    "BEGIN:VEVENT",
    `UID:${e.id}@karachi-events`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d(e.start)}`,
    `DTEND;VALUE=DATE:${d(addDays(e.end ?? e.start, 1))}`,
    `SUMMARY:${esc(e.title)}`,
    e.venue ? `LOCATION:${esc(/karachi/i.test(e.venue) ? e.venue : e.venue + ", Karachi")}` : "",
    `DESCRIPTION:${esc(desc)}`,
    `URL:${page}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
  return new Response(ics, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="karachi-event-${e.id}.ics"` },
  });
}
