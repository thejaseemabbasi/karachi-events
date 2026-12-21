import { runScheduledIfDue, SyncBusyError } from "@/lib/sync/run";

/**
 * Keeps the scheduled sync going without a cron job: page visits check (at most every 15 minutes
 * per server process) whether a scheduled sync is due under Settings, and start it if so.
 * A cron job calling /api/cron/sync still works and pins the run to 11:59 PM Karachi time.
 */
const CHECK_EVERY_MS = 15 * 60_000;
const g = globalThis as unknown as { __autoSyncCheckedAt?: number };

export async function maybeRunScheduledSync(): Promise<void> {
  const now = Date.now();
  if (g.__autoSyncCheckedAt && now - g.__autoSyncCheckedAt < CHECK_EVERY_MS) return;
  g.__autoSyncCheckedAt = now;
  try {
    const r = await runScheduledIfDue(new Date(now));
    if (r.ran) console.log(`[auto-sync] scheduled sync finished: ${r.runId}`);
  } catch (e) {
    if (!(e instanceof SyncBusyError)) console.error("[auto-sync]", e);
  }
}
