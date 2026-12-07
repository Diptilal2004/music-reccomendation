import { PrismaClient } from "@prisma/client";

/**
 * Single Prisma client instance for the whole server.
 * Imported by services only — never by routes or the recommender.
 */
export const prisma: PrismaClient = new PrismaClient();
