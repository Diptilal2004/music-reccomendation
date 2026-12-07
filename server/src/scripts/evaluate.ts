import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import type { InteractionType } from "@prisma/client";

import { env } from "../lib/env.js";
import { prisma } from "../lib/prisma.js";
import type { TrackIndex } from "../recommender/index.js";
import { loadTrackIndex } from "../services/recommendations.js";
import {
  evaluateUsers,
  formatMetricsCsv,
  formatMetricsTable,
  type EvaluationUserInput,
  type MethodMetrics,
  type TimestampedInteraction,
} from "./evaluation.js";

interface SyntheticUserRow {
  id: string;
  favouriteGenres: string[];
  interactions: Array<{
    trackId: string;
    type: InteractionType;
    createdAt: Date;
  }>;
}

function parseNumberArgument(
  argv: readonly string[],
  name: string,
): number | undefined {
  for (const argument of argv) {
    if (argument.startsWith(`--${name}=`)) {
      const value: number = Number(argument.slice(name.length + 3));
      return Number.isInteger(value) ? value : undefined;
    }
  }
  return undefined;
}

function parseOutputArgument(argv: readonly string[]): string | undefined {
  for (const argument of argv) {
    if (argument.startsWith("--output=")) {
      return argument.slice("--output=".length);
    }
  }
  return undefined;
}

/**
 * Offline evaluation over the synthetic users: temporal 80/20
 * holdout per user (no leakage into profiles or CF), five methods
 * compared on Precision@10 / Recall@10 / NDCG@10 / catalogue
 * coverage / intra-list diversity. Prints a table, writes a CSV,
 * and stores an EvaluationRun row.
 */
async function main(): Promise<void> {
  if (env.DATABASE_URL === undefined) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env in the repo root " +
        "and make sure PostgreSQL is running (docker compose up -d db).",
    );
  }

  const argv: string[] = process.argv.slice(2);
  const randomSeed: number = parseNumberArgument(argv, "seed") ?? 42;
  const outputArgument: string | undefined = parseOutputArgument(argv);

  const index: TrackIndex = await loadTrackIndex();
  if (index.entries.length === 0) {
    throw new Error(
      "No tracks found. Import the dataset first (npm run import:dataset).",
    );
  }

  const userRows: SyntheticUserRow[] = await prisma.user.findMany({
    where: { isSynthetic: true },
    orderBy: { email: "asc" },
    select: {
      id: true,
      favouriteGenres: true,
      interactions: {
        orderBy: { createdAt: "asc" },
        select: { trackId: true, type: true, createdAt: true },
      },
    },
  });
  if (userRows.length === 0) {
    throw new Error(
      "No synthetic users found. Seed them first (npm run seed:synthetic).",
    );
  }

  const users: EvaluationUserInput[] = userRows.map(
    (row: SyntheticUserRow): EvaluationUserInput => ({
      userId: row.id,
      favouriteGenres: row.favouriteGenres,
      interactions: row.interactions.map(
        (
          interaction: SyntheticUserRow["interactions"][number],
        ): TimestampedInteraction => ({
          trackId: interaction.trackId,
          type: interaction.type,
          createdAt: interaction.createdAt,
        }),
      ),
    }),
  );

  const results: MethodMetrics[] = evaluateUsers(index, users, {
    randomSeed,
  });
  const usersEvaluated: number = results[0]?.usersEvaluated ?? 0;

  console.log(formatMetricsTable(results));

  const outputPath: string = resolve(
    process.cwd(),
    outputArgument ?? "evaluation-results.csv",
  );
  await writeFile(outputPath, formatMetricsCsv(results), "utf8");
  console.log(`CSV written to ${outputPath}`);

  const metricsByMethod: Record<
    string,
    {
      precisionAt10: number;
      recallAt10: number;
      ndcgAt10: number;
      catalogueCoverage: number;
      intraListDiversity: number;
    }
  > = {};
  for (const result of results) {
    metricsByMethod[result.method] = {
      precisionAt10: result.precisionAt10,
      recallAt10: result.recallAt10,
      ndcgAt10: result.ndcgAt10,
      catalogueCoverage: result.catalogueCoverage,
      intraListDiversity: result.intraListDiversity,
    };
  }

  const run = await prisma.evaluationRun.create({
    data: {
      results: {
        generatedAt: new Date().toISOString(),
        usersEvaluated,
        syntheticUsersTotal: users.length,
        catalogueSize: index.entries.length,
        randomSeed,
        holdoutFraction: 0.2,
        topK: 10,
        metrics: metricsByMethod,
      },
    },
    select: { id: true },
  });
  console.log(`EvaluationRun saved: ${run.id}`);
}

main()
  .catch((error: unknown) => {
    const message: string =
      error instanceof Error ? error.message : "Evaluation failed";
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
