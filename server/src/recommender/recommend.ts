import {
  AUDIO_WEIGHT,
  GENRE_WEIGHT,
  cosineSimilarity,
  genreSetForEntry,
  jaccardSimilarityFromSets,
  toGenreSet,
  trackSimilarity,
  type TrackIndex,
  type TrackVectorEntry,
} from "./features.js";
import { matchesMood, type Mood } from "./mood.js";
import type { UserProfile } from "./profile.js";

export interface ScoredTrack {
  trackId: string;
  score: number;
}

/** A scored recommendation with its human-readable reason. */
export interface Recommendation extends ScoredTrack {
  reason: string;
}

export const MMR_LAMBDA = 0.7;
export const MAX_TRACKS_PER_ARTIST = 2;
/**
 * MMR only re-ranks the top slice of candidates by relevance.
 * Running the O(k^2 * pool) selection over a full 80k-track
 * catalogue makes every recommendation request take seconds;
 * a 250-track pool keeps it effectively instant. If the artist
 * cap prevents filling k from one pool slice, the next slice
 * of ranked candidates is considered.
 */
export const MMR_POOL_SIZE = 250;

function assertValidK(k: number): void {
  if (!Number.isInteger(k) || k < 0) {
    throw new RangeError(`k must be a non-negative integer, got ${k}`);
  }
}

function compareScoredTracks(
  left: ScoredTrack & { popularity: number },
  right: ScoredTrack & { popularity: number },
): number {
  if (right.score !== left.score) {
    return right.score - left.score;
  }
  if (right.popularity !== left.popularity) {
    return right.popularity - left.popularity;
  }
  return left.trackId < right.trackId ? -1 : left.trackId > right.trackId ? 1 : 0;
}

function rankEntries(
  entries: readonly TrackVectorEntry[],
  scoreOf: (entry: TrackVectorEntry) => number,
  k: number,
): ScoredTrack[] {
  return entries
    .map((entry: TrackVectorEntry) => ({
      trackId: entry.trackId,
      score: scoreOf(entry),
      popularity: entry.popularity,
    }))
    .sort(compareScoredTracks)
    .slice(0, k)
    .map(({ trackId, score }: { trackId: string; score: number }) => ({
      trackId,
      score,
    }));
}

/** Hybrid score of one candidate against a user profile. */
export function scoreForProfile(
  entry: TrackVectorEntry,
  profile: UserProfile,
): number {
  return (
    AUDIO_WEIGHT * cosineSimilarity(entry.vector, profile.vector) +
    GENRE_WEIGHT *
      jaccardSimilarityFromSets(
        genreSetForEntry(entry),
        toGenreSet(profile.genres),
      )
  );
}

/**
 * Min-max scales a score map to [0, 1]. When every score is equal
 * (range 0) all entries map to 0 — the component then adds the same
 * constant to every candidate and does not affect ranking.
 */
export function minMaxNormalizeScores(
  scores: ReadonlyMap<string, number>,
): Map<string, number> {
  const normalized: Map<string, number> = new Map();
  if (scores.size === 0) {
    return normalized;
  }

  let minimum = Infinity;
  let maximum = -Infinity;
  for (const score of scores.values()) {
    minimum = Math.min(minimum, score);
    maximum = Math.max(maximum, score);
  }

  const range: number = maximum - minimum;
  for (const [trackId, score] of scores.entries()) {
    normalized.set(trackId, range === 0 ? 0 : (score - minimum) / range);
  }
  return normalized;
}

export interface MmrOptions {
  k: number;
  /** Relevance vs diversity trade-off in [0, 1]; default 0.7. */
  lambda?: number;
  /** Maximum selected tracks by the same first artist; default 2. */
  maxPerArtist?: number;
  /** Relevance-ranked pool slice size for MMR; default 250. */
  poolSize?: number;
}

function artistKey(entry: TrackVectorEntry): string {
  const firstArtist: string | undefined = entry.artists[0]?.trim();
  // Tracks without artist metadata never cap each other out.
  return firstArtist === undefined || firstArtist === ""
    ? entry.trackId
    : firstArtist.toLowerCase();
}

/**
 * Maximal Marginal Relevance re-ranking:
 *   next = argmax( lambda * relevance - (1 - lambda) * maxSimToSelected )
 * Relevance is min-max normalized over the candidate pool, and at
 * most `maxPerArtist` tracks by the same first artist are selected.
 * Candidates missing from the index are dropped.
 */
export function mmrRerank(
  candidates: readonly Recommendation[],
  index: TrackIndex,
  options: MmrOptions,
): Recommendation[] {
  assertValidK(options.k);
  const lambda: number = options.lambda ?? MMR_LAMBDA;
  const maxPerArtist: number = options.maxPerArtist ?? MAX_TRACKS_PER_ARTIST;
  const poolSize: number = options.poolSize ?? MMR_POOL_SIZE;
  if (lambda < 0 || lambda > 1) {
    throw new RangeError(`lambda must be between 0 and 1, got ${lambda}`);
  }
  if (!Number.isInteger(maxPerArtist) || maxPerArtist < 1) {
    throw new RangeError(
      `maxPerArtist must be a positive integer, got ${maxPerArtist}`,
    );
  }
  if (!Number.isInteger(poolSize) || poolSize < 1) {
    throw new RangeError(
      `poolSize must be a positive integer, got ${poolSize}`,
    );
  }
  if (options.k === 0 || candidates.length === 0) {
    return [];
  }

  interface PoolItem {
    recommendation: Recommendation;
    entry: TrackVectorEntry;
    normalizedRelevance: number;
  }

  // Rank the whole candidate set once by relevance, then MMR over
  // pool-sized slices of that ranking (see MMR_POOL_SIZE).
  const rankedPool: PoolItem[] = [];
  for (const recommendation of candidates) {
    const entry: TrackVectorEntry | undefined = index.byId.get(
      recommendation.trackId,
    );
    if (entry !== undefined) {
      rankedPool.push({ recommendation, entry, normalizedRelevance: 0 });
    }
  }
  rankedPool.sort((left: PoolItem, right: PoolItem) =>
    isBetterTieBreak(left, right) ? -1 : isBetterTieBreak(right, left) ? 1 : 0,
  );

  const similarityCache: Map<string, number> = new Map();
  const similarityBetween = (
    left: TrackVectorEntry,
    right: TrackVectorEntry,
  ): number => {
    const key: string =
      left.trackId < right.trackId
        ? `${left.trackId}\u0000${right.trackId}`
        : `${right.trackId}\u0000${left.trackId}`;
    const cached: number | undefined = similarityCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const similarity: number = trackSimilarity(left, right);
    similarityCache.set(key, similarity);
    return similarity;
  };

  const selected: PoolItem[] = [];
  const artistCounts: Map<string, number> = new Map();

  for (
    let offset = 0;
    offset < rankedPool.length && selected.length < options.k;
    offset += poolSize
  ) {
    const slice: PoolItem[] = rankedPool.slice(offset, offset + poolSize);
    const relevanceById: Map<string, number> = minMaxNormalizeScores(
      new Map(
        slice.map((item: PoolItem) => [item.recommendation.trackId, item.recommendation.score]),
      ),
    );
    for (const item of slice) {
      item.normalizedRelevance =
        relevanceById.get(item.recommendation.trackId) ?? 0;
    }

    const pool: PoolItem[] = [...slice];
    while (selected.length < options.k && pool.length > 0) {
      let bestIndex = -1;
      let bestValue = -Infinity;

      for (let poolIndex = 0; poolIndex < pool.length; poolIndex += 1) {
        const item: PoolItem = pool[poolIndex] as PoolItem;
        const artist: string = artistKey(item.entry);
        if ((artistCounts.get(artist) ?? 0) >= maxPerArtist) {
          continue;
        }

        let maxSimilarityToSelected = 0;
        for (const chosen of selected) {
          maxSimilarityToSelected = Math.max(
            maxSimilarityToSelected,
            similarityBetween(item.entry, chosen.entry),
          );
        }

        const value: number =
          lambda * item.normalizedRelevance -
          (1 - lambda) * maxSimilarityToSelected;

        if (
          bestIndex === -1 ||
          value > bestValue + 1e-12 ||
          (Math.abs(value - bestValue) <= 1e-12 &&
            isBetterTieBreak(item, pool[bestIndex] as PoolItem))
        ) {
          bestIndex = poolIndex;
          bestValue = value;
        }
      }

      if (bestIndex === -1) {
        // Every remaining candidate in this slice is capped out by
        // artist; move on to the next slice of ranked candidates.
        break;
      }

      const chosenItem: PoolItem = pool.splice(bestIndex, 1)[0] as PoolItem;
      selected.push(chosenItem);
      const artist: string = artistKey(chosenItem.entry);
      artistCounts.set(artist, (artistCounts.get(artist) ?? 0) + 1);
    }
  }

  return selected.map((item: PoolItem) => item.recommendation);
}

function isBetterTieBreak(
  candidate: {
    recommendation: Recommendation;
    entry: TrackVectorEntry;
  },
  incumbent: {
    recommendation: Recommendation;
    entry: TrackVectorEntry;
  },
): boolean {
  if (candidate.recommendation.score !== incumbent.recommendation.score) {
    return candidate.recommendation.score > incumbent.recommendation.score;
  }
  if (candidate.entry.popularity !== incumbent.entry.popularity) {
    return candidate.entry.popularity > incumbent.entry.popularity;
  }
  return candidate.entry.trackId < incumbent.entry.trackId;
}

export function contentReasonForSeed(seedName: string): string {
  return `Similar to ${seedName}`;
}

export function cfReasonForSeed(seedName: string): string {
  return `Listeners who liked ${seedName} also liked this`;
}

/** The positive-history track most similar to the candidate, if any. */
export function bestSeedEntry(
  index: TrackIndex,
  candidate: TrackVectorEntry,
  seedTrackIds: readonly string[],
): TrackVectorEntry | null {
  let best: TrackVectorEntry | null = null;
  let bestSimilarity = 0;
  for (const seedTrackId of seedTrackIds) {
    if (seedTrackId === candidate.trackId) {
      continue;
    }
    const seed: TrackVectorEntry | undefined = index.byId.get(seedTrackId);
    if (seed === undefined) {
      continue;
    }
    const similarity: number = trackSimilarity(seed, candidate);
    if (similarity > bestSimilarity) {
      bestSimilarity = similarity;
      best = seed;
    }
  }
  return best;
}

/** First profile genre (case-insensitive) also present on the candidate. */
export function matchingGenre(
  entry: TrackVectorEntry,
  profileGenres: readonly string[],
): string | undefined {
  const entryGenres: Set<string> = new Set(
    entry.genres.map((genre: string) => genre.toLowerCase()),
  );
  return profileGenres.find((genre: string) =>
    entryGenres.has(genre.toLowerCase()),
  );
}

export interface ContentRecommendOptions {
  mood?: Mood;
  /** Positively interacted tracks, used for "Similar to …" reasons. */
  positiveTrackIds?: readonly string[];
}

/**
 * Top-k content-based recommendations for a user profile, with
 * reason strings, optional mood filtering, MMR re-ranking
 * (lambda 0.7), and a max-2-per-artist cap. Tracks the user has
 * already interacted with are excluded. Ties in the initial
 * relevance ranking break by popularity, then track id.
 */
export function contentRecommend(
  index: TrackIndex,
  profile: UserProfile,
  k: number,
  options: ContentRecommendOptions = {},
): Recommendation[] {
  assertValidK(k);

  const seen: Set<string> = new Set(profile.seenTrackIds);
  const candidates: TrackVectorEntry[] = index.entries.filter(
    (entry: TrackVectorEntry) =>
      !seen.has(entry.trackId) &&
      (options.mood === undefined || matchesMood(entry, options.mood)),
  );

  const profileGenreSet: ReadonlySet<string> = toGenreSet(profile.genres);
  const scored: ScoredTrack[] = rankEntries(
    candidates,
    (entry: TrackVectorEntry) =>
      AUDIO_WEIGHT * cosineSimilarity(entry.vector, profile.vector) +
      GENRE_WEIGHT *
        jaccardSimilarityFromSets(genreSetForEntry(entry), profileGenreSet),
    candidates.length,
  );

  // Reasons are only computed for the selected tracks (below),
  // not for every candidate in the catalogue.
  const placeholders: Recommendation[] = scored.map(
    (item: ScoredTrack): Recommendation => ({
      trackId: item.trackId,
      score: item.score,
      reason: "",
    }),
  );
  const selected: Recommendation[] = mmrRerank(placeholders, index, { k });

  for (const item of selected) {
    const entry: TrackVectorEntry = index.byId.get(item.trackId) as TrackVectorEntry;
    const seed: TrackVectorEntry | null = bestSeedEntry(
      index,
      entry,
      options.positiveTrackIds ?? [],
    );
    const genre: string | undefined = matchingGenre(entry, profile.genres);
    item.reason =
      seed !== null
        ? contentReasonForSeed(seed.name)
        : genre !== undefined
          ? `Because you like ${genre}`
          : "Popular right now";
  }
  return selected;
}

/**
 * Top-k tracks most similar to the given track (hybrid similarity),
 * excluding the track itself. Returns null for an unknown track id.
 */
export function similarTracks(
  index: TrackIndex,
  trackId: string,
  k: number,
): ScoredTrack[] | null {
  assertValidK(k);

  const source: TrackVectorEntry | undefined = index.byId.get(trackId);
  if (source === undefined) {
    return null;
  }

  const candidates: TrackVectorEntry[] = index.entries.filter(
    (entry: TrackVectorEntry) => entry.trackId !== trackId,
  );

  return rankEntries(
    candidates,
    (entry: TrackVectorEntry) => trackSimilarity(source, entry),
    k,
  );
}
