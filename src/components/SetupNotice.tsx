import type { Health } from "@/lib/health";

export function SetupNotice({ health }: { health: Health }) {
  return (
    <main className="wrap" style={{ paddingBlock: 32, maxWidth: 760 }}>
      <h1 style={{ fontSize: 28, margin: "0 0 8px" }}>The calendar can&apos;t load yet</h1>
      <p style={{ margin: "0 0 16px", opacity: 0.8 }}>
        The site is running, but its setup isn&apos;t finished. Fix the items below in Hostinger (your Web App →
        Environment variables, or Databases), then click <b>Redeploy</b>.
      </p>
      {health.problems.map((p) => (
        <div key={p} className="notice warn">{p}</div>
      ))}
      {health.database.message ? (
        <p style={{ fontSize: 14, opacity: 0.75 }}>
          Database message{health.database.code ? ` (${health.database.code})` : ""}: {health.database.message}
        </p>
      ) : null}
      <p style={{ fontSize: 14, opacity: 0.75 }}>
        Full check: <a href="/api/health">/api/health</a>
      </p>
    </main>
  );
}
