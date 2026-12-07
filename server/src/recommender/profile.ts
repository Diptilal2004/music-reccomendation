import {
  FEATURE_KEYS,
  normalizeGenres,
  type FeatureVector,
  type TrackIndex,
  type TrackVectorEntry,
} from "./features.js";

/** Own union (not Prisma's enum) to keep the recommender persistence-free. */
export type ProfileInteractionType = "PLAY" | "LIKE" | "DISLIKE" | "SKIP";

export interface ProfileInteraction {
  trackId: string;
  type: ProfileInteractionType;
}

export interface UserProfile {
  /** Weighted-average audio profile in z-score space. */
  vector: FeatureVector;
  /** Genres to match candidates against (favourite genres for new users). */
  genres: readonly string[];
  /** Every interacted track id; recommendations exclude these. */
  seenTrackIds: readonly string[];
}

export const POSITIVE_INTERACTION_WEIGHTS: Readonly<
  Partial<Record<ProfileInteractionType, number>>
> = {
  PLAY: 1,
  LIKE: 3,
};

export const NEGATIVE_INTERACTION_WEIGHTS: Readonly<
  Partial<Record<ProfileInteractionType, number>>
> = {
  SKIP: 1,
  DISLIKE: 3,
};

/** How strongly the negative average is subtracted from the positive one. */
export const NEGATIVE_PROFILE_FACTOR = 0.5;

function zeroVector(dimension: number): number[] {
  return Array.from({ length: dimension }, () => 0);
}

function addWeightedVector(
  accumulator: number[],
  vector: FeatureVector,
  weight: number,
): void {
  vector.forEach((value: number, index: number) => {
    accumulator[index] = (accumulator[index] as number) + value * weight;
  });
}

function weightedAverage(
  sum: readonly number[],
  totalWeight: number,
): number[] {
  if (totalWeight === 0) {
    return zeroVector(sum.length);
  }
  return sum.map((value: number) => value / totalWeight);
}

/**
 * Collapses interactions to the latest one per track. Callers pass
 * interactions in chronological order (oldest first), so the last
 * occurrence of each trackId wins: dislike-then-like counts purely
 * as a like, like-then-dislike purely as a dislike, and repeated
 * likes of the same track count once instead of stacking weight.
 */
export function latestInteractionsByTrack<T extends { trackId: string }>(
  interactions: readonly T[],
): T[] {
  const latestByTrackId: Map<string, T> = new Map();
  for (const interaction of interactions) {
    latestByTrackId.set(interaction.trackId, interaction);
  }
  return [...latestByTrackId.values()];
}

/**
 * Builds a user profile from interaction history:
 *
 *   profile = weightedAverage(positive tracks, PLAY=1 / LIKE=3)
 *             - 0.5 * weightedAverage(negative tracks, SKIP=1 / DISLIKE=3)
 *
 * Only each track's latest interaction counts (see
 * latestInteractionsByTrack). Interactions pointing at tracks
 * missing from the index are ignored for the vector/genre math
 * (but still count as seen). Users with no usable interactions
 * fall back to a zero audio vector plus their favourite genres,
 * so recommendations for them rank purely by genre overlap.
 */
export function buildUserProfile(
  input: {
    interactions: readonly ProfileInteraction[];
    favouriteGenres?: readonly string[];
  },
  index: TrackIndex,
): UserProfile {
  const dimension: number =
    index.entries[0]?.vector.length ?? FEATURE_KEYS.length;
  const favouriteGenres: string[] = normalizeGenres(
    input.favouriteGenres ?? [],
  );

  const seenTrackIds: string[] = [];
  const seenSet: Set<string> = new Set();
  for (const interaction of input.interactions) {
    if (!seenSet.has(interaction.trackId)) {
      seenSet.add(interaction.trackId);
      seenTrackIds.push(interaction.trackId);
    }
  }

  const positiveSum: number[] = zeroVector(dimension);
  const negativeSum: number[] = zeroVector(dimension);
  let positiveWeight = 0;
  let negativeWeight = 0;

  // Genre key (lower-cased) -> {display name, positive weight}.
  const positiveGenreWeights: Map<string, { genre: string; weight: number }> =
    new Map();

  const effectiveInteractions: ProfileInteraction[] =
    latestInteractionsByTrack(input.interactions);
  for (const interaction of effectiveInteractions) {
    const entry: TrackVectorEntry | undefined = index.byId.get(
      interaction.trackId,
    );
    if (entry === undefined) {
      continue;
    }

    const positiveWeightForType: number | undefined =
      POSITIVE_INTERACTION_WEIGHTS[interaction.type];
    const negativeWeightForType: number | undefined =
      NEGATIVE_INTERACTION_WEIGHTS[interaction.type];

    if (positiveWeightForType !== undefined) {
      positiveWeight += positiveWeightForType;
      addWeightedVector(positiveSum, entry.vector, positiveWeightForType);
      for (const genre of entry.genres) {
        const key: string = genre.toLowerCase();
        const existing: { genre: string; weight: number } | undefined =
          positiveGenreWeights.get(key);
        if (existing) {
          existing.weight += positiveWeightForType;
        } else {
          positiveGenreWeights.set(key, {
            genre,
            weight: positiveWeightForType,
          });
        }
      }
    } else if (negativeWeightForType !== undefined) {
      negativeWeight += negativeWeightForType;
      addWeightedVector(negativeSum, entry.vector, negativeWeightForType);
    }
  }

  if (positiveWeight === 0 && negativeWeight === 0) {
    return {
      vector: zeroVector(dimension),
      genres: favouriteGenres,
      seenTrackIds,
    };
  }

  const positiveAverage: number[] = weightedAverage(
    positiveSum,
    positiveWeight,
  );
  const negativeAverage: number[] = weightedAverage(
    negativeSum,
    negativeWeight,
  );
  const vector: number[] = positiveAverage.map(
    (value: number, index: number) =>
      value - NEGATIVE_PROFILE_FACTOR * (negativeAverage[index] as number),
  );

  const positiveGenres: string[] =
    positiveWeight > 0
      ? [...positiveGenreWeights.values()]
          .sort((left, right) =>
            right.weight !== left.weight
              ? right.weight - left.weight
              : left.genre < right.genre
                ? -1
                : left.genre > right.genre
                  ? 1
                  : 0,
          )
          .map((entry: { genre: string; weight: number }) => entry.genre)
      : favouriteGenres;

  return { vector, genres: positiveGenres, seenTrackIds };
}
