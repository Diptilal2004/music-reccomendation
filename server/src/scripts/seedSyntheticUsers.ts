import { env } from "../lib/env.js";
import { prisma } from "../lib/prisma.js";
import {
  generateSyntheticUsers,
  SYNTHETIC_USER_COUNT,
  type SyntheticInteractionData,
  type SyntheticTrackInput,
  type SyntheticUserData,
} from "./syntheticUsers.js";

const USER_CHUNK_SIZE = 100;
const INTERACTION_CHUNK_SIZE = 1000;

function parseSeedArgument(argv: readonly string[]): number | undefined {
  for (const argument of argv) {
    if (argument.startsWith("--seed=")) {
      const value: number = Number(argument.slice("--seed=".length));
      return Number.isInteger(value) ? value : undefined;
    }
  }
  return undefined;
}

/**
 * Creates (or refreshes) the 300 synthetic users and their
 * interactions. Idempotent: users are upserted by their synthetic
 * email and their interactions are replaced wholesale, so rerunning
 * with the same seed reproduces exactly the same dataset.
 */
async function main(): Promise<void> {
  if (env.DATABASE_URL === undefined) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env in the repo root " +
        "and make sure PostgreSQL is running (docker compose up -d db).",
    );
  }

  const seed: number | undefined = parseSeedArgument(process.argv.slice(2));

  const tracks: SyntheticTrackInput[] = await prisma.track.findMany({
    orderBy: { id: "asc" },
    select: { id: true, genres: true, popularity: true },
  });
  if (tracks.length === 0) {
    throw new Error(
      "No tracks found. Import the dataset first (npm run import:dataset).",
    );
  }

  const users: SyntheticUserData[] = generateSyntheticUsers(tracks, {
    ...(seed !== undefined ? { seed } : {}),
  });

  const userIds: string[] = [];
  for (let start = 0; start < users.length; start += USER_CHUNK_SIZE) {
    const chunk: SyntheticUserData[] = users.slice(
      start,
      start + USER_CHUNK_SIZE,
    );
    const upserted: Array<{ id: string }> = await prisma.$transaction(
      chunk.map((user: SyntheticUserData) =>
        prisma.user.upsert({
          where: { email: user.email },
          update: {
            name: user.name,
            favouriteGenres: user.favouriteGenres,
            isSynthetic: true,
            role: "USER",
          },
          create: {
            email: user.email,
            name: user.name,
            // Synthetic accounts cannot log in.
            passwordHash: "synthetic-no-login",
            favouriteGenres: user.favouriteGenres,
            isSynthetic: true,
          },
          select: { id: true },
        }),
      ),
    );
    userIds.push(...upserted.map((user: { id: string }) => user.id));
  }

  await prisma.interaction.deleteMany({
    where: { userId: { in: userIds } },
  });

  const interactionRows: Array<{
    userId: string;
    trackId: string;
    type: SyntheticInteractionData["type"];
    createdAt: Date;
  }> = [];
  users.forEach((user: SyntheticUserData, userIndex: number) => {
    const userId: string = userIds[userIndex] as string;
    for (const interaction of user.interactions) {
      interactionRows.push({ userId, ...interaction });
    }
  });

  for (
    let start = 0;
    start < interactionRows.length;
    start += INTERACTION_CHUNK_SIZE
  ) {
    const chunk: typeof interactionRows = interactionRows.slice(
      start,
      start + INTERACTION_CHUNK_SIZE,
    );
    await prisma.interaction.createMany({ data: chunk });
  }

  const genreUniverse: Set<string> = new Set(
    users.flatMap((user: SyntheticUserData) => user.favouriteGenres),
  );
  console.log(`Seed: ${seed ?? 42}`);
  console.log(`Synthetic users: ${users.length} (expected ${SYNTHETIC_USER_COUNT})`);
  console.log(`Interactions created: ${interactionRows.length}`);
  console.log(`Favourite genres used: ${genreUniverse.size}`);
  console.log(`Catalogue tracks available: ${tracks.length}`);
}

main()
  .catch((error: unknown) => {
    const message: string =
      error instanceof Error ? error.message : "Synthetic user seeding failed";
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
