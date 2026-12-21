import Link from "next/link";
import { after } from "next/server";
import { maybeRunScheduledSync } from "@/lib/autoSync";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/categories";
import {
  addDays, addMonths, fmtDay, isDay, karachiDay, monthEnd, monthStart, parts, weekStart,
} from "@/lib/dates";
import { getEventsBetween, onDay, type EventView } from "@/lib/events";
import { EventCard } from "@/components/EventCard";
import { SetupNotice } from "@/components/SetupNotice";
import { checkHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

type View = "day" | "week" | "month" | "list";
const VIEWS: { id: View; label: string }[] = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "list", label: "List" },
];

interface Q { view: View; date: string; cats: string[]; status: string; q: string }

function href(q: Q, patch: Partial<Q> = {}) {
  const n = { ...q, ...patch };
  const p = new URLSearchParams();
  if (n.view !== "week") p.set("view", n.view);
  p.set("date", n.date);
  if (n.cats.length) p.set("cat", n.cats.join(","));
  if (n.status) p.set("status", n.status);
  if (n.q) p.set("q", n.q);
  return `/?${p.toString()}`;
}

function rangeFor(view: View, date: string): [string, string] {
  if (view === "day") return [date, date];
  if (view === "week") return [weekStart(date), addDays(weekStart(date), 6)];
  if (view === "month") return [weekStart(monthStart(date)), addDays(weekStart(monthEnd(date)), 6)];
  return [date, addDays(date, 29)];
}

function step(view: View, date: string, dir: 1 | -1): string {
  if (view === "day") return addDays(date, dir);
  if (view === "week") return addDays(date, 7 * dir);
  if (view === "month") return addMonths(date, dir);
  return addDays(date, 30 * dir);
}

function title(view: View, date: string, [from, to]: [string, string]) {
  const p = parts(date);
  if (view === "day") return fmtDay(date, true);
  if (view === "month") return `${p.month} ${p.year}`;
  const a = parts(from), b = parts(to);
  return a.mo === b.mo ? `${a.dn}–${b.dn} ${b.month} ${b.year}` : `${a.dn} ${a.mo} – ${b.dn} ${b.mo} ${b.year}`;
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const today = karachiDay();
  const q: Q = {
    view: (VIEWS.map((v) => v.id) as string[]).includes(sp.view ?? "") ? (sp.view as View) : "week",
    date: isDay(sp.date) ? sp.date! : today,
    cats: (sp.cat ?? "").split(",").filter((c) => (CATEGORY_KEYS as string[]).includes(c)),
    status: ["confirmed", "listed", "expected"].includes(sp.status ?? "") ? sp.status! : "",
    q: (sp.q ?? "").slice(0, 80),
  };
  const range = rangeFor(q.view, q.date);
  let events: EventView[];
  try {
    events = await getEventsBetween(range[0], range[1], { cats: q.cats, status: q.status, q: q.q });
  } catch (e) {
    console.error("[home] could not load events:", e);
    return <SetupNotice health={await checkHealth()} />;
  }
  // weekly (or whatever Settings says) auto-sync, started in the background after the page is sent
  after(maybeRunScheduledSync);
  const toggleCat = (c: string) => (q.cats.includes(c) ? q.cats.filter((x) => x !== c) : [...q.cats, c]);

  return (
    <main>
      <div className="head">
        <div className="wrap">
          <h1>What's on in Karachi</h1>
          <p>
            {events.length} event{events.length === 1 ? "" : "s"} in this {q.view === "list" ? "30-day list" : q.view}. Concerts, seminars,
            religious gatherings, rallies, expos and more, refreshed by sync.
          </p>
        </div>
      </div>

      <div className="toolbar">
        <div className="wrap">
          <nav className="seg" aria-label="View">
            {VIEWS.map((v) => (
              <Link key={v.id} href={href(q, { view: v.id })} aria-current={q.view === v.id}>{v.label}</Link>
            ))}
          </nav>
          <div className="stepper">
            <Link className="btn small" href={href(q, { date: step(q.view, q.date, -1) })} aria-label="Previous">←</Link>
            <Link className="btn small" href={href(q, { date: today })}>Today</Link>
            <Link className="btn small" href={href(q, { date: step(q.view, q.date, 1) })} aria-label="Next">→</Link>
          </div>
          <span className="range">{title(q.view, q.date, range)}</span>
          <form className="search" action="/" method="get">
            {q.view !== "week" && <input type="hidden" name="view" value={q.view} />}
            <input type="hidden" name="date" value={q.date} />
            {q.cats.length > 0 && <input type="hidden" name="cat" value={q.cats.join(",")} />}
            <label className="sr" htmlFor="q">Search</label>
            <input id="q" type="search" name="q" defaultValue={q.q} placeholder="Search events, venues, organisers" />
            <label className="sr" htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={q.status}>
              <option value="">All statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="listed">Listed</option>
              <option value="expected">Expected</option>
            </select>
            <button className="btn" type="submit">Apply</button>
          </form>
          <div className="chips" role="group" aria-label="Categories">
            <Link className="chip" href={href(q, { cats: [] })} aria-pressed={!q.cats.length}>All types</Link>
            {CATEGORY_KEYS.map((c) => (
              <Link key={c} className="chip" href={href(q, { cats: toggleCat(c) })} aria-pressed={q.cats.includes(c)}>
                <span className="dot" style={{ background: CATEGORIES[c].color }} />{CATEGORIES[c].label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="wrap">
        {q.view === "day" && <DayList days={[q.date]} events={events} today={today} showEmpty />}
        {q.view === "list" && <DayList days={Array.from({ length: 30 }, (_, i) => addDays(q.date, i))} events={events} today={today} />}
        {q.view === "week" && <Week q={q} from={range[0]} events={events} today={today} />}
        {q.view === "month" && <Month q={q} from={range[0]} to={range[1]} events={events} today={today} />}
      </div>
    </main>
  );
}

function DayList({ days, events, today, showEmpty }: { days: string[]; events: EventView[]; today: string; showEmpty?: boolean }) {
  const rows = days.map((d) => ({ d, list: onDay(events, d) })).filter((r) => showEmpty || r.list.length);
  if (!rows.length) return <p className="empty" style={{ padding: "24px 0 48px" }}>No events found for these filters. Try another date or clear the filters.</p>;
  return (
    <div className="days">
      {rows.map(({ d, list }) => {
        const p = parts(d);
        return (
          <section className="dayrow" key={d} id={`d-${d}`}>
            <div className="dh">
              <div className="wd">{p.weekday}</div>
              <div className="dn">{p.dn}</div>
              <div className="mo">{p.month} {p.year}</div>
              {d === today && <span className="today-tag">Today</span>}
            </div>
            <div>
              {list.length ? (
                <ul className="list">{list.map((e) => <EventCard key={e.id} e={e} day={d} />)}</ul>
              ) : (
                <p className="empty">Nothing listed for this day yet.</p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Week({ q, from, events, today }: { q: Q; from: string; events: EventView[]; today: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const MAX = 8;
  return (
    <div className="week">
      {days.map((d) => {
        const p = parts(d);
        const list = onDay(events, d);
        return (
          <div key={d} className={`wcol${d === today ? " today" : ""}${p.weekend ? " weekend" : ""}`}>
            <Link href={href(q, { view: "day", date: d })} style={{ textDecoration: "none" }}>
              <header><b>{p.dn}</b><span>{p.wd}</span><span className="muted" style={{ marginLeft: "auto", fontSize: 13, color: "inherit" }}>{list.length || ""}</span></header>
            </Link>
            {list.slice(0, MAX).map((e) => (
              <Link key={e.id} className="wev" href={`/events/${e.id}`} data-event={e.id}>
                <span className="dot" style={{ background: CATEGORIES[e.category].color }} />
                {e.title}
                <small>{[e.timeText, e.venue].filter(Boolean).join(" · ") || CATEGORIES[e.category].label}</small>
              </Link>
            ))}
            {list.length > MAX && <Link className="more" href={href(q, { view: "day", date: d })}>+{list.length - MAX} more</Link>}
            {!list.length && <span className="wev muted">No events</span>}
          </div>
        );
      })}
    </div>
  );
}

function Month({ q, from, to, events, today }: { q: Q; from: string; to: string; events: EventView[]; today: string }) {
  const cells: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) cells.push(d);
  const m = q.date.slice(0, 7);
  const counts = cells.map((d) => onDay(events, d).length);
  const max = Math.max(1, ...counts);
  return (
    <div className="month" role="grid" aria-label="Month">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => <div key={w} className="wdh">{w}</div>)}
      {cells.map((d, i) => {
        const list = onDay(events, d);
        const p = parts(d);
        return (
          <div key={d} className={`mcell${d.slice(0, 7) !== m ? " out" : ""}${d === today ? " today" : ""}`} role="gridcell">
            <Link className="num" href={href(q, { view: "day", date: d })} aria-label={`${fmtDay(d)}: ${list.length} events`}>{p.dn}</Link>
            <div className="pills">
              {list.slice(0, 3).map((e) => (
                <Link key={e.id} className="mpill" href={`/events/${e.id}`} title={e.title} data-event={e.id}>
                  <span className="dot" style={{ background: CATEGORIES[e.category].color }} />
                  <span>{e.title}</span>
                </Link>
              ))}
            </div>
            {list.length > 3 && <Link className="more" href={href(q, { view: "day", date: d })}>+{list.length - 3}<span className="lbl">more</span></Link>}
            {counts[i] > 0 && <span className="heat" style={{ width: `${(counts[i] / max) * 100}%` }} aria-hidden />}
          </div>
        );
      })}
    </div>
  );
}
