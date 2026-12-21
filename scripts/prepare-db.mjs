// Writes prisma/schema.prisma for the database in DATABASE_URL (MySQL/MariaDB or PostgreSQL).
// Runs automatically on install, build and start. Override with DB_PROVIDER=mysql|postgresql.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// load .env if present (Hostinger also injects variables directly)
const envFile = join(root, ".env");
if (existsSync(envFile) && !process.env.DATABASE_URL) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"]*)"?\s*$/);
    if (m) process.env.DATABASE_URL = m[1];
  }
}
const url = process.env.DATABASE_URL ?? "";
const provider = process.env.DB_PROVIDER || (/^mysql|^mariadb/i.test(url) ? "mysql" : "postgresql");
const template = readFileSync(join(root, "prisma/schema.template.prisma"), "utf8");
const out = template.replace("__PROVIDER__", provider);
const target = join(root, "prisma/schema.prisma");
if (!existsSync(target) || readFileSync(target, "utf8") !== out) writeFileSync(target, out);
console.log(`[prepare-db] Prisma schema set for ${provider}`);
