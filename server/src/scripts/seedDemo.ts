import { env } from "../lib/env.js";
import { hashPassword } from "../lib/passwords.js";
import { prisma } from "../lib/prisma.js";
import {
  buildDemoSeedPlan,
  type DemoSeedPlan,
  type DemoTrackInput,
} from "./demoSeed.js";

/**
 * Seeds one ADMIN account and one demo user with history
 * (favourite genres, LIKE/PLAY/SKIP/DISLIKE interactions, and a
 * starter playlist). Idempotent: both accounts are upserted by
 * email and the demo user's interactions/playlists are rebuilt.
 * Demo credentials only — change or remove them outside local dev.
 */
async function main(): Promise<void> {
  if (env.DATABASE_URL === undefined) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env in the repo root " +
        "and make sure PostgreSQL is running (docker compose up -d db).",
    );
  }

  const tracks: DemoTrackInput[] = await prisma.track.findMany({
    orderBy: { id: "asc" },
    select: { id: true, genres: true, popularity: true },
  });
  if (tracks.length === 0) {
    throw new Error(
      "No tracks found. Import the dataset first (npm run import:dataset).",
    );
  }

  const plan: DemoSeedPlan = buildDemoSeedPlan(tracks);

  const [adminPasswordHash, userPasswordHash]: [string, string] =
    await Promise.all([
      hashPassword(plan.admin.password),
      hashPassword(plan.user.password),
    ]);

  const [admin, demoUser]: Array<{ id: string }> = await prisma.$transaction([
    prisma.user.upsert({
      where: { email: plan.admin.email },
      update: {
        name: plan.admin.name,
        passwordHash: adminPasswordHash,
        role: "ADMIN",
        favouriteGenres: plan.user.favouriteGenres,
        isSynthetic: false,
      },
      create: {
        email: plan.admin.email,
        name: plan.admin.name,
        passwordHash: adminPasswordHash,
        role: "ADMIN",
        favouriteGenres: plan.user.favouriteGenres,
        isSynthetic: false,
      },
      select: { id: true },
    }),
    prisma.user.upsert({
      where: { email: plan.user.email },
      update: {
        name: plan.user.name,
        passwordHash: userPasswordHash,
        role: "USER",
        favouriteGenres: plan.user.favouriteGenres,
        isSynthetic: false,
      },
      create: {
        email: plan.user.email,
        name: plan.user.name,
        passwordHash: userPasswordHash,
        role: "USER",
        favouriteGenres: plan.user.favouriteGenres,
        isSynthetic: false,
      },
      select: { id: true },
    }),
  ]);

  await prisma.playlist.deleteMany({ where: { userId: demoUser?.id } });
  await prisma.interaction.deleteMany({ where: { userId: demoUser?.id } });

  await prisma.interaction.createMany({
    data: plan.user.interactions.map((interaction) => ({
      userId: demoUser?.id as string,
      trackId: interaction.trackId,
      type: interaction.type,
      createdAt: interaction.createdAt,
    })),
  });

  await prisma.playlist.create({
    data: {
      userId: demoUser?.id as string,
      name: plan.user.playlist.name,
      tracks: {
        create: plan.user.playlist.trackIds.map(
          (trackId: string, index: number) => ({
            trackId,
            position: index + 1,
          }),
        ),
      },
    },
  });

  console.log(`Admin:    ${plan.admin.email} / ${plan.admin.password}`);
  console.log(`User:     ${plan.user.email} / ${plan.user.password}`);
  console.log(
    `Demo user history: ${plan.user.interactions.length} interactions, ` +
      `favourite genres [${plan.user.favouriteGenres.join(", ")}], ` +
      `playlist "${plan.user.playlist.name}" (${plan.user.playlist.trackIds.length} tracks)`,
  );
  void admin;
}

main()
  .catch((error: unknown) => {
    const message: string =
      error instanceof Error ? error.message : "Demo seeding failed";
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
