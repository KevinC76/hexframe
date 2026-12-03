import { PrismaClient } from "@prisma/client";

let client: PrismaClient | null = null;

/** Prisma client, or null when DATABASE_URL is not configured (in-memory mode). */
export function getDb(): PrismaClient | null {
  if (!process.env.DATABASE_URL) return null;
  client ??= new PrismaClient();
  return client;
}

export type { PrismaClient };
