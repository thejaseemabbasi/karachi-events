import type { Frequency } from "./settings";

const HOUR = 3_600_000;

/** Visitors who aren't signed in share one cooldown: a new manual sync can start this many minutes after the last one. */
export const PUBLIC_COOLDOWN_MIN = 10;

/** Minimum gap between scheduled runs for each frequency (slack absorbs cron jitter). */
export const MIN_GAP_HOURS: Record<Exclude<Frequency, "off">, number> = {
  daily: 20,
  alternate: 44, // "every other day"
  weekly: 164,
};

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  off: "Off",
  daily: "Every day",
  alternate: "Every other day",
  weekly: "Once a week",
};

/**
 * The cron fires once a day at 11:59 PM Karachi time. This decides whether that firing
 * should actually sync, based on the admin's chosen frequency and the last scheduled run.
 */
export function isDue(freq: Frequency, lastRunIso: string | null, now: Date = new Date()): boolean {
  if (freq === "off") return false;
  if (!lastRunIso) return true;
  const last = Date.parse(lastRunIso);
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= MIN_GAP_HOURS[freq] * HOUR;
}

/** Next Karachi-local run time as a readable string, for the settings page. */
export function nextRunText(freq: Frequency, lastRunIso: string | null, time = "23:59", now: Date = new Date()): string {
  if (freq === "off") return "Scheduled sync is off";
  const [hh, mm] = time.split(":").map(Number);
  const offset = 5 * HOUR;
  // candidate: today at hh:mm Karachi
  const local = new Date(now.getTime() + offset);
  local.setUTCHours(hh, mm, 0, 0);
  let candidate = new Date(local.getTime() - offset);
  if (candidate.getTime() <= now.getTime()) candidate = new Date(candidate.getTime() + 24 * HOUR);
  for (let i = 0; i < 9; i++) {
    if (isDue(freq, lastRunIso, candidate)) break;
    candidate = new Date(candidate.getTime() + 24 * HOUR);
  }
  const l = new Date(candidate.getTime() + offset);
  const d = l.toISOString().slice(0, 10);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const h12 = ((hh + 11) % 12) + 1;
  return `${days[l.getUTCDay()]} ${Number(d.slice(8))} ${months[l.getUTCMonth()]}, ${h12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"} (Karachi time)`;
}
