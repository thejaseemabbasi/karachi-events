import Link from "next/link";
import { auth, enabledProviders } from "@/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { FREQUENCY_LABEL, nextRunText, PUBLIC_COOLDOWN_MIN } from "@/lib/schedule";
import { AutoRefresh } from "@/components/AutoRefresh";
import { consentAction, disconnectAction, scanUrlAction, signInAction, syncNowAction } from "@/app/actions";
import type { SyncStats } from "@/lib/sync/types";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  busy: "A sync is already running. You can follow it below.",
  cooldown: "You ran a sync in the last 30 minutes. Please wait before starting another.",
  recent: "A sync just ran, so the calendar is already up to date. You can start another in a few minutes.",
  url: "That doesn't look like a web link. Paste a full address starting with https://",
  admin: "Only admins can change settings.",
  lastaccount: "You can't disconnect your only sign-in account.",
};

const WHAT_IT_ADDS: Record<string, string> = {
  facebook: "Upcoming events of the Facebook Pages listed in Settings, and Instagram hashtag search when your Facebook login includes a linked Instagram business account.",
  twitter: "Recent public posts on X that match the search in Settings (needs an X API plan that includes search).",
  instagram: "Signs you in. Instagram's login doesn't allow hashtag search; that comes through Facebook.",
  linkedin: "Signs you in. LinkedIn offers no API for searching posts, so LinkedIn events come from web search and links you scan.",
};

function fmtWhen(d: Date) {
  return new Date(d.getTime() + 5 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
}

export default async function SyncPage({ searchParams }: { searchParams: Promise<{ run?: string; error?: string; saved?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  const user = session?.user;
  const [settings, runs] = await Promise.all([
    getSettings(),
    prisma.syncRun.findMany({ orderBy: { startedAt: "desc" }, take: 15, include: { triggeredBy: { select: { name: true } } } }),
  ]);
  const running = runs.some((r) => r.status === "running");
  const accounts = user ? await prisma.account.findMany({ where: { userId: user.id }, select: { provider: true, expires_at: true } }) : [];
  const linked = new Set(accounts.map((a) => a.provider));
  const focus = runs.find((r) => r.id === sp.run) ?? runs[0];

  return (
    <main className="wrap">
      {running && <AutoRefresh />}
      <h1 className="plain">Sync</h1>
      <p className="muted" style={{ maxWidth: "70ch" }}>
        A sync searches the web, event platforms, organisers' own pages and connected social accounts, reads what it finds, and adds new
        Karachi events to the calendar. Scheduled sync: <b>{FREQUENCY_LABEL[settings.scheduleFrequency]}</b>, next{" "}
        {nextRunText(settings.scheduleFrequency, settings.lastScheduledRun, settings.scheduleTime)}.
      </p>
      {sp.error && <div className="notice warn">{ERRORS[sp.error] ?? "Something went wrong."}</div>}
      {sp.saved && <div className="notice ok">Saved.</div>}

      <div className="grid2" style={{ margin: "16px 0" }}>
        <section className="panel">
          <h2>Run a sync</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Updates the calendar right now from every public source. It takes a few minutes; you can watch it below.
            {!user && ` No account needed. After a sync, the next one can start ${PUBLIC_COOLDOWN_MIN} minutes later.`}
          </p>
          <>
              <form action={syncNowAction}>
                <button className="btn coral" type="submit" disabled={running}>{running ? "Sync running…" : "Sync now"}</button>
              </form>
              <form action={scanUrlAction} style={{ marginTop: 18, display: "grid", gap: 8 }}>
                <label className="f" htmlFor="url">
                  Scan one link
                  <small>Paste an event page, a university or mosque notice, or a public post. Login-walled pages (LinkedIn, Facebook, Instagram) can't be read directly; for those, search finds what's public.</small>
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input id="url" name="url" type="url" required placeholder="https://…" />
                  <button className="btn" type="submit" disabled={running}>Scan</button>
                </div>
              </form>
          </>
        </section>

        {user && (
          <section className="panel">
            <h2>Your connected accounts</h2>
            <ul className="list">
              {enabledProviders.map((p) => (
                <li key={p.id} className="card">
                  <div>
                    <b>{p.name}</b>{" "}
                    {linked.has(p.id) ? <span className="st confirmed">Connected</span> : <span className="st listed">Not connected</span>}
                    <div className="meta">{WHAT_IT_ADDS[p.id]}</div>
                  </div>
                  <div className="side">
                    {linked.has(p.id) ? (
                      <form action={disconnectAction}>
                        <input type="hidden" name="provider" value={p.id} />
                        <button className="btn small" type="submit">Disconnect</button>
                      </form>
                    ) : (
                      <form action={signInAction}>
                        <input type="hidden" name="provider" value={p.id} />
                        <input type="hidden" name="next" value="/sync" />
                        <button className="btn small" type="submit">Connect</button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <form action={consentAction} className="check" style={{ marginTop: 14 }}>
              <input id="allow" type="checkbox" name="allow" defaultChecked={user.allowScheduledSync} />
              <label htmlFor="allow">
                Let scheduled syncs use my connected accounts. Only public search and the Pages in Settings are read; nothing is posted.
                <button className="btn small" type="submit" style={{ marginLeft: 8 }}>Save</button>
              </label>
            </form>
          </section>
        )}
      </div>

      {focus && <RunDetail run={focus} />}

      <section style={{ margin: "24px 0 48px" }}>
        <h2>Recent syncs</h2>
        <div className="scroll">
          <table className="runs">
            <thead>
              <tr><th>Started (Karachi)</th><th>Type</th><th>By</th><th>Status</th><th className="n">New</th><th className="n">Updated</th><th className="n">Pages read</th></tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const s = JSON.parse(r.stats || "{}") as Partial<SyncStats>;
                return (
                  <tr key={r.id}>
                    <td><Link className="go" href={`/sync?run=${r.id}`}>{fmtWhen(r.startedAt)}</Link></td>
                    <td>{r.trigger}</td>
                    <td>{r.triggeredBy?.name ?? (r.trigger === "scheduled" ? "Schedule" : "—")}</td>
                    <td>{r.status}</td>
                    <td className="n">{s.created ?? 0}</td>
                    <td className="n">{s.updated ?? 0}</td>
                    <td className="n">{s.pagesFetched ?? 0}</td>
                  </tr>
                );
              })}
              {!runs.length && <tr><td colSpan={7} className="muted">No syncs yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function RunDetail({ run }: { run: { id: string; status: string; trigger: string; startedAt: Date; finishedAt: Date | null; stats: string; log: string } }) {
  const s = JSON.parse(run.stats || "{}") as Partial<SyncStats>;
  const figures: [string, number | undefined][] = [
    ["New events", s.created], ["Updated", s.updated], ["Pages read", s.pagesFetched], ["Skipped (robots/login)", s.pagesBlocked],
    ["Links found", s.candidates], ["AI reads", s.llmCalls], ["Errors", s.errors],
  ];
  return (
    <section className="panel" style={{ margin: "16px 0" }}>
      <h2>{run.status === "running" ? "Sync in progress" : `Last sync: ${run.status}`}</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        {run.trigger} · started {fmtWhen(run.startedAt)}{run.finishedAt ? ` · finished ${fmtWhen(run.finishedAt)}` : ""}
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(8.5em,1fr))", gap: 10, marginBottom: 12 }}>
        {figures.map(([k, v]) => (
          <div key={k}><div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.1 }}>{v ?? 0}</div><div className="muted" style={{ fontSize: 14 }}>{k}</div></div>
        ))}
      </div>
      <details open={run.status !== "done"}>
        <summary>Log</summary>
        <pre className="log">{run.log || "Starting…"}</pre>
      </details>
    </section>
  );
}
