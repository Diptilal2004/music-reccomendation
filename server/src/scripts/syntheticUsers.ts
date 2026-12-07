/**
 * Pure, seeded generation of synthetic users/interactions.
 * The CLI in seedSyntheticUsers.ts persists what this module builds;
 * keeping generation pure makes it deterministic and unit-testable
 * without a database.
 */

export type SyntheticInteractionType = "PLAY" | "LIKE" | "DISLIKE" | "SKIP";

export interface SyntheticTrackInput {
  id: string;
  genres: readonly string[];
  popularity: number;
}

export interface SyntheticInteractionData {
  trackId: string;
  type: SyntheticInteractionType;
  createdAt: Date;
}

export interface SyntheticUserData {
  index: number;
  email: string;
  name: string;
  favouriteGenres: string[];
  isSynthetic: true;
  interactions: SyntheticInteractionData[];
}

export interface SyntheticGenerationOptions {
  seed?: number;
  userCount?: number;
  minInteractions?: number;
  maxInteractions?: number;
  /** Most popular tracks (per favourite-genre set) to draw from. */
  poolSize?: number;
  /** Fraction of interactions drawn uniformly at random (noise). */
  noiseRate?: number;
  baseDate?: Date;
}

export const SYNTHETIC_USER_COUNT = 300;
export const MIN_INTERACTIONS_PER_USER = 30;
export const MAX_INTERACTIONS_PER_USER = 80;
export const SYNTHETIC_POOL_SIZE = 200;
export const SYNTHETIC_NOISE_RATE = 0.15;
export const DEFAULT_SYNTHETIC_SEED = 42;

const DEFAULT_BASE_DATE = new Date("2024-01-01T00:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;

/** Mulberry32 PRNG: tiny, fast, and fully deterministic per seed. */
export function createSeededRandom(seed: number): () => number {
  let state: number = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t: number = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function validateOptions(options: Required<SyntheticGenerationOptions>): void {
  if (!Number.isInteger(options.seed)) {
    throw new RangeError(`seed must be an integer, got ${options.seed}`);
  }
  if (!Number.isInteger(options.userCount) || options.userCount < 1) {
    throw new RangeError(
      `userCount must be a positive integer, got ${options.userCount}`,
    );
  }
  if (
    !Number.isInteger(options.minInteractions) ||
    options.minInteractions < 1 ||
    !Number.isInteger(options.maxInteractions) ||
    options.maxInteractions < options.minInteractions
  ) {
    throw new RangeError(
      `interaction range must satisfy 1 <= min <= max, got ${options.minInteractions}-${options.maxInteractions}`,
    );
  }
  if (!Number.isInteger(options.poolSize) || options.poolSize < 1) {
    throw new RangeError(
      `poolSize must be a positive integer, got ${options.poolSize}`,
    );
  }
  if (options.noiseRate < 0 || options.noiseRate > 1) {
    throw new RangeError(
      `noiseRate must be within [0, 1], got ${options.noiseRate}`,
    );
  }
}

function pickWeightedIndex(
  weights: readonly number[],
  random: () => number,
): number {
  const total: number = weights.reduce(
    (sum: number, weight: number) => sum + weight,
    0,
  );
  let threshold: number = random() * total;
  for (let index = 0; index < weights.length; index += 1) {
    threshold -= weights[index] as number;
    if (threshold < 0) {
      return index;
    }
  }
  return weights.length - 1;
}

function pickInteractionType(
  random: () => number,
  isNoise: boolean,
): SyntheticInteractionType {
  const roll: number = random();
  if (isNoise) {
    // Random discoveries are played, then often skipped/disliked.
    if (roll < 0.5) return "PLAY";
    if (roll < 0.65) return "LIKE";
    if (roll < 0.85) return "SKIP";
    return "DISLIKE";
  }
  // Favourite-genre tracks are mostly enjoyed.
  if (roll < 0.4) return "LIKE";
  if (roll < 0.9) return "PLAY";
  if (roll < 0.97) return "SKIP";
  return "DISLIKE";
}

/**
 * Generates synthetic users deterministically from `seed`.
 * Each user gets 2–3 favourite genres; most interactions are
 * drawn (without replacement, popularity-weighted) from the
 * `poolSize` most popular tracks of those genres, while
 * `noiseRate` of them are uniform random catalogue tracks.
 * Timestamps increase strictly within each user's history.
 */
export function generateSyntheticUsers(
  tracksInput: readonly SyntheticTrackInput[],
  options: SyntheticGenerationOptions = {},
): SyntheticUserData[] {
  const resolved: Required<SyntheticGenerationOptions> = {
    seed: options.seed ?? DEFAULT_SYNTHETIC_SEED,
    userCount: options.userCount ?? SYNTHETIC_USER_COUNT,
    minInteractions:
      options.minInteractions ?? MIN_INTERACTIONS_PER_USER,
    maxInteractions:
      options.maxInteractions ?? MAX_INTERACTIONS_PER_USER,
    poolSize: options.poolSize ?? SYNTHETIC_POOL_SIZE,
    noiseRate: options.noiseRate ?? SYNTHETIC_NOISE_RATE,
    baseDate: options.baseDate ?? DEFAULT_BASE_DATE,
  };
  validateOptions(resolved);

  if (tracksInput.length === 0) {
    throw new Error(
      "Cannot generate synthetic users: catalogue is empty. Import the dataset first.",
    );
  }

  // Catalogue order is fixed by id so generation does not depend on
  // the order rows arrived in.
  const catalogue: SyntheticTrackInput[] = [...tracksInput].sort(
    (left: SyntheticTrackInput, right: SyntheticTrackInput) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  );

  const genreUniverse: string[] = [
    ...new Set(
      catalogue.flatMap((track: SyntheticTrackInput) =>
        track.genres.map((genre: string) => genre.trim()).filter(
          (genre: string) => genre !== "",
        ),
      ),
    ),
  ].sort();

  const random: () => number = createSeededRandom(resolved.seed);
  const users: SyntheticUserData[] = [];

  for (let userIndex = 0; userIndex < resolved.userCount; userIndex += 1) {
    // 2–3 favourite genres, sampled without replacement.
    const favouriteCount: number = Math.min(
      genreUniverse.length,
      2 + Math.floor(random() * 2),
    );
    const shuffledGenres: string[] = [...genreUniverse];
    for (let i = shuffledGenres.length - 1; i > 0; i -= 1) {
      const j: number = Math.floor(random() * (i + 1));
      const temp: string = shuffledGenres[i] as string;
      shuffledGenres[i] = shuffledGenres[j] as string;
      shuffledGenres[j] = temp;
    }
    const favouriteGenres: string[] = shuffledGenres.slice(0, favouriteCount);
    const favouriteSet: Set<string> = new Set(favouriteGenres);

    // The poolSize most popular tracks of the favourite genres.
    const remainingPool: SyntheticTrackInput[] = catalogue
      .filter((track: SyntheticTrackInput) =>
        track.genres.some((genre: string) => favouriteSet.has(genre)),
      )
      .sort(
        (left: SyntheticTrackInput, right: SyntheticTrackInput) =>
          right.popularity - left.popularity ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
      )
      .slice(0, resolved.poolSize);

    const interactionCount: number =
      resolved.minInteractions +
      Math.floor(
        random() * (resolved.maxInteractions - resolved.minInteractions + 1),
      );

    const chosenTrackIds: Set<string> = new Set();
    const interactions: SyntheticInteractionData[] = [];
    let currentTime: number = resolved.baseDate.getTime();

    for (let interactionIndex = 0; interactionIndex < interactionCount; interactionIndex += 1) {
      const isNoise: boolean = random() < resolved.noiseRate;
      let picked: SyntheticTrackInput | undefined;

      if (!isNoise && remainingPool.length > 0) {
        const weights: number[] = remainingPool.map(
          (track: SyntheticTrackInput) => Math.max(0, track.popularity) + 1,
        );
        const pickedIndex: number = pickWeightedIndex(weights, random);
        picked = remainingPool.splice(pickedIndex, 1)[0];
      } else {
        // Uniform random catalogue track not already chosen.
        for (let attempt = 0; attempt < 20 && picked === undefined; attempt += 1) {
          const candidate: SyntheticTrackInput = catalogue[
            Math.floor(random() * catalogue.length)
          ] as SyntheticTrackInput;
          if (!chosenTrackIds.has(candidate.id)) {
            picked = candidate;
          }
        }
        picked ??= catalogue[
          Math.floor(random() * catalogue.length)
        ] as SyntheticTrackInput;
      }

      chosenTrackIds.add(picked.id);
      // Keep remainingPool free of tracks already chosen via noise.
      const poolIndex: number = remainingPool.findIndex(
        (track: SyntheticTrackInput) => track.id === picked.id,
      );
      if (poolIndex >= 0) {
        remainingPool.splice(poolIndex, 1);
      }

      currentTime += (3 + Math.floor(random() * 34)) * HOUR_MS;
      interactions.push({
        trackId: picked.id,
        type: pickInteractionType(random, isNoise),
        createdAt: new Date(currentTime),
      });
    }

    users.push({
      index: userIndex,
      email: `synthetic-${userIndex + 1}@example.com`,
      name: `Synthetic User ${userIndex + 1}`,
      favouriteGenres,
      isSynthetic: true,
      interactions,
    });
  }

  return users;
}
