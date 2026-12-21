import { NextResponse } from "next/server";
import { getEventDetail } from "@/lib/events";

export const dynamic = "force-dynamic";

/** Public JSON for one event, including every source it was found on. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await getEventDetail(id);
  if (!e || e.hidden) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(e);
}
