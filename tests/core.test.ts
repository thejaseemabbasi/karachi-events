import { test } from "node:test";
import assert from "node:assert/strict";
import { isDue, nextRunText } from "../src/lib/schedule";
import { fingerprint, sameEvent } from "../src/lib/sync/dedupe";
import { parseRobots, robotsAllows, parseHtml, isFetchBlockedHost } from "../src/lib/sync/fetchPage";
import { expandQueries } from "../src/lib/sync/sources/webSearch";
import { weekStart, monthEnd, addMonths, karachiDay } from "../src/lib/dates";
import { normalizeCategory } from "../src/lib/categories";

const at = (iso: string) => new Date(iso);

test("alternate-day schedule runs every other night at 23:59 PKT", () => {
  // cron fires 18:59 UTC daily
  const nights = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"].map((d) => at(`${d}T18:59:30Z`));
  let last: string | null = null;
  const ran: string[] = [];
  for (const n of nights) if (isDue("alternate", last, n)) { ran.push(n.toISOString().slice(0, 10)); last = n.toISOString(); }
  assert.deepEqual(ran, ["2026-12-01", "2026-12-03", "2026-12-05"]);
});

test("daily, weekly and off frequencies", () => {
  assert.equal(isDue("daily", "2026-12-01T18:59:00Z", at("2026-12-02T18:59:10Z")), true);
  assert.equal(isDue("weekly", "2026-12-01T18:59:00Z", at("2026-12-07T18:59:10Z")), false);
  assert.equal(isDue("weekly", "2026-12-01T18:59:00Z", at("2026-12-08T18:59:10Z")), true);
  assert.equal(isDue("off", null), false);
  assert.match(nextRunText("alternate", "2026-12-01T18:59:00Z", "23:59", at("2026-12-02T10:00:00Z")), /Thu 3 Dec, 11:59 PM/);
});

test("same event from two sources is merged", () => {
  assert.ok(sameEvent({ title: "Shafqat Amanat Ali live", startDate: "2026-11-28" }, { title: "Shafqat Amanat Ali – Like Never Before", startDate: "2026-11-28" }));
  assert.ok(sameEvent({ title: "PACC Theatre Festival 2026", startDate: "2026-12-01", endDate: "2026-12-12" }, { title: "PACC Theatre Festival", startDate: "2026-12-05" }));
  assert.ok(!sameEvent({ title: "Uzair Jaswal live", startDate: "2026-11-28" }, { title: "Zain Zohaib live", startDate: "2026-11-28" }));
  assert.ok(!sameEvent({ title: "Karachi Farmers Market", startDate: "2026-11-29" }, { title: "Karachi Farmers Market", startDate: "2026-12-13" }));
  assert.equal(fingerprint("The Indus Valley Festival 2026", "2026-11-28"), fingerprint("Indus Valley Festival", "2026-11-28"));
});

test("robots.txt rules are respected", () => {
  const r = parseRobots("User-agent: *\nDisallow: /private\nAllow: /private/events\n\nUser-agent: BadBot\nDisallow: /", "KarachiEventsBot/1.0");
  assert.equal(robotsAllows(r, "/events"), true);
  assert.equal(robotsAllows(r, "/private/x"), false);
  assert.equal(robotsAllows(r, "/private/events/1"), true);
  assert.equal(isFetchBlockedHost("https://www.linkedin.com/posts/abc"), true);
  assert.equal(isFetchBlockedHost("https://iba.edu.pk/"), false);
});

test("JSON-LD events are read without AI", () => {
  const html = `<html><head><title>Listing</title><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"MusicEvent","name":"Zain Zohaib Live","startDate":"2026-12-04T19:00:00+05:00","location":{"@type":"Place","name":"Faizy Rameen Auditorium","address":{"addressLocality":"Karachi"}},"offers":{"price":"10000","priceCurrency":"PKR"},"url":"/e/1"}]}</script></head><body><main>Hello</main></body></html>`;
  const p = parseHtml("https://tickets.example.pk/karachi", html);
  assert.equal(p.jsonLdEvents.length, 1);
  const e = p.jsonLdEvents[0];
  assert.equal(e.startDate, "2026-12-04");
  assert.equal(e.timeText, "7:00 PM");
  assert.equal(e.category, "music");
  assert.equal(e.url, "https://tickets.example.pk/e/1");
  assert.match(e.venue ?? "", /Faizy Rameen.*Karachi/);
});

test("search queries expand across the look-ahead months", () => {
  const q = expandQueries(["Karachi events {month} {year}", "IBA events"], "2026-12-21", 45);
  assert.deepEqual(q, ["Karachi events December 2026", "Karachi events January 2027", "Karachi events February 2027", "IBA events"]);
});

test("date helpers", () => {
  assert.equal(weekStart("2026-12-21"), "2026-12-21"); // Monday
  assert.equal(weekStart("2026-12-27"), "2026-12-21");
  assert.equal(monthEnd("2027-02-10"), "2027-02-28");
  assert.equal(addMonths("2026-12-21", 1), "2027-01-01");
  assert.equal(karachiDay(at("2026-12-21T19:30:00Z")), "2026-12-22");
  assert.equal(normalizeCategory("Qawwali night"), "music");
  assert.equal(normalizeCategory("religious"), "religious");
});

test("listing clean-up: junk, venues, entities, categories", async () => {
  const { looksLikeNonEvent, cleanVenue } = await import("../src/lib/categories");
  const { decodeEntities } = await import("../src/lib/sync/fetchPage");
  for (const t of ["mega sale", "Karachi ka No.1 Wedding Band | Shadi Booking", "New Year in Istanbul", "Aman Aura Pre Launch Event I Karachi", "WEEKEND BREAKAWAY | INDUS TO CHOLISTAN"])
    assert.equal(looksLikeNonEvent(t), true, t);
  for (const t of ["Mehfil e Qawwali", "PakWheels Karachi Auto Show 2026", "Kolachi Family Festival", "3-Day Namaz Course"])
    assert.equal(looksLikeNonEvent(t, "Karachi"), false, t);
  assert.equal(cleanVenue("Saddar, Sindh, Pakistan, Islamabad, Pakistan, Karachi"), "Saddar, Karachi");
  assert.equal(decodeEntities("Rung Barsy &amp; Winter Festival"), "Rung Barsy & Winter Festival");
  assert.equal(normalizeCategory("PSM Training as per OSHA Standard"), "workshop");
  assert.equal(normalizeCategory("Mehfil e Qawwali"), "music");
  assert.equal(normalizeCategory("3-Day Namaz Course"), "religious");
});

test("JSON-LD times: UTC midnight means no time, offsets convert to Karachi", () => {
  const mk = (start: string) =>
    parseHtml("https://x.pk/karachi", `<script type="application/ld+json">{"@type":"Event","name":"Test Event Karachi","startDate":"${start}"}</script>`).jsonLdEvents[0];
  assert.equal(mk("2026-12-20T00:00:00Z").timeText, null);
  assert.equal(mk("2026-12-20T14:00:00Z").timeText, "7:00 PM");
  assert.equal(mk("2026-12-20T19:30:00+05:00").timeText, "7:30 PM");
  assert.equal(mk("2026-12-20").timeText, null);
});

test("weekly schedule runs once every seven nights", () => {
  const nights = Array.from({ length: 22 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i, 18, 59)));
  let last: string | null = null;
  const ran: string[] = [];
  for (const n of nights) if (isDue("weekly", last, n)) { ran.push(n.toISOString().slice(0, 10)); last = n.toISOString(); }
  assert.deepEqual(ran, ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22"]);
});
