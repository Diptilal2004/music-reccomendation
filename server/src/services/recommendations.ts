import type { InteractionType, Track } from "@prisma/client";

import { prisma } from "../lib/prisma.js";
import {
  buildItemCfNeighbors,
  buildTrackIndex,
  buildUserProfile,
  contentRecommend,
  hybridRecommend,
  itemCFRecommend,
  latestInteractionsByTrack,
  popularityRecommend,
  similarTracks,
  type CfNeighbor,
  type Mood,
  type ProfileInteraction,
  type Recommendation,
  type RecommenderTrack,
  type ScoredTrack,
  type TrackIndex,
  type UserProfile,
} from "../recommender/index.js";
import type { PublicUser } from "./auth.js";

export type { Mood } from "../recommender/index.js";

export type RecommendationMethod = "hybrid" | "content" | "cf" | "popular";

export const RECOMMENDATION_METHODS: RecommendationMethod[] = [
  "hybrid",
  "content",
  "cf",
  "popular",
];

export interface SimilarTrackResult {
  trackId: string;
  similar: Array<{ track: Track; score: number }>;
}

export interface UserRecommendation {
  track: Track;
  score: number;
  reason: string;
}

let cachedIndex: TrackIndex | null = null;

/**
 * Loads every track's feature vector into memory and caches the
 * index for the life of the process. Called once at server startup;
 * repeat calls return the cached index. `refreshTrackIndex` is for
 * tests (and a future re-import hook) to rebuild it explicitly.
 */
export async function loadTrackIndex(): Promise<TrackIndex> {
  if (cachedIndex !== null) {
    return cachedIndex;
  }

  const tracks: RecommenderTrack[] = await prisma.track.findMany({
    select: {
      id: true,
      name: true,
      artists: true,
      genres: true,
      popularity: true,
      danceability: true,
      energy: true,
      loudness: true,
      speechiness: true,
      acousticness: true,
      instrumentalness: true,
      liveness: true,
      valence: true,
      tempo: true,
    },
  });

  cachedIndex = buildTrackIndex(tracks);
  return cachedIndex;
}

export async function refreshTrackIndex(): Promise<TrackIndex> {
  cachedIndex = null;
  return loadTrackIndex();
}

export const CF_REBUILD_INTERVAL_MS = 5 * 60 * 1000;

let cachedCfNeighbors: Map<string, CfNeighbor[]> | null = null;
let cfNeighborsPromise: Promise<Map<string, CfNeighbor[]>> | null = null;
let cfRebuildTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Loads the item-item CF neighbour table (top 50 per track) from all
 * LIKE/PLAY interactions and caches it. Concurrent callers share a
 * single in-flight rebuild.
 */
export async function loadCfNeighbors(): Promise<Map<string, CfNeighbor[]>> {
  if (cachedCfNeighbors !== null) {
    return cachedCfNeighbors;
  }
  if (cfNeighborsPromise !== null) {
    return cfNeighborsPromise;
  }

  cfNeighborsPromise = (async (): Promise<Map<string, CfNeighbor[]>> => {
    // Latest interaction per (user, track) wins: a track the user
    // later disliked/skipped must not contribute as a positive
    // CF signal just because it was liked once.
    const rows: Array<{
      userId: string;
      trackId: string;
      type: InteractionType;
    }> = await prisma.interaction.findMany({
      orderBy: { createdAt: "asc" },
      select: { userId: true, trackId: true, type: true },
    });
    const latestByUserTrack: Map<
      string,
      { userId: string; trackId: string; type: InteractionType }
    > = new Map();
    for (const row of rows) {
      latestByUserTrack.set(`${row.userId}\u0000${row.trackId}`, row);
    }
    const positiveInteractions: Array<{ userId: string; trackId: string }> =
      [...latestByUserTrack.values()]
        .filter(
          (row: { type: InteractionType }) =>
            row.type === "LIKE" || row.type === "PLAY",
        )
        .map((row: { userId: string; trackId: string }) => ({
          userId: row.userId,
          trackId: row.trackId,
        }));
    cachedCfNeighbors = buildItemCfNeighbors(positiveInteractions);
    return cachedCfNeighbors;
  })().catch((error: unknown) => {
    cfNeighborsPromise = null;
    throw error;
  });

  return cfNeighborsPromise;
}

export async function refreshCfNeighbors(): Promise<
  Map<string, CfNeighbor[]>
> {
  cachedCfNeighbors = null;
  cfNeighborsPromise = null;
  return loadCfNeighbors();
}

/** Rebuilds the CF neighbour table every 5 minutes. Idempotent. */
export function startCfRebuildSchedule(): void {
  if (cfRebuildTimer !== null) {
    return;
  }
  cfRebuildTimer = setInterval(() => {
    void refreshCfNeighbors().catch((error: unknown) => {
      console.error("Failed to rebuild CF neighbours", error);
    });
  }, CF_REBUILD_INTERVAL_MS);
  cfRebuildTimer.unref?.();
}

export function stopCfRebuildSchedule(): void {
  if (cfRebuildTimer !== null) {
    clearInterval(cfRebuildTimer);
    cfRebuildTimer = null;
  }
}

async function hydrateTracks(
  scored: readonly ScoredTrack[],
): Promise<Track[]> {
  if (scored.length === 0) {
    return [];
  }
  return prisma.track.findMany({
    where: { id: { in: scored.map((entry: ScoredTrack) => entry.trackId) } },
  });
}

/**
 * Similar tracks for the catalogue endpoint: scored by the pure
 * recommender over the in-memory index, then hydrated with full
 * track rows (preserving recommender order). Returns null when the
 * source track is not in the index.
 */
export async function getSimilarTracks(
  trackId: string,
  limit: number,
): Promise<SimilarTrackResult | null> {
  const index: TrackIndex = await loadTrackIndex();
  const scored: ScoredTrack[] | null = similarTracks(index, trackId, limit);
  if (scored === null) {
    return null;
  }

  const tracks: Track[] = await hydrateTracks(scored);
  const tracksById: Map<string, Track> = new Map(
    tracks.map((track: Track) => [track.id, track] as const),
  );

  const similar: Array<{ track: Track; score: number }> = [];
  for (const entry of scored) {
    const track: Track | undefined = tracksById.get(entry.trackId);
    if (track !== undefined) {
      similar.push({ track, score: entry.score });
    }
  }

  return { trackId, similar };
}

/**
 * Personalized recommendations for the logged-in user, by method.
 * Reads the user's interactions fresh from the database on every
 * request (cheap, per-user rows), scores them with the pure
 * recommender over the cached track index / CF neighbours, and
 * hydrates the winning tracks.
 */
export async function getRecommendationsForUser(
  user: Pick<PublicUser, "id" | "favouriteGenres">,
  method: RecommendationMethod,
  options: { mood?: Mood; limit: number },
): Promise<UserRecommendation[]> {
  const index: TrackIndex = await loadTrackIndex();

  const interactionRows: Array<{
    trackId: string;
    type: InteractionType;
  }> = await prisma.interaction.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { trackId: true, type: true },
  });
  const interactions: ProfileInteraction[] = interactionRows.map(
    (row: { trackId: string; type: InteractionType }) => ({
      trackId: row.trackId,
      type: row.type,
    }),
  );

  const profile: UserProfile = buildUserProfile(
    { interactions, favouriteGenres: user.favouriteGenres },
    index,
  );
  const positiveTrackIds: string[] = [
    ...new Set(
      latestInteractionsByTrack(interactions)
        .filter(
          (interaction: ProfileInteraction) =>
            interaction.type === "LIKE" || interaction.type === "PLAY",
        )
        .map((interaction: ProfileInteraction) => interaction.trackId),
    ),
  ];

  const moodOption: { mood?: Mood } =
    options.mood !== undefined ? { mood: options.mood } : {};

  let scored: Recommendation[];
  switch (method) {
    case "content":
      scored = contentRecommend(index, profile, options.limit, {
        ...moodOption,
        positiveTrackIds,
      });
      break;
    case "cf": {
      const neighbors: Map<string, CfNeighbor[]> = await loadCfNeighbors();
      scored = itemCFRecommend(index, neighbors, positiveTrackIds, {
        k: options.limit,
        seenTrackIds: profile.seenTrackIds,
        ...moodOption,
      });
      break;
    }
    case "popular":
      scored = popularityRecommend(index, {
        k: options.limit,
        seenTrackIds: profile.seenTrackIds,
        ...moodOption,
      });
      break;
    case "hybrid": {
      const neighbors: Map<string, CfNeighbor[]> = await loadCfNeighbors();
      scored = hybridRecommend(index, profile, interactions, neighbors, {
        k: options.limit,
        ...moodOption,
      });
      break;
    }
  }

  const tracks: Track[] = await hydrateTracks(scored);
  const tracksById: Map<string, Track> = new Map(
    tracks.map((track: Track) => [track.id, track] as const),
  );

  const recommendations: UserRecommendation[] = [];
  for (const entry of scored) {
    const track: Track | undefined = tracksById.get(entry.trackId);
    if (track !== undefined) {
      recommendations.push({
        track,
        score: entry.score,
        reason: entry.reason,
      });
    }
  }

  return recommendations;
}
