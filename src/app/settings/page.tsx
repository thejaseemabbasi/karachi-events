import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { FREQUENCY_LABEL, nextRunText } from "@/lib/schedule";
import { saveSettingsAction, setRoleAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  if (!session?.user) redirect("/login?next=/settings");
  if (session.user.role !== "admin") redirect("/sync?error=admin");
  const [s, people] = await Promise.all([
    getSettings(),
    prisma.user.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, role: true, allowScheduledSync: true, accounts: { select: { provider: true } } } }),
  ]);
  const area = (k: keyof typeof s) => (s[k] as string[]).join("\n");

  return (
    <main className="wrap">
      <h1 className="plain">Settings</h1>
      {sp.saved && <div className="notice ok">Settings saved.</div>}
      {sp.error === "self" && <div className="notice warn">You can't change your own role.</div>}

      <form action={saveSettingsAction} className="stack">
        <section className="panel">
          <h2>Scheduled sync</h2>
          <p className="muted" style={{ marginTop: 0 }}>Runs at 11:59 PM Karachi time. Next: {nextRunText(s.scheduleFrequency, s.lastScheduledRun, s.scheduleTime)}.</p>
          <div className="radios" role="radiogroup" aria-label="How often">
            {(Object.keys(FREQUENCY_LABEL) as (keyof typeof FREQUENCY_LABEL)[]).map((f) => (
              <label key={f}>
                <input type="radio" name="scheduleFrequency" value={f} defaultChecked={s.scheduleFrequency === f} />
                {FREQUENCY_LABEL[f]}{f === "alternate" ? " (recommended)" : ""}
              </label>
            ))}
          </div>
          <div className="grid2" style={{ marginTop: 16 }}>
            <label className="f">Look ahead (days)<small>Search queries cover every month in this window. Events found further out are still kept.</small>
              <input type="number" name="lookaheadDays" min={7} max={365} defaultValue={s.lookaheadDays} />
            </label>
            <label className="f">Keep recently started events (days)<small>Multi-day events that began this many days ago are still updated.</small>
              <input type="number" name="lookbackDays" min={0} max={30} defaultValue={s.lookbackDays} />
            </label>
          </div>
        </section>

        <section className="panel grid2">
          <label className="f">Web search queries<small>One per line. {"{month}"} and {"{year}"} are filled in for each month ahead. site: queries surface public LinkedIn, Facebook, Instagram and X posts.</small>
            <textarea name="searchQueries" defaultValue={area("searchQueries")} rows={14} />
          </label>
          <label className="f">Event platforms<small>Listing pages read on every sync.</small>
            <textarea name="listingUrls" defaultValue={area("listingUrls")} rows={14} />
          </label>
          <label className="f">Organisers' own pages<small>Universities, Islamic centres, professional bodies, venues. Events found here are marked Confirmed.</small>
            <textarea name="watchedUrls" defaultValue={area("watchedUrls")} rows={14} />
          </label>
          <div style={{ display: "grid", gap: 16 }}>
            <label className="f">X search<small>X API search syntax.</small>
              <input type="text" name="xQuery" defaultValue={s.xQuery} />
            </label>
            <label className="f">Facebook Pages<small>Page usernames or ids, one per line, e.g. artscouncilkhi. Reading Pages you don't manage needs Meta's Page Public Content Access.</small>
              <textarea name="facebookPages" defaultValue={area("facebookPages")} rows={4} />
            </label>
            <label className="f">Instagram hashtags<small>Without #. Meta allows 30 different hashtags per week.</small>
              <textarea name="instagramHashtags" defaultValue={area("instagramHashtags")} rows={4} />
            </label>
          </div>
        </section>
        <div><button className="btn primary" type="submit">Save settings</button></div>
      </form>

      <section className="panel" id="people" style={{ marginBottom: 48 }}>
        <h2>People</h2>
        <div className="scroll">
          <table className="runs">
            <thead><tr><th>Name</th><th>Accounts</th><th>Scheduled-sync consent</th><th>Role</th><th /></tr></thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td>{p.name ?? "—"}<div className="muted">{p.email}</div></td>
                  <td>{p.accounts.map((a) => (a.provider === "twitter" ? "X" : a.provider)).join(", ")}</td>
                  <td>{p.allowScheduledSync ? "Yes" : "No"}</td>
                  <td>{p.role}</td>
                  <td>
                    {p.id !== session.user.id && (
                      <form action={setRoleAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="role" value={p.role === "admin" ? "user" : "admin"} />
                        <button className="btn small" type="submit">{p.role === "admin" ? "Remove admin" : "Make admin"}</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
