// All calendar logic works in Karachi local days (UTC+5, no DST).
export const TZ_OFFSET_MIN = 5 * 60;
const DAY = 86_400_000;

/** "YYYY-MM-DD" for the Karachi calendar day containing `d`. */
export function karachiDay(d: Date = new Date()): string {
  return new Date(d.getTime() + TZ_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

/** Date object at UTC midnight for a "YYYY-MM-DD" string (how event days are stored). */
export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function isDay(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function addDays(day: string, n: number): string {
  return new Date(dayToDate(day).getTime() + n * DAY).toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  return Math.round((dayToDate(b).getTime() - dayToDate(a).getTime()) / DAY);
}

/** Monday of the week containing `day`. */
export function weekStart(day: string): string {
  const wd = dayToDate(day).getUTCDay(); // 0 Sun
  return addDays(day, -((wd + 6) % 7));
}

export function monthStart(day: string): string {
  return day.slice(0, 8) + "01";
}

export function monthEnd(day: string): string {
  const d = dayToDate(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return addDays(d.toISOString().slice(0, 10), -1);
}

export function addMonths(day: string, n: number): string {
  const d = dayToDate(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WDL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MOL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function parts(day: string) {
  const d = dayToDate(day);
  return {
    wd: WD[d.getUTCDay()],
    weekday: WDL[d.getUTCDay()],
    dn: d.getUTCDate(),
    mo: MO[d.getUTCMonth()],
    month: MOL[d.getUTCMonth()],
    year: d.getUTCFullYear(),
    weekend: d.getUTCDay() === 0 || d.getUTCDay() === 6,
  };
}

export function fmtDay(day: string, long = false): string {
  const p = parts(day);
  return long ? `${p.weekday}, ${p.dn} ${p.month} ${p.year}` : `${p.wd} ${p.dn} ${p.mo}`;
}

export function fmtRange(start: string, end?: string | null): string {
  if (!end || end === start) return fmtDay(start);
  const a = parts(start), b = parts(end);
  if (a.mo === b.mo && a.year === b.year) return `${a.dn}–${b.dn} ${a.mo}`;
  return `${a.dn} ${a.mo} – ${b.dn} ${b.mo}`;
}
