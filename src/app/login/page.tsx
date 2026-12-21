import { redirect } from "next/navigation";
import { auth, enabledProviders } from "@/auth";
import { signInAction } from "@/app/actions";

const STYLE: Record<string, { bg: string; letter: string; note?: string }> = {
  facebook: { bg: "#1877f2", letter: "f" },
  twitter: { bg: "#111111", letter: "X" },
  instagram: { bg: "#d6249f", letter: "IG", note: "Instagram business or creator accounts only" },
  linkedin: { bg: "#0a66c2", letter: "in" },
};

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  if (session?.user) redirect(sp.next?.startsWith("/") ? sp.next : "/sync");
  return (
    <main className="wrap" style={{ maxWidth: 640 }}>
      <h1 className="plain">Sign in</h1>
      <p className="muted">Anyone can browse events without an account. Sign in to run a sync, scan a link, and connect your social accounts so syncs can search them.</p>
      {sp.error && <div className="notice warn">Sign-in didn't complete ({sp.error}). Try again, or use another account.</div>}
      {enabledProviders.length === 0 ? (
        <div className="notice warn">No sign-in providers are set up yet. Add the AUTH_*_ID and AUTH_*_SECRET values described in the README.</div>
      ) : (
        <div className="providers" style={{ margin: "20px 0 48px" }}>
          {enabledProviders.map((p) => {
            const s = STYLE[p.id] ?? { bg: "#555", letter: p.name[0] };
            return (
              <form key={p.id} action={signInAction}>
                <input type="hidden" name="provider" value={p.id} />
                <input type="hidden" name="next" value={sp.next ?? "/sync"} />
                <button className="pbtn" type="submit">
                  <span className="pi" style={{ background: s.bg }}>{s.letter}</span>Continue with {p.name}
                  {s.note && <small className="muted" style={{ fontWeight: 400, marginLeft: "auto", fontSize: 12 }}>{s.note}</small>}
                </button>
              </form>
            );
          })}
        </div>
      )}
    </main>
  );
}
