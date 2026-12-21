import { karachiDay } from "./dates";
import { getSettings } from "./settings";
import { runScheduledIfDue, SyncBusyError } from "./sync/run";

const g = globalThis as unknown as { __keScheduler?: NodeJS.Timeout; __keLastTick?: string };

/** Karachi local "HH:MM" */
export function karachiClock(now = new Date()): string {
  return new Date(now.getTime() + 5 * 3_600_000).toISOString().slice(11, 16);
}

export function startSchedulerLoop() {
  if (g.__keScheduler) return;
  console.log("[scheduler] Internal scheduler on; checking every minute.");
  g.__keScheduler = setInterval(async () => {
    try {
      const s = await getSettings();
      const now = new Date();
      if (karachiClock(now) !== s.scheduleTime) return;
      const today = karachiDay(now);
      if (g.__keLastTick === today) return;
      g.__keLastTick = today;
      const r = await runScheduledIfDue(now);
      console.log(`[scheduler] ${r.ran ? `Ran sync ${r.runId}: ${r.status}` : r.reason}`);
    } catch (e) {
      if (!(e instanceof SyncBusyError)) console.error("[scheduler]", (e as Error).message);
    }
  }, 60_000);
  g.__keScheduler.unref?.();
}
