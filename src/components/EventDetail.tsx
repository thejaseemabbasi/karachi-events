import { CATEGORIES, STATUS } from "@/lib/categories";
import { fmtDay, fmtRange, parts } from "@/lib/dates";
import type { EventDetailView } from "@/lib/events";
import { CopyLink } from "./CopyLink";

const PLATFORM: Record<string, string> = {
  web: "Web page",
  listing: "Event platform",
  watched: "Organiser's site",
  manual: "Link scanned by a user",
  x: "X post",
  facebook: "Facebook",
  instagram: "Instagram post",
  linkedin: "LinkedIn",
  seed: "Researched list",
};

const fmtWhen = (iso: string) => fmtDay(iso.slice(0, 10));
const isUrl = (s: string) => /^https?:\/\//i.test(s);

/** Everything we know about one event, plus every place it was found. Used by the event page and the pop-up panel. */
export function EventDetail({ e, headingLevel = 1 }: { e: EventDetailView; headingLevel?: 1 | 2 }) {
  const cat = CATEGORIES[e.category];
  const H = headingLevel === 1 ? "h1" : "h2";
  const mapUrl = e.venue ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.venue}, Karachi`)}` : null;
  const when = e.end && e.end !== e.start ? `${fmtRange(e.start, e.end)} ${parts(e.end).year}` : fmtDay(e.start, true);
  return (
    <article className="detail">
      <div className="meta" style={{ fontSize: 15 }}>
        <span><span className="dot" style={{ background: cat.color }} />{cat.label}</span>
        <span className={`st ${e.status}`}>{STATUS[e.status]}</span>
        {e.hidden && <span className="st expected">Hidden</span>}
      </div>
      <H className="detail-title">{e.title}</H>
      {e.imageUrl && <img className="poster" src={e.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      <dl className="facts">
        <dt>When</dt>
        <dd>{when}{e.timeText ? <><br />{e.timeText}</> : null}</dd>
        {e.venue && (<><dt>Where</dt><dd>{e.venue}{mapUrl && <> · <a className="go" href={mapUrl} target="_blank" rel="noopener noreferrer">Map ↗</a></>}</dd></>)}
        {e.organizer && (<><dt>Organiser</dt><dd>{e.organizer}</dd></>)}
        {e.price && (<><dt>Entry</dt><dd>{e.price}</dd></>)}
        {e.contact && (<><dt>Contact</dt><dd>{isUrl(e.contact) ? <a className="go" href={e.contact} target="_blank" rel="noopener noreferrer">{e.contact}</a> : e.contact}</dd></>)}
      </dl>
      {e.description && <p className="desc">{e.description}</p>}
      <div className="actions">
        {e.registrationUrl && <a className="btn coral" href={e.registrationUrl} target="_blank" rel="noopener noreferrer">Tickets / register ↗</a>}
        <a className="btn primary" href={e.url} target="_blank" rel="noopener noreferrer">Event page ↗</a>
        <a className="btn" href={`/events/${e.id}/ics`}>Add to calendar</a>
        <CopyLink path={`/events/${e.id}`} />
      </div>

      <h3 className="srch">Where we found it <span className="muted">({e.sources.length})</span></h3>
      <ol className="sources">
        {e.sources.map((s) => (
          <li key={s.url}>
            <div className="src-head">
              <span className="pf">{PLATFORM[s.platform] ?? s.platform}</span>
              <b>{s.host}</b>
              <span className="muted">found {fmtWhen(s.foundAt)}{s.lastSeenAt.slice(0, 10) !== s.foundAt.slice(0, 10) ? `, last seen ${fmtWhen(s.lastSeenAt)}` : ""}</span>
            </div>
            {s.title && <div className="src-title">{s.title}</div>}
            {(s.excerpt || s.snippet) && <blockquote>{s.excerpt || s.snippet}</blockquote>}
            <a className="go src-link" href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a>
          </li>
        ))}
      </ol>
      <p className="muted small">First found {fmtWhen(e.firstSeenAt)} · last confirmed by a sync {fmtWhen(e.lastSeenAt)}. Details come from the sources above; check with the organiser before you go.</p>
    </article>
  );
}
