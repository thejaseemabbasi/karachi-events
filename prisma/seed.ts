import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fingerprint } from "../src/lib/sync/dedupe";

const prisma = new PrismaClient();

interface SeedEvent {
  title: string; startDate: string; endDate: string | null; venue: string | null; timeText: string | null;
  category: string; status: string; url: string; description: string | null;
}

async function main() {
  const events = JSON.parse(readFileSync(join(__dirname, "seed-events.json"), "utf8")) as SeedEvent[];
  let n = 0;
  for (const e of events) {
    const fp = fingerprint(e.title, e.startDate);
    await prisma.event.upsert({
      where: { fingerprint: fp },
      update: {},
      create: {
        title: e.title,
        startDate: new Date(`${e.startDate}T00:00:00Z`),
        endDate: e.endDate ? new Date(`${e.endDate}T00:00:00Z`) : null,
        venue: e.venue, timeText: e.timeText, category: e.category, status: e.status, url: e.url, description: e.description,
        fingerprint: fp,
        sources: { create: { url: e.url, urlHash: createHash("sha256").update(e.url).digest("hex").slice(0, 40), platform: "seed", title: "Researched list, 26 Nov – 10 Dec 2026", excerpt: [e.venue, e.timeText, e.description].filter(Boolean).join(" · ") || null } },
      },
    });
    n++;
  }
  console.log(`Seeded ${n} events (Nov 26 – Dec 10, 2026 research).`);
}

main().finally(() => prisma.$disconnect());
