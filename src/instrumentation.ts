// Next.js calls register() once when the server starts.
// With INTERNAL_SCHEDULER=true the app checks the clock itself every minute and runs the scheduled
// sync at the time set in Settings (11:59 PM Karachi), so no external cron is needed on a server
// that stays up (Hostinger VPS, Docker). On Vercel, use the cron in vercel.json instead.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.INTERNAL_SCHEDULER !== "true") return;
  const { startSchedulerLoop } = await import("./lib/schedulerLoop");
  startSchedulerLoop();
}
