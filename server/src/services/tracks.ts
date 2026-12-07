import { Prisma, type Track } from "@prisma/client";

import { prisma } from "../lib/prisma.js";

export interface TrackSearchQuery {
  /** Case-insensitive substring matched against name or any artist. */
  search?: string;
  /** Exact genre element filter (dataset genres are lower-case). */
  genre?: string;
  page: number;
  limit: number;
}

export interface TrackSearchResult {
  tracks: Track[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, (char: string) => `\\${char}`);
}

/**
 * Searches tracks by name/artist substring and genre, paginated and
 * ordered by popularity. Prisma's typed `where` cannot express a
 * substring match inside the `artists` array, so the filtering is
 * done with parameterized raw SQL (user input is only ever sent as
 * bound parameters, never interpolated).
 */
export async function searchTracks(
  query: TrackSearchQuery,
): Promise<TrackSearchResult> {
  const conditions: Prisma.Sql[] = [];

  if (query.genre !== undefined && query.genre !== "") {
    conditions.push(Prisma.sql`${query.genre} = ANY("genres")`);
  }

  if (query.search !== undefined && query.search !== "") {
    const pattern: string = `%${escapeLikePattern(query.search)}%`;
    conditions.push(Prisma.sql`(
      "name" ILIKE ${pattern} ESCAPE '\'
      OR EXISTS (
        SELECT 1 FROM unnest("artists") AS artist
        WHERE artist ILIKE ${pattern} ESCAPE '\'
      )
    )`);
  }

  const whereClause: Prisma.Sql =
    conditions.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`
      : Prisma.empty;

  const offset: number = (query.page - 1) * query.limit;

  const trackRows: Track[] = await prisma.$queryRaw<Track[]>`
    SELECT * FROM "Track"
    ${whereClause}
    ORDER BY "popularity" DESC, "name" ASC, "id" ASC
    LIMIT ${query.limit} OFFSET ${offset}
  `;

  const countRows: Array<{ total: number }> = await prisma.$queryRaw<
    Array<{ total: number }>
  >`
    SELECT COUNT(*)::int AS total FROM "Track"
    ${whereClause}
  `;

  const total: number = countRows[0]?.total ?? 0;

  return {
    tracks: trackRows,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export interface GenreCount {
  genre: string;
  count: number;
}

/** Distinct catalogue genres with track counts, most common first. */
export async function listGenres(): Promise<GenreCount[]> {
  return prisma.$queryRaw<GenreCount[]>`
    SELECT genre, COUNT(*)::int AS count
    FROM "Track", unnest("genres") AS genre
    GROUP BY genre
    ORDER BY count DESC, genre ASC
  `;
}

export async function getTrackById(
  trackId: string,
): Promise<Track | null> {
  return prisma.track.findUnique({ where: { id: trackId } });
}
