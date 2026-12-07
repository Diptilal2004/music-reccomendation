import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { env } from "../lib/env.js";
import { prisma } from "../lib/prisma.js";
import {
  buildTrackImports,
  parseCsv,
  type BuildResult,
  type TrackImport,
} from "./dataset.js";

const UPSERT_CHUNK_SIZE = 500;

/**
 * Finds the dataset CSV: an explicit CLI argument wins, otherwise
 * `data/dataset.csv` relative to the current directory or the repo
 * root (the server workspace's parent directory).
 */
function resolveDatasetPath(argument: string | undefined): string | null {
  if (argument !== undefined && argument.trim() !== "") {
    const requested: string = resolve(process.cwd(), argument);
    return existsSync(requested) ? requested : null;
  }

  const candidates: string[] = [
    resolve(process.cwd(), "data/dataset.csv"),
    resolve(process.cwd(), "../data/dataset.csv"),
    resolve(process.cwd(), "../../data/dataset.csv"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Idempotently upserts tracks by Spotify track_id: re-running with
 * the same file updates the existing rows in place and creates no
 * duplicates. Chunked transactions keep memory bounded on large
 * datasets.
 */
async function upsertTracks(tracks: readonly TrackImport[]): Promise<void> {
  for (let start = 0; start < tracks.length; start += UPSERT_CHUNK_SIZE) {
    const chunk: TrackImport[] = tracks.slice(start, start + UPSERT_CHUNK_SIZE);
    await prisma.$transaction(
      chunk.map((track: TrackImport) =>
        prisma.track.upsert({
          where: { id: track.id },
          create: track,
          update: track,
        }),
      ),
    );
  }
}

async function main(): Promise<void> {
  const datasetPath: string | null = resolveDatasetPath(process.argv[2]);
  if (datasetPath === null) {
    throw new Error(
      [
        "Dataset CSV not found. Place the file at data/dataset.csv in the",
        "repo root, or pass a path: npm run import:dataset -w @music-reco/server -- <path>",
      ].join("\n"),
    );
  }

  if (env.DATABASE_URL === undefined) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env in the repo root " +
        "and make sure PostgreSQL is running (docker compose up -d db).",
    );
  }

  const csvText: string = await readFile(datasetPath, "utf8");
  const result: BuildResult = buildTrackImports(parseCsv(csvText));

  const tracksBefore: number = await prisma.track.count();
  await upsertTracks(result.tracks);
  const tracksAfter: number = await prisma.track.count();

  const { summary } = result;
  console.log(`Dataset: ${datasetPath}`);
  console.log(`Rows read: ${summary.totalRows}`);
  console.log(
    `Invalid rows skipped: ${summary.invalidRows}` +
      (Object.keys(summary.invalidReasons).length > 0
        ? ` (${Object.entries(summary.invalidReasons)
            .map(([field, count]: [string, number]) => `${field} x${count}`)
            .join(", ")})`
        : ""),
  );
  console.log(`Rows merged by track_id: ${summary.mergedRows}`);
  console.log(
    `Duplicates removed (same name + first artist, kept most popular): ${summary.duplicateTracksRemoved}`,
  );
  console.log(`Tracks upserted: ${result.tracks.length}`);
  console.log(`Tracks in database: ${tracksBefore} -> ${tracksAfter}`);
}

main()
  .catch((error: unknown) => {
    const message: string =
      error instanceof Error ? error.message : "Dataset import failed";
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
