/**
 * Runs before the server starts (npm start) and by `npm run setup`:
 *   1. picks the Prisma schema for MySQL or PostgreSQL from DATABASE_URL
 *   2. creates or updates the tables (prisma db push; never drops data)
 *   3. loads the researched events if the calendar is empty
 * Set SKIP_DB_SETUP=true to skip steps 2–3.
 */
import { execSync } from "node:child_process";

// pick up .env when present (Hostinger/Docker usually pass variables directly; those win)
try {
  process.loadEnvFile(".env");
} catch {
  /* no .env file */
}

async function main() {
  execSync("node scripts/prepare-db.mjs", { stdio: "inherit" });
  if (!process.env.DATABASE_URL) {
    console.warn("[bootstrap] DATABASE_URL is not set; skipping database setup.");
    return;
  }
  if (process.env.SKIP_DB_SETUP === "true") return;
  // also regenerates the Prisma client, in case the database type changed since the build
  execSync("npx prisma db push", { stdio: "inherit" });
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    const n = await prisma.event.count();
    if (n === 0) {
      console.log("[bootstrap] Empty calendar: loading seed events…");
      execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
    } else {
      console.log(`[bootstrap] Database ready (${n} events).`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("[bootstrap] Database setup failed:", e?.message ?? e);
  console.error("Check DATABASE_URL (special characters in the password must be URL-encoded).");
  process.exit(1);
});
