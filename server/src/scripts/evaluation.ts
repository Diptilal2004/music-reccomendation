import {
  buildItemCfNeighbors,
  buildUserProfile,
  catalogueCoverage,
  contentRecommend,
  hybridRecommend,
  intraListDiversity,
  itemCFRecommend,
  latestInteractionsByTrack,
  ndcgAtK,
  popularityRecommend,
  precisionAtK,
  recallAtK,
  type CfNeighbor,
  type PositiveInteraction,
  type ProfileInteraction,
  type TrackIndex,
  type UserProfile,
} from "../recommender/index.js";
import { createSeededRandom } from "./syntheticUsers.js";

/**
 * Pure offline-evaluation orchestration: temporal holdout splitting,
 * the five compared methods, metric aggregation, and report
 * formatting. Database access lives in evaluate.ts.
 */

export const EVALUATION_METHODS = [
  "random",
  "popular",
  "content",
  "cf",
  "hybrid",
] as const;

export type EvaluationMethod = (typeof EVALUATION_METHODS)[number];

export interface TimestampedInteraction {
  trackId: string;
  type: ProfileInteraction["type"];
  createdAt: Date;
}

export interface EvaluationUserInput {
  userId: string;
  favouriteGenres: readonly string[];
  interactions: readonly TimestampedInteraction[];
}

export interface UserSplit {
  trainInteractions: TimestampedInteraction[];
  /** Distinct track ids from the held-out latest positive interactions. */
  testTrackIds: string[];
}

export interface MethodMetrics {
  method: EvaluationMethod;
  precisionAt10: number;
  recallAt10: number;
  ndcgAt10: number;
  catalogueCoverage: number;
  intraListDiversity: number;
  usersEvaluated: number;
}

export const HOLDOUT_FRACTION = 0.2;
export const EVALUATION_TOP_K = 10;

/**
 * Temporal split with no leakage: the latest 20% of the user's
 * LIKE/PLAY interactions (rounded, min 1) are held out as test
 * items; everything else — including SKIP/DISLIKE at any time —
 * is training data. Sorting is by timestamp, then track id/type
 * for stable ties.
 */
export function splitUserInteractions(
  interactions: readonly TimestampedInteraction[],
): UserSplit {
  const sorted: TimestampedInteraction[] = [...interactions].sort(
    (left: TimestampedInteraction, right: TimestampedInteraction) => {
      const byTime: number =
        left.createdAt.getTime() - right.createdAt.getTime();
      if (byTime !== 0) return byTime;
      if (left.trackId !== right.trackId) {
        return left.trackId < right.trackId ? -1 : 1;
      }
      return left.type < right.type ? -1 : left.type > right.type ? 1 : 0;
    },
  );

  const positives: TimestampedInteraction[] = sorted.filter(
    (interaction: TimestampedInteraction) =>
      interaction.type === "LIKE" || interaction.type === "PLAY",
  );
  const holdoutCount: number =
    positives.length === 0
      ? 0
      : Math.max(1, Math.round(HOLDOUT_FRACTION * positives.length));
  const heldOut: Set<TimestampedInteraction> = new Set(
    positives.slice(positives.length - holdoutCount),
  );

  const trainInteractions: TimestampedInteraction[] = sorted.filter(
    (interaction: TimestampedInteraction) => !heldOut.has(interaction),
  );
  const testTrackIds: string[] = [
    ...new Set(
      sorted
        .filter((interaction: TimestampedInteraction) =>
          heldOut.has(interaction),
        )
        .map((interaction: TimestampedInteraction) => interaction.trackId),
    ),
  ];

  return { trainInteractions, testTrackIds };
}

/** Uniform random unseen tracks (the random baseline). */
export function randomRecommend(
  index: TrackIndex,
  seenTrackIds: readonly string[],
  k: number,
  random: () => number,
): string[] {
  if (!Number.isInteger(k) || k < 0) {
    throw new RangeError(`k must be a non-negative integer, got ${k}`);
  }
  const seen: Set<string> = new Set(seenTrackIds);
  const candidates: string[] = index.entries
    .map((entry) => entry.trackId)
    .filter((trackId: string) => !seen.has(trackId));

  const count: number = Math.min(k, candidates.length);
  for (let i = 0; i < count; i += 1) {
    const j: number = i + Math.floor(random() * (candidates.length - i));
    const temp: string = candidates[i] as string;
    candidates[i] = candidates[j] as string;
    candidates[j] = temp;
  }
  return candidates.slice(0, count);
}

function toProfileInteractions(
  interactions: readonly TimestampedInteraction[],
): ProfileInteraction[] {
  return interactions.map((interaction: TimestampedInteraction) => ({
    trackId: interaction.trackId,
    type: interaction.type,
  }));
}

function mean(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return (
    values.reduce((sum: number, value: number) => sum + value, 0) /
    values.length
  );
}

/**
 * Runs the full evaluation: splits every user temporally, builds
 * CF neighbours from training positives only, generates top-10
 * lists with each method, and aggregates Precision@10, Recall@10,
 * NDCG@10, catalogue coverage, and intra-list diversity.
 * Users with an empty test set are excluded from the averages.
 */
export function evaluateUsers(
  index: TrackIndex,
  users: readonly EvaluationUserInput[],
  options: { randomSeed?: number } = {},
): MethodMetrics[] {
  const randomSeed: number = options.randomSeed ?? 42;

  const splits: Array<{ user: EvaluationUserInput; split: UserSplit }> =
    users.map((user: EvaluationUserInput) => ({
      user,
      split: splitUserInteractions(user.interactions),
    }));

  const trainPositiveInteractions: PositiveInteraction[] = [];
  for (const { user, split } of splits) {
    // Latest interaction per track wins when building CF training
    // data, matching the live profile semantics.
    const effectiveTrain: TimestampedInteraction[] =
      latestInteractionsByTrack(split.trainInteractions);
    for (const interaction of effectiveTrain) {
      if (interaction.type === "LIKE" || interaction.type === "PLAY") {
        trainPositiveInteractions.push({
          userId: user.userId,
          trackId: interaction.trackId,
        });
      }
    }
  }
  const cfNeighbors: Map<string, CfNeighbor[]> =
    buildItemCfNeighbors(trainPositiveInteractions);

  const evaluated = splits.filter(
    (item: { split: UserSplit }) => item.split.testTrackIds.length > 0,
  );

  const perMethod: Map<
    EvaluationMethod,
    {
      precisions: number[];
      recalls: number[];
      ndcgs: number[];
      diversities: number[];
      recommendedIds: string[];
    }
  > = new Map(
    EVALUATION_METHODS.map((method: EvaluationMethod) => [
      method,
      {
        precisions: [] as number[],
        recalls: [] as number[],
        ndcgs: [] as number[],
        diversities: [] as number[],
        recommendedIds: [] as string[],
      },
    ]),
  );

  evaluated.forEach(
    (
      {
        user,
        split,
      }: { user: EvaluationUserInput; split: UserSplit },
      userIndex: number,
    ) => {
      const trainProfileInteractions: ProfileInteraction[] =
        toProfileInteractions(split.trainInteractions);
      const profile: UserProfile = buildUserProfile(
        {
          interactions: trainProfileInteractions,
          favouriteGenres: user.favouriteGenres,
        },
        index,
      );
      const positiveTrackIds: string[] = [
        ...new Set(
          trainProfileInteractions
            .filter(
              (interaction: ProfileInteraction) =>
                interaction.type === "LIKE" ||
                interaction.type === "PLAY",
            )
            .map((interaction: ProfileInteraction) => interaction.trackId),
        ),
      ];
      const relevant: Set<string> = new Set(split.testTrackIds);

      const lists: Record<EvaluationMethod, string[]> = {
        random: randomRecommend(
          index,
          profile.seenTrackIds,
          EVALUATION_TOP_K,
          createSeededRandom(randomSeed + userIndex * 1009),
        ),
        popular: popularityRecommend(index, {
          k: EVALUATION_TOP_K,
          seenTrackIds: profile.seenTrackIds,
        }).map((item) => item.trackId),
        content: contentRecommend(index, profile, EVALUATION_TOP_K, {
          positiveTrackIds,
        }).map((item) => item.trackId),
        cf: itemCFRecommend(index, cfNeighbors, positiveTrackIds, {
          k: EVALUATION_TOP_K,
          seenTrackIds: profile.seenTrackIds,
        }).map((item) => item.trackId),
        hybrid: hybridRecommend(
          index,
          profile,
          trainProfileInteractions,
          cfNeighbors,
          { k: EVALUATION_TOP_K },
        ).map((item) => item.trackId),
      };

      for (const method of EVALUATION_METHODS) {
        const ids: string[] = lists[method];
        const bucket = perMethod.get(method) as {
          precisions: number[];
          recalls: number[];
          ndcgs: number[];
          diversities: number[];
          recommendedIds: string[];
        };
        bucket.precisions.push(precisionAtK(ids, relevant, EVALUATION_TOP_K));
        bucket.recalls.push(recallAtK(ids, relevant, EVALUATION_TOP_K));
        bucket.ndcgs.push(ndcgAtK(ids, relevant, EVALUATION_TOP_K));
        bucket.diversities.push(intraListDiversity(ids, index));
        bucket.recommendedIds.push(...ids);
      }
    },
  );

  const catalogueIds: Set<string> = new Set(
    index.entries.map((entry) => entry.trackId),
  );

  return EVALUATION_METHODS.map((method: EvaluationMethod): MethodMetrics => {
    const bucket = perMethod.get(method) as {
      precisions: number[];
      recalls: number[];
      ndcgs: number[];
      diversities: number[];
      recommendedIds: string[];
    };
    return {
      method,
      precisionAt10: mean(bucket.precisions),
      recallAt10: mean(bucket.recalls),
      ndcgAt10: mean(bucket.ndcgs),
      catalogueCoverage: catalogueCoverage(
        bucket.recommendedIds,
        catalogueIds,
      ),
      intraListDiversity: mean(bucket.diversities),
      usersEvaluated: evaluated.length,
    };
  });
}

export function formatMetricsTable(results: readonly MethodMetrics[]): string {
  const header: string[] = [
    "method".padEnd(10),
    "precision@10",
    "recall@10",
    "ndcg@10",
    "coverage",
    "diversity",
  ];
  const lines: string[] = [header.join("  ")];
  for (const result of results) {
    lines.push(
      [
        result.method.padEnd(10),
        result.precisionAt10.toFixed(4).padStart(12),
        result.recallAt10.toFixed(4).padStart(9),
        result.ndcgAt10.toFixed(4).padStart(7),
        result.catalogueCoverage.toFixed(4).padStart(8),
        result.intraListDiversity.toFixed(4).padStart(9),
      ].join("  "),
    );
  }
  return lines.join("\n");
}

export function formatMetricsCsv(results: readonly MethodMetrics[]): string {
  const lines: string[] = [
    "method,precision_at_10,recall_at_10,ndcg_at_10,catalogue_coverage,intra_list_diversity,users_evaluated",
  ];
  for (const result of results) {
    lines.push(
      [
        result.method,
        result.precisionAt10.toFixed(6),
        result.recallAt10.toFixed(6),
        result.ndcgAt10.toFixed(6),
        result.catalogueCoverage.toFixed(6),
        result.intraListDiversity.toFixed(6),
        String(result.usersEvaluated),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
