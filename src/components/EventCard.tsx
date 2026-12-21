import Link from "next/link";
import { CATEGORIES, STATUS } from "@/lib/categories";
import { diffDays, fmtRange } from "@/lib/dates";
import type { EventView } from "@/lib/events";

export function StatusTag({ s }: { s: EventView["status"] }) {
  return <span className={`st ${s}`}>{STATUS[s]}</span>;
}

export function EventCard({ e, day }: { e: EventView; day?: string }) {
  const cat = CATEGORIES[e.category];
  const len = e.end ? diffDays(e.start, e.end) + 1 : 1;
  const dayOf = day && len > 1 ? `Day ${diffDays(e.start, day) + 1} of ${len}` : null;
  return (
    <li className="card">
      <div>
        <Link className="t" href={`/events/${e.id}`} data-event={e.id}>{e.title}</Link>
        <div className="meta">
          <span><span className="dot" style={{ background: cat.color }} />{cat.label}</span>
          {e.venue && <span>{e.venue}</span>}
          {e.timeText && <span>{e.timeText}</span>}
          {e.price && <span>{e.price}</span>}
          {len > 1 && <span>{dayOf ?? fmtRange(e.start, e.end)}</span>}
        </div>
      </div>
      <div className="side">
        <StatusTag s={e.status} />
        <span className="side-links">
          <Link className="go" href={`/events/${e.id}`} data-event={e.id}>Details{e.sourceCount > 1 ? ` · ${e.sourceCount} sources` : ""}</Link>
          <a className="go" href={e.url} target="_blank" rel="noopener noreferrer">Event page ↗</a>
        </span>
      </div>
    </li>
  );
}
