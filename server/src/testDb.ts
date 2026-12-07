import type { Track } from "@prisma/client";

import { prisma } from "./lib/prisma.js";

/**
 * DB-backed Supertest suites need a real PostgreSQL database.
 * They run only when DATABASE_URL points at a database whose name
 * ends in `_test` (e.g. .../music_reco_test, after applying the
 * migrations); otherwise they are skipped so the pure unit tests
 * still run anywhere. The `_test` requirement is a safety guard:
 * the suites truncate tables between tests, and a plain
 * `npm test` with a dev `.env` present must never wipe the
 * development database. See the header of routes/auth.test.ts.
 */
function isTestDatabaseUrl(value: string | undefined): boolean {
  if (value === undefined || value === "") {
    return false;
  }
  try {
    const url: URL = new URL(value);
    const databaseName: string = url.pathname.replace(/^\//, "");
    return /(^|_)test$/i.test(databaseName);
  } catch {
    return false;
  }
}

export const hasTestDatabase: boolean = isTestDatabaseUrl(
  process.env["DATABASE_URL"],
);

export async function resetDatabase(): Promise<void> {
  if (!hasTestDatabase) {
    throw new Error(
      "Refusing to reset a non-test database. Point DATABASE_URL at a " +
        "database whose name ends in _test before running DB-backed tests.",
    );
  }
  await prisma.$executeRaw`
    TRUNCATE TABLE
      "Interaction", "PlaylistTrack", "Playlist",
      "EvaluationRun", "User", "Track"
    RESTART IDENTITY CASCADE
  `;
}

export async function createTrack(
  overrides: Partial<Track> & Pick<Track, "id">,
): Promise<Track> {
  return prisma.track.create({
    data: {
      name: "Song One",
      artists: ["Artist A"],
      album: "Album One",
      genres: ["pop"],
      popularity: 50,
      explicit: false,
      durationMs: 200000,
      danceability: 0.5,
      energy: 0.6,
      loudness: -5.5,
      speechiness: 0.05,
      acousticness: 0.2,
      instrumentalness: 0,
      liveness: 0.1,
      valence: 0.7,
      tempo: 120,
      ...overrides,
    },
  });
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
