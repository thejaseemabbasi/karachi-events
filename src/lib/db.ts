import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = prisma;

/** MySQL/MariaDB (Hostinger) or PostgreSQL, decided by DATABASE_URL. */
export const isMySql = () => /^(mysql|mariadb)/i.test(process.env.DATABASE_URL ?? "") || process.env.DB_PROVIDER === "mysql";
