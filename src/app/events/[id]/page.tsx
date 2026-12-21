import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { getEventDetail } from "@/lib/events";
import { fmtDay } from "@/lib/dates";
import { EventDetail } from "@/components/EventDetail";
import { setEventHiddenAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const e = await getEventDetail((await params).id);
  return e ? { title: `${e.title} · ${fmtDay(e.start)} · Karachi Events`, description: e.description ?? undefined } : {};
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await getEventDetail(id);
  if (!e) notFound();
  const session = await auth();
  const isAdmin = session?.user?.role === "admin";
  if (e.hidden && !isAdmin) notFound();
  return (
    <main className="wrap" style={{ maxWidth: 880, paddingTop: 20, paddingBottom: 40 }}>
      <p style={{ margin: "0 0 12px" }}><Link className="go" href={`/?view=day&date=${e.start}`}>← All events on {fmtDay(e.start)}</Link></p>
      <EventDetail e={e} />
      {isAdmin && (
        <form action={setEventHiddenAction} style={{ marginTop: 16 }}>
          <input type="hidden" name="id" value={e.id} />
          <input type="hidden" name="hidden" value={e.hidden ? "0" : "1"} />
          <button className="btn" type="submit">{e.hidden ? "Show this event again" : "Hide this event (wrong or duplicate)"}</button>
        </form>
      )}
    </main>
  );
}
