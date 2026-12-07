import { app } from "./app.js";
import { env } from "./lib/env.js";
import type { CfNeighbor, TrackIndex } from "./recommender/index.js";
import {
  loadCfNeighbors,
  loadTrackIndex,
  startCfRebuildSchedule,
} from "./services/recommendations.js";

async function startServer(): Promise<void> {
  try {
    // Load all track feature vectors into memory once, before
    // accepting requests, so recommendations never hit the DB.
    const index: TrackIndex = await loadTrackIndex();
    console.log(
      `Loaded ${index.entries.length} track feature vectors into memory`,
    );

    // Item-item CF neighbours (top 50 per track), rebuilt every
    // 5 minutes in the background from then on.
    const neighbors: Map<string, CfNeighbor[]> = await loadCfNeighbors();
    console.log(
      `Loaded CF neighbours for ${neighbors.size} tracks`,
    );
    startCfRebuildSchedule();
  } catch (error: unknown) {
    console.error("Failed to load track feature vectors", error);
    process.exit(1);
  }

  app.listen(env.PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${env.PORT}`);
  });
}

void startServer();
