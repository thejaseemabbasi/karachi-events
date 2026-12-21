import { prisma, isMySql } from "@/lib/db";

/** What a site owner needs to see when setup is incomplete. Never returns secret values. */
export interface Health {
  ok: boolean;
  env: Record<string, boolean>;
  problems: string[];
  database: { provider: string; ok: boolean; events?: number; code?: string; message?: string };
}

const REQUIRED = ["DATABASE_URL", "AUTH_SECRET", "AUTH_URL", "CRON_SECRET"] as const;
const OPTIONAL = [
  "ANTHROPIC_API_KEY", "BRAVE_SEARCH_API_KEY", "ADMIN_EMAILS",
  "AUTH_FACEBOOK_ID", "AUTH_FACEBOOK_SECRET", "AUTH_INSTAGRAM_ID", "AUTH_INSTAGRAM_SECRET",
  "AUTH_TWITTER_ID", "AUTH_TWITTER_SECRET", "AUTH_LINKEDIN_ID", "AUTH_LINKEDIN_SECRET",
  "X_BEARER_TOKEN", "FACEBOOK_APP_TOKEN",
] as const;

function redact(msg: string): string {
  let m = msg.replace(/\b(mysql|mariadb|postgres(?:ql)?):\/\/[^\s`'"]+/gi, "$1://…");
  try {
    const u = new URL(process.env.DATABASE_URL ?? "");
    for (const [v, label] of [[u.username, "<db-user>"], [u.password, "<db-password>"]] as const) {
      if (!v) continue;
      const raw = decodeURIComponent(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // quoted forms always; bare forms only as whole words, so short names don't mangle the text
      m = m.replace(new RegExp(`([\`'"])${raw}\\1`, "g"), `$1${label}$1`).replace(new RegExp(`\\b${raw}\\b`, "g"), label);
    }
  } catch {
    /* not a URL */
  }
  return m.replace(/\s+/g, " ").trim().slice(0, 400);
}

const HINTS: Record<string, string> = {
  P1000: "The database username or password in DATABASE_URL is wrong (or the user isn't assigned to this database in hPanel).",
  P1001: "Can't reach the database server. On Hostinger use 127.0.0.1 and port 3306 as the host in DATABASE_URL.",
  P1003: "The database name in DATABASE_URL doesn't exist. Copy the exact name (with its u123…_ prefix) from hPanel → Databases.",
  P1010: "This database user doesn't have permission on that database. In hPanel → Databases, assign the user to the database.",
  P1012: "DATABASE_URL isn't a valid connection string. It must look like mysql://USER:PASSWORD@127.0.0.1:3306/DBNAME, with special characters in the password URL-encoded.",
  BUILD: "The app was built before DATABASE_URL was set. Check DATABASE_URL is in the Environment variables, then click Redeploy so the build sees it.",
  P2021: "The database is reachable but the tables don't exist yet. Redeploy the app: the build creates them.",
};

export async function checkHealth(): Promise<Health> {
  const env: Record<string, boolean> = {};
  for (const k of [...REQUIRED, ...OPTIONAL]) env[k] = Boolean(process.env[k]?.trim());
  const problems: string[] = [];
  for (const k of REQUIRED) if (!env[k]) problems.push(`${k} is not set in the app's Environment variables.`);
  if (env.AUTH_SECRET && (process.env.AUTH_SECRET ?? "").trim().length < 16)
    problems.push("AUTH_SECRET is too short; use 32 or more letters and numbers.");
  if (env.AUTH_URL && !/^https?:\/\/[^/]+/.test(process.env.AUTH_URL ?? ""))
    problems.push("AUTH_URL must be the full site address, e.g. https://karachievents.example.com");
  if (env.DATABASE_URL && !/^(mysql|mariadb|postgres(ql)?):\/\//i.test(process.env.DATABASE_URL ?? ""))
    problems.push("DATABASE_URL must start with mysql://");

  const database: Health["database"] = { provider: isMySql() ? "mysql" : "postgresql", ok: false };
  if (env.DATABASE_URL) {
    try {
      database.events = await prisma.event.count();
      database.ok = true;
    } catch (e) {
      const err = e as { code?: string; errorCode?: string; message?: string };
      const code = err.code ?? err.errorCode;
      const text = String(err.message ?? e);
      const builtWithoutUrl = /must start with the protocol/i.test(text) && isMySql() && /postgres/i.test(text);
      const inferred = builtWithoutUrl ? "BUILD" : code ?? (/does not exist in the current database|doesn't exist/i.test(text) ? "P2021"
        : /Authentication failed|Access denied/i.test(text) ? "P1000"
        : /Can't reach database|ECONNREFUSED/i.test(text) ? "P1001"
        : /must start with the protocol|Error validating datasource/i.test(text) ? "P1012" : undefined);
      database.code = inferred;
      database.message = redact(text.split("\n").filter(Boolean).slice(-3).join(" "));
      problems.push(inferred && HINTS[inferred] ? HINTS[inferred] : "The database isn't working; see the database message below.");
    }
  }
  return { ok: problems.length === 0, env, problems, database };
}
