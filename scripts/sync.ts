/**
 * Run a sync from the command line or any scheduler (GitHub Actions, a VPS crontab, Render cron job).
 *   npm run sync                 run now
 *   npm run sync:scheduled       run only if Settings says a scheduled run is due (use with a daily 23:59 PKT trigger)
 *   npm run sync -- --url=https://example.com/event   read one link
 */
import { prisma } from "../src/lib/db";

// pick up .env when present (Hostinger/Docker usually pass variables directly; those win)
try {
  process.loadEnvFile(".env");
} catch {
  /* no .env file */
}
import { createRun, executeRun, runScheduledIfDue } from "../src/lib/sync/run";

async function main() {
  const args = process.argv.slice(2);
  const url = args.find((a) => a.startsWith("--url="))?.slice(6);
  if (args.includes("--scheduled")) {
    const r = await runScheduledIfDue();
    console.log(JSON.stringify(r, null, 2));
    return;
  }
  const run = await createRun(url ? "url" : "cli");
  const r = await executeRun({ runId: run.id, trigger: url ? "url" : "cli", url, maxSeconds: Number(process.env.SYNC_MAX_SECONDS || 3000) });
  const saved = await prisma.syncRun.findUnique({ where: { id: run.id } });
  console.log(saved?.log);
  console.log(JSON.stringify(r.stats, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
