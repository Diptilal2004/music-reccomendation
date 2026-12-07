/**
 * Pure feature-vector construction and track similarity.
 *
 * No database, HTTP, or Prisma access in this directory: tracks are
 * passed in as plain data by the calling service.
 */

/** The nine Spotify audio features used for content similarity, in vector order. */
export const FEATURE_KEYS = [
  "danceability",
  "energy",
  "loudness",
  "speechiness",
  "acousticness",
  "instrumentalness",
  "liveness",
  "valence",
  "tempo",
] as const;

export type AudioFeatureKey = (typeof FEATURE_KEYS)[number];

/** Structural subset of a track needed by the recommender. */
export interface RecommenderTrack {
  id: string;
  name: string;
  artists: readonly string[];
  genres: readonly string[];
  popularity: number;
  danceability: number;
  energy: number;
  loudness: number;
  speechiness: number;
  acousticness: number;
  instrumentalness: number;
  liveness: number;
  valence: number;
  tempo: number;
}

export type FeatureVector = readonly number[];

export interface TrackVectorEntry {
  trackId: string;
  /** Display name, used in recommendation reason strings. */
  name: string;
  artists: readonly string[];
  genres: readonly string[];
  popularity: number;
  /** Raw 0–1 values (the vector itself is z-scored); used for mood filters. */
  valence: number;
  energy: number;
  vector: FeatureVector;
}

export interface TrackIndex {
  entries: readonly TrackVectorEntry[];
  byId: ReadonlyMap<string, TrackVectorEntry>;
}

export interface FeatureStats {
  means: readonly number[];
  /** Population standard deviations; 1 when a feature is constant. */
  standardDeviations: readonly number[];
}

export const AUDIO_WEIGHT = 0.7;
export const GENRE_WEIGHT = 0.3;

export function extractRawFeatures(track: RecommenderTrack): number[] {
  return FEATURE_KEYS.map((key: AudioFeatureKey) => track[key]);
}

/**
 * Per-feature mean and population standard deviation (divide by N,
 * as in scikit-learn's StandardScaler). A constant feature gets a
 * deviation of 1 so its normalized value is simply `value - mean`.
 */
export function computeFeatureStats(
  tracks: readonly RecommenderTrack[],
): FeatureStats {
  const dimension: number = FEATURE_KEYS.length;
  const means: number[] = Array.from({ length: dimension }, () => 0);
  const standardDeviations: number[] = Array.from(
    { length: dimension },
    () => 1,
  );

  if (tracks.length === 0) {
    return { means, standardDeviations };
  }

  const minimums: number[] = Array.from({ length: dimension }, () => Infinity);
  const maximums: number[] = Array.from({ length: dimension }, () => -Infinity);
  tracks.forEach((track: RecommenderTrack) => {
    extractRawFeatures(track).forEach((value: number, index: number) => {
      means[index] = (means[index] as number) + value;
      minimums[index] = Math.min(minimums[index] as number, value);
      maximums[index] = Math.max(maximums[index] as number, value);
    });
  });
  means.forEach((sum: number, index: number) => {
    // A feature constant across all tracks has mean exactly equal to
    // that value; setting it directly avoids float residue such as
    // (0.6 + 0.6 + 0.6) / 3 !== 0.6 leaking into normalized vectors.
    means[index] =
      minimums[index] === maximums[index]
        ? (minimums[index] as number)
        : sum / tracks.length;
  });

  const squaredSums: number[] = Array.from({ length: dimension }, () => 0);
  tracks.forEach((track: RecommenderTrack) => {
    extractRawFeatures(track).forEach((value: number, index: number) => {
      const deviation: number = value - (means[index] as number);
      squaredSums[index] =
        (squaredSums[index] as number) + deviation * deviation;
    });
  });
  squaredSums.forEach((squaredSum: number, index: number) => {
    const deviation: number = Math.sqrt(squaredSum / tracks.length);
    standardDeviations[index] = deviation === 0 ? 1 : deviation;
  });

  return { means, standardDeviations };
}

/** Z-score normalizes one track's raw audio features. */
export function createTrackVector(
  track: RecommenderTrack,
  stats: FeatureStats,
): FeatureVector {
  return extractRawFeatures(track).map(
    (value: number, index: number) =>
      (value - (meansAt(stats, index))) / standardDeviationAt(stats, index),
  );
}

function meansAt(stats: FeatureStats, index: number): number {
  return stats.means[index] as number;
}

function standardDeviationAt(stats: FeatureStats, index: number): number {
  return stats.standardDeviations[index] as number;
}

export function normalizeGenres(
  genres: readonly string[],
): string[] {
  const seen: Set<string> = new Set();
  const normalized: string[] = [];
  for (const genre of genres) {
    const trimmed: string = genre.trim();
    const key: string = trimmed.toLowerCase();
    if (trimmed !== "" && !seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }
  }
  return normalized;
}

/**
 * Builds the in-memory index the service layer loads once at startup:
 * one z-score normalized vector and genre list per (unique) track id.
 */
export function buildTrackIndex(
  tracks: readonly RecommenderTrack[],
): TrackIndex {
  const stats: FeatureStats = computeFeatureStats(tracks);

  const byId: Map<string, TrackVectorEntry> = new Map();
  for (const track of tracks) {
    byId.set(track.id, {
      trackId: track.id,
      name: track.name,
      artists: [...track.artists],
      genres: normalizeGenres(track.genres),
      popularity: track.popularity,
      valence: track.valence,
      energy: track.energy,
      vector: createTrackVector(track, stats),
    });
  }

  return { entries: [...byId.values()], byId };
}

export function cosineSimilarity(
  left: FeatureVector,
  right: FeatureVector,
): number {
  if (left.length !== right.length) {
    throw new Error(
      `Vector length mismatch: ${left.length} vs ${right.length}`,
    );
  }

  let dotProduct = 0;
  let leftNormSquared = 0;
  let rightNormSquared = 0;
  for (let index = 0; index < left.length; index += 1) {
    const leftValue: number = left[index] as number;
    const rightValue: number = right[index] as number;
    dotProduct += leftValue * rightValue;
    leftNormSquared += leftValue * leftValue;
    rightNormSquared += rightValue * rightValue;
  }

  const denominator: number =
    Math.sqrt(leftNormSquared) * Math.sqrt(rightNormSquared);
  if (denominator === 0) {
    return 0;
  }

  const similarity: number = dotProduct / denominator;
  return Math.min(1, Math.max(-1, similarity));
}

/** Lower-cased, trimmed genre set for one track/profile. */
export function toGenreSet(genres: readonly string[]): Set<string> {
  return new Set(
    normalizeGenres(genres).map((genre: string) => genre.toLowerCase()),
  );
}

const genreSetCache: WeakMap<TrackVectorEntry, ReadonlySet<string>> =
  new WeakMap();

/**
 * Cached genre set per index entry. Index entries are long-lived
 * objects, so this avoids rebuilding the same sets on every
 * similarity call over a large catalogue.
 */
export function genreSetForEntry(
  entry: TrackVectorEntry,
): ReadonlySet<string> {
  let cached: ReadonlySet<string> | undefined = genreSetCache.get(entry);
  if (cached === undefined) {
    cached = toGenreSet(entry.genres);
    genreSetCache.set(entry, cached);
  }
  return cached;
}

export function jaccardSimilarityFromSets(
  left: ReadonlySet<string>,
  right: ReadonlySet<string>,
): number {
  let intersectionSize = 0;
  for (const genre of left) {
    if (right.has(genre)) {
      intersectionSize += 1;
    }
  }
  const unionSize: number = left.size + right.size - intersectionSize;
  return unionSize === 0 ? 0 : intersectionSize / unionSize;
}

/** Jaccard index over lower-cased genre sets; two empty sets score 0. */
export function jaccardSimilarity(
  leftGenres: readonly string[],
  rightGenres: readonly string[],
): number {
  return jaccardSimilarityFromSets(toGenreSet(leftGenres), toGenreSet(rightGenres));
}

/** Hybrid similarity: 0.7 * cosine(audio features) + 0.3 * Jaccard(genres). */
export function trackSimilarity(
  left: TrackVectorEntry,
  right: TrackVectorEntry,
): number {
  return (
    AUDIO_WEIGHT * cosineSimilarity(left.vector, right.vector) +
    GENRE_WEIGHT * jaccardSimilarity(left.genres, right.genres)
  );
}
