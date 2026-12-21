export const CATEGORIES = {
  education: { label: "Education", color: "#2f6fde" },
  religious: { label: "Religious", color: "#1f9d6b" },
  civic: { label: "Civic & politics", color: "#d6453d" },
  arts: { label: "Arts & culture", color: "#9b51c9" },
  music: { label: "Music & comedy", color: "#e0890f" },
  professional: { label: "Professional & tech", color: "#0b8a96" },
  expo: { label: "Expos & trade", color: "#6b7a8a" },
  family: { label: "Family & markets", color: "#d6489b" },
  sports: { label: "Sports", color: "#5a8f1f" },
  workshop: { label: "Workshops", color: "#b0761f" },
} as const;

export type CategoryKey = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as CategoryKey[];

export function normalizeCategory(c: string | null | undefined): CategoryKey {
  const v = (c ?? "").toLowerCase();
  if ((CATEGORY_KEYS as string[]).includes(v)) return v as CategoryKey;
  const has = (re: RegExp) => re.test(v);
  if (has(/\b(islam\w*|mosque|masjid|church|ijtema|ijtima|milad|mehfil-e-naat|naat|urs|seerat|quran|dars|namaz|majlis|imam|christmas|diwali|holi)\b/)) return "religious";
  if (has(/\b(rally|jalsa|protest|march|political|party|foundation day|human rights|civic|government|volunteer)\b/)) return "civic";
  if (has(/\b(concert|music\w*|live|comedy|stand-?up|qawwali|sufi|dj|band|singer|open mic)\b/)) return "music";
  if (has(/\b(theatre|theater|play|drama|art|arts|exhibition|gallery|literature|literary|book|poetry|mushaira|film|culture|cultural)\b/)) return "arts";
  if (has(/\b(expo|trade show|fair|exhibitors|tradeshow)\b/)) return "expo";
  if (has(/\b(sports?|cricket|marathon|football|futsal|badminton|tennis|padel|golf|tournament|run|cycling|hike|fight night)\b/)) return "sports";
  if (has(/\b(workshop|masterclass|class|bootcamp|training|course)\b/)) return "workshop";
  if (has(/\b(universit\w*|school|college|campus|lecture|seminar|convocation|students?|education|admission|job fair|career)\b/)) return "education";
  if (has(/\b(family|bazaar|market|carnival|festival|food|mela|picnic|kids|gala)\b/)) return "family";
  return "professional";
}

/** Listings that aren't events: sales, rishta/property ads, tours out of the city, delivery notices. */
export function looksLikeNonEvent(title: string, venue?: string | null): boolean {
  const t = title.toLowerCase();
  if (/\b(sale|discount|deliver(y|ies)|orders?|booking|bookings|for rent|for sale|plots?|property|real estate|pre[- ]launch|visa|umrah package|tour package|trip to|tour to|weekend breakaway|admissions? open|hiring|job openings?|wedding band|catering)\b/.test(t)) return true;
  if (/^(birthday|orders?|group|test|untitled)$/i.test(title.trim())) return true;
  if (title.trim().length < 5) return true;
  const v = (venue ?? "").toLowerCase();
  if (/\b(istanbul|dubai|bahawalpur|lahore|islamabad|hunza|skardu|naran|kumrat|swat|murree)\b/.test(t)) return true;
  if (v && !/karachi|clifton|dha|gulshan|saddar|korangi|lyari|nazimabad|johar|malir|bahria town|expo|pechs|tariq road|kda|orangi|landhi|defence|frere|sindh/.test(v) && /\b(lahore|islamabad|rawalpindi|peshawar|multan|faisalabad|bahawalpur|quetta)\b/.test(v)) return true;
  return false;
}

/** Tidy messy listing addresses: "Saddar, Sindh, Pakistan, Islamabad, Pakistan, Karachi" → "Saddar, Karachi". */
export function cleanVenue(venue?: string | null): string | null {
  if (!venue) return null;
  const parts = venue.split(",").map((p) => p.trim()).filter(Boolean);
  const hasKarachi = parts.some((p) => /karachi/i.test(p));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const k = p.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    if (hasKarachi && /^(islamabad|pakistan|sindh|sd|pk)$/i.test(p)) continue;
    out.push(p);
  }
  return out.slice(0, 4).join(", ").slice(0, 200) || null;
}

export const STATUS = {
  confirmed: "Confirmed",
  listed: "Listed",
  expected: "Expected",
} as const;
export type StatusKey = keyof typeof STATUS;
