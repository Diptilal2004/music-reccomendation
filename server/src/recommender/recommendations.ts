import type {
  CfNeighbor,
} from "./collaborative.js";
import type { TrackIndex, TrackVectorEntry } from "./features.js";
import { matchesMood, type Mood } from "./mood.js";
import {
  latestInteractionsByTrack,
  type ProfileInteraction,
  type UserProfile,
} from "./profile.js";
import {
  bestSeedEntry,
  cfReasonForSeed,
  contentReasonForSeed,
  matchingGenre,
  minMaxNormalizeScores,
  mmrRerank,
  scoreForProfile,
  type Recommendation,
} from "./recommend.js";

export type { Recommendation } from "./recommend.js";
export { minMaxNormalizeScores, mmrRerank } from "./recommend.js";

export interface RecommendOptions {
  k: number;
  mood?: Mood;
  seenTrackIds?: readonly string[];
}

export interface HybridWeights {
  cfWeight: number;
  popWeight: number;
  contentWeight: number;
}

export const POPULARITY_WEIGHT = 0.1;

/**
 * Blend weights for hybridRecommend. With n = the user's LIKE+PLAY
 * count, collaborative filtering earns trust gradually:
 *   cfWeight      = 0.6 * n / (n + 10)
 *   popWeight     = 0.1
 *   contentWeight = 0.9 - cfWeight
 * (weights always sum to 1). New users (n=0) get cfWeight 0.
 */
export function computeHybridWeights(positiveCount: number): HybridWeights {
  if (!Number.isInteger(positiveCount) || positiveCount < 0) {
    throw new RangeError(
      `positiveCount must be a non-negative integer, got ${positiveCount}`,
    );
  }
  const cfWeight: number = (0.6 * positiveCount) / (positiveCount + 10);
  return {
    cfWeight,
    popWeight: POPULARITY_WEIGHT,
    contentWeight: 0.9 - cfWeight,
  };
}

function eligibleEntries(
  index: TrackIndex,
  seenTrackIds: readonly string[],
  mood?: Mood,
): TrackVectorEntry[] {
  const seen: Set<string> = new Set(seenTrackIds);
  return index.entries.filter(
    (entry: TrackVectorEntry) =>
      !seen.has(entry.trackId) &&
      (mood === undefined || matchesMood(entry, mood)),
  );
}

function distinctInOrder(trackIds: readonly string[]): string[] {
  return [...new Set(trackIds)];
}

/** Most popular unseen tracks (score = popularity / 100), MMR-reranked. */
export function popularityRecommend(
  index: TrackIndex,
  options: RecommendOptions,
): Recommendation[] {
  const candidates: Recommendation[] = eligibleEntries(
    index,
    options.seenTrackIds ?? [],
    options.mood,
  ).map((entry: TrackVectorEntry) => ({
    trackId: entry.trackId,
    score: entry.popularity / 100,
    reason: "Popular right now",
  }));

  return mmrRerank(candidates, index, { k: options.k });
}

interface CfScoreInfo {
  score: number;
  /** Seed track contributing the strongest neighbour similarity. */
  bestSeedTrackId: string;
  bestSimilarity: number;
}

function computeCfScores(
  candidates: readonly TrackVectorEntry[],
  neighborsByTrack: ReadonlyMap<string, readonly CfNeighbor[]>,
  positiveTrackIds: readonly string[],
): Map<string, CfScoreInfo> {
  const candidateIds: Set<string> = new Set(
    candidates.map((entry: TrackVectorEntry) => entry.trackId),
  );

  const scores: Map<string, CfScoreInfo> = new Map();
  for (const seedTrackId of positiveTrackIds) {
    const neighbors: readonly CfNeighbor[] =
      neighborsByTrack.get(seedTrackId) ?? [];
    for (const neighbor of neighbors) {
      if (!candidateIds.has(neighbor.trackId)) {
        continue;
      }
      const existing: CfScoreInfo | undefined = scores.get(neighbor.trackId);
      if (existing) {
        existing.score += neighbor.similarity;
        if (neighbor.similarity > existing.bestSimilarity) {
          existing.bestSimilarity = neighbor.similarity;
          existing.bestSeedTrackId = seedTrackId;
        }
      } else {
        scores.set(neighbor.trackId, {
          score: neighbor.similarity,
          bestSeedTrackId: seedTrackId,
          bestSimilarity: neighbor.similarity,
        });
      }
    }
  }
  return scores;
}

function seedName(index: TrackIndex, trackId: string): string {
  return index.byId.get(trackId)?.name ?? trackId;
}

/**
 * Item-based CF: score each candidate by the summed neighbour
 * similarity to the user's positively interacted tracks.
 * Only candidates reachable from the seed tracks score above 0
 * and are returned.
 */
export function itemCFRecommend(
  index: TrackIndex,
  neighborsByTrack: ReadonlyMap<string, readonly CfNeighbor[]>,
  positiveTrackIds: readonly string[],
  options: RecommendOptions,
): Recommendation[] {
  const seen: string[] = distinctInOrder([
    ...positiveTrackIds,
    ...(options.seenTrackIds ?? []),
  ]);
  const candidates: TrackVectorEntry[] = eligibleEntries(
    index,
    seen,
    options.mood,
  );
  const cfScores: Map<string, CfScoreInfo> = computeCfScores(
    candidates,
    neighborsByTrack,
    positiveTrackIds,
  );

  const recommendations: Recommendation[] = candidates
    .filter((entry: TrackVectorEntry) => cfScores.has(entry.trackId))
    .map((entry: TrackVectorEntry) => {
      const info: CfScoreInfo = cfScores.get(entry.trackId) as CfScoreInfo;
      return {
        trackId: entry.trackId,
        score: info.score,
        reason: cfReasonForSeed(seedName(index, info.bestSeedTrackId)),
      };
    });

  return mmrRerank(recommendations, index, { k: options.k });
}

/**
 * Hybrid blend of content, CF, and popularity. Each component
 * score list is min-max scaled to [0, 1] over the eligible
 * candidates, then combined with computeHybridWeights(n) where
 * n is the user's LIKE+PLAY interaction count. Results are
 * MMR-reranked (lambda 0.7, max 2 per artist) with a reason
 * naming the dominant contributing signal.
 */
export function hybridRecommend(
  index: TrackIndex,
  profile: UserProfile,
  interactions: readonly ProfileInteraction[],
  neighborsByTrack: ReadonlyMap<string, readonly CfNeighbor[]>,
  options: RecommendOptions,
): Recommendation[] {
  // Latest interaction per track wins (see profile.ts): n counts
  // distinct tracks whose latest interaction is LIKE/PLAY.
  const effectiveInteractions: ProfileInteraction[] =
    latestInteractionsByTrack(interactions);
  const positiveTrackIds: string[] = distinctInOrder(
    effectiveInteractions
      .filter(
        (interaction: ProfileInteraction) =>
          interaction.type === "LIKE" || interaction.type === "PLAY",
      )
      .map((interaction: ProfileInteraction) => interaction.trackId),
  );
  const positiveCount: number = positiveTrackIds.length;
  const weights: HybridWeights = computeHybridWeights(positiveCount);

  const candidates: TrackVectorEntry[] = eligibleEntries(
    index,
    profile.seenTrackIds,
    options.mood,
  );

  const contentRaw: Map<string, number> = new Map(
    candidates.map((entry: TrackVectorEntry) => [
      entry.trackId,
      scoreForProfile(entry, profile),
    ]),
  );
  const popularityRaw: Map<string, number> = new Map(
    candidates.map((entry: TrackVectorEntry) => [
      entry.trackId,
      entry.popularity,
    ]),
  );
  const cfInfos: Map<string, CfScoreInfo> = computeCfScores(
    candidates,
    neighborsByTrack,
    positiveTrackIds,
  );
  const cfRaw: Map<string, number> = new Map(
    candidates.map((entry: TrackVectorEntry) => [
      entry.trackId,
      cfInfos.get(entry.trackId)?.score ?? 0,
    ]),
  );

  const contentScaled: Map<string, number> =
    minMaxNormalizeScores(contentRaw);
  const popularityScaled: Map<string, number> =
    minMaxNormalizeScores(popularityRaw);
  const cfScaled: Map<string, number> = minMaxNormalizeScores(cfRaw);

  // Reasons are attached after MMR selection (below) so the
  // best-seed search runs only for the tracks actually returned,
  // not for the whole catalogue.
  const placeholders: Recommendation[] = candidates.map(
    (entry: TrackVectorEntry): Recommendation => {
      const score: number =
        weights.contentWeight *
          (contentScaled.get(entry.trackId) as number) +
        weights.cfWeight * (cfScaled.get(entry.trackId) as number) +
        weights.popWeight *
          (popularityScaled.get(entry.trackId) as number);
      return { trackId: entry.trackId, score, reason: "" };
    },
  );

  const selected: Recommendation[] = mmrRerank(placeholders, index, {
    k: options.k,
  });

  for (const item of selected) {
    const entry: TrackVectorEntry = index.byId.get(
      item.trackId,
    ) as TrackVectorEntry;
    const contentContribution: number =
      weights.contentWeight * (contentScaled.get(item.trackId) as number);
    const cfContribution: number =
      weights.cfWeight * (cfScaled.get(item.trackId) as number);
    const popularityContribution: number =
      weights.popWeight * (popularityScaled.get(item.trackId) as number);

    const cfInfo: CfScoreInfo | undefined = cfInfos.get(item.trackId);
    const contentSeed: TrackVectorEntry | null = bestSeedEntry(
      index,
      entry,
      positiveTrackIds,
    );
    const genre: string | undefined = matchingGenre(entry, profile.genres);

    if (
      cfInfo !== undefined &&
      cfContribution >= contentContribution &&
      cfContribution >= popularityContribution
    ) {
      item.reason = cfReasonForSeed(seedName(index, cfInfo.bestSeedTrackId));
    } else if (contentSeed !== null) {
      item.reason = contentReasonForSeed(contentSeed.name);
    } else if (genre !== undefined) {
      item.reason = `Because you like ${genre}`;
    } else {
      item.reason = "Popular right now";
    }
  }

  return selected;
}
