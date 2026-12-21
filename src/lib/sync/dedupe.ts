const STOP = new Set([
  "the", "a", "an", "of", "in", "at", "and", "for", "to", "by", "with", "on", "karachi", "pakistan", "live", "2025", "2026", "2027",
  "event", "presents", "official", "edition", "show", "night",
]);

export function titleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export function jaccard(a: string[], b: string[]): number {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Stable key: date + sorted significant title words. */
export function fingerprint(title: string, startDate: string): string {
  const toks = Array.from(new Set(titleTokens(title))).sort().slice(0, 8).join("-");
  return `${startDate}:${toks || title.toLowerCase().slice(0, 40)}`.slice(0, 180);
}

/** Same event? Dates must overlap within a day and titles must be close. */
export function sameEvent(
  a: { title: string; startDate: string; endDate?: string | null; venue?: string | null },
  b: { title: string; startDate: string; endDate?: string | null; venue?: string | null },
): boolean {
  const day = (s: string) => Date.parse(s + "T00:00:00Z") / 86_400_000;
  const aS = day(a.startDate), aE = day(a.endDate || a.startDate);
  const bS = day(b.startDate), bE = day(b.endDate || b.startDate);
  const overlap = aS <= bE + 1 && bS <= aE + 1;
  if (!overlap) return false;
  const ta = titleTokens(a.title), tb = titleTokens(b.title);
  const j = jaccard(ta, tb);
  if (j >= 0.6) return true;
  // one title contains the other (e.g. "Shafqat Amanat Ali" vs "Shafqat Amanat Ali – Like Never Before")
  const small = ta.length <= tb.length ? ta : tb, big = new Set(ta.length <= tb.length ? tb : ta);
  const contained = small.length >= 2 && small.every((t) => big.has(t));
  if (contained && aS === bS) return true;
  if (j >= 0.4 && a.venue && b.venue && jaccard(titleTokens(a.venue), titleTokens(b.venue)) >= 0.5) return true;
  return false;
}
