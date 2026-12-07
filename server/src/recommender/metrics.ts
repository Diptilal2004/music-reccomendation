import { trackSimilarity, type TrackIndex, type TrackVectorEntry } from "./features.js";

/**
 * Offline ranking metrics (binary relevance) and beyond-accuracy
 * metrics. All functions are pure and operate on track-id lists.
 */

export const EVALUATION_K = 10;

function assertValidK(k: number): void {
  if (!Number.isInteger(k) || k < 1) {
    throw new RangeError(`k must be a positive integer, got ${k}`);
  }
}

function countHits(
  recommendedTrackIds: readonly string[],
  relevantTrackIds: ReadonlySet<string>,
  k: number,
): number {
  let hits = 0;
  for (const trackId of recommendedTrackIds.slice(0, k)) {
    if (relevantTrackIds.has(trackId)) {
      hits += 1;
    }
  }
  return hits;
}

/** hits in top-k / k (denominator is k even for shorter lists). */
export function precisionAtK(
  recommendedTrackIds: readonly string[],
  relevantTrackIds: ReadonlySet<string>,
  k: number = EVALUATION_K,
): number {
  assertValidK(k);
  return countHits(recommendedTrackIds, relevantTrackIds, k) / k;
}

/** hits in top-k / total relevant items (0 when nothing is relevant). */
export function recallAtK(
  recommendedTrackIds: readonly string[],
  relevantTrackIds: ReadonlySet<string>,
  k: number = EVALUATION_K,
): number {
  assertValidK(k);
  if (relevantTrackIds.size === 0) {
    return 0;
  }
  return (
    countHits(recommendedTrackIds, relevantTrackIds, k) /
    relevantTrackIds.size
  );
}

/**
 * Binary NDCG@k: DCG discounts a hit at 1-based rank r by
 * 1 / log2(r + 1); IDCG is the best achievable DCG (all relevant
 * items first). Returns 0 when nothing is relevant.
 */
export function ndcgAtK(
  recommendedTrackIds: readonly string[],
  relevantTrackIds: ReadonlySet<string>,
  k: number = EVALUATION_K,
): number {
  assertValidK(k);
  if (relevantTrackIds.size === 0) {
    return 0;
  }

  let dcg = 0;
  recommendedTrackIds.slice(0, k).forEach((trackId: string, index: number) => {
    if (relevantTrackIds.has(trackId)) {
      dcg += 1 / Math.log2(index + 2);
    }
  });

  const idealHits: number = Math.min(k, relevantTrackIds.size);
  let idcg = 0;
  for (let rank = 1; rank <= idealHits; rank += 1) {
    idcg += 1 / Math.log2(rank + 1);
  }

  return idcg === 0 ? 0 : dcg / idcg;
}

/** Fraction of the catalogue recommended at least once across users. */
export function catalogueCoverage(
  recommendedTrackIds: Iterable<string>,
  catalogueTrackIds: ReadonlySet<string>,
): number {
  if (catalogueTrackIds.size === 0) {
    return 0;
  }

  const covered: Set<string> = new Set();
  for (const trackId of recommendedTrackIds) {
    if (catalogueTrackIds.has(trackId)) {
      covered.add(trackId);
    }
  }
  return covered.size / catalogueTrackIds.size;
}

/**
 * Mean pairwise dissimilarity inside one recommendation list:
 * average of (1 - hybridSimilarity) over all unordered pairs,
 * clamped per pair to [0, 1] (negative similarities count as
 * fully dissimilar). Lists shorter than 2 tracks score 0. Ids
 * missing from the index are ignored.
 */
export function intraListDiversity(
  recommendedTrackIds: readonly string[],
  index: TrackIndex,
): number {
  const entries: TrackVectorEntry[] = [];
  for (const trackId of recommendedTrackIds) {
    const entry: TrackVectorEntry | undefined = index.byId.get(trackId);
    if (entry !== undefined) {
      entries.push(entry);
    }
  }

  if (entries.length < 2) {
    return 0;
  }

  let total = 0;
  let pairs = 0;
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const similarity: number = trackSimilarity(
        entries[i] as TrackVectorEntry,
        entries[j] as TrackVectorEntry,
      );
      total += Math.min(1, Math.max(0, 1 - similarity));
      pairs += 1;
    }
  }
  return total / pairs;
}
