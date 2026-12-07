import { describe, expect, it } from "vitest";

import type {
  TrackIndex,
  TrackVectorEntry,
} from "../recommender/index.js";
import {
  evaluateUsers,
  formatMetricsCsv,
  formatMetricsTable,
  randomRecommend,
  splitUserInteractions,
  type EvaluationUserInput,
  type MethodMetrics,
  type TimestampedInteraction,
} from "./evaluation.js";
import { createSeededRandom } from "./syntheticUsers.js";

function atDay(day: number): Date {
  return new Date(Date.UTC(2024, 0, day));
}

function interaction(
  trackId: string,
  type: TimestampedInteraction["type"],
  day: number,
): TimestampedInteraction {
  return { trackId, type, createdAt: atDay(day) };
}

function syncEntry(
  trackId: string,
  vector: readonly number[],
  genres: readonly string[],
  popularity: number,
  name: string,
): TrackVectorEntry {
  return {
    trackId,
    name,
    artists: [`Artist ${trackId}`],
    genres,
    popularity,
    valence: 0.5,
    energy: 0.5,
    vector,
  };
}

describe("splitUserInteractions", () => {
  it("holds out only the latest positive interactions", () => {
    const interactions: TimestampedInteraction[] = [
      interaction("p4", "PLAY", 5),
      interaction("n1", "SKIP", 1),
      interaction("p1", "LIKE", 2),
      interaction("p5", "LIKE", 6),
      interaction("p2", "PLAY", 3),
      interaction("p3", "LIKE", 4),
      interaction("n2", "DISLIKE", 7),
    ];

    const split = splitUserInteractions(interactions);

    // 5 positives -> latest 20% rounds to 1 held out (p5);
    // negatives at any time stay in training.
    expect(split.testTrackIds).toEqual(["p5"]);
    expect(split.trainInteractions.map((item) => item.trackId)).toEqual([
      "n1",
      "p1",
      "p2",
      "p3",
      "p4",
      "n2",
    ]);
  });

  it("holds out the latest 2 of 10 positives", () => {
    const interactions: TimestampedInteraction[] = Array.from(
      { length: 10 },
      (_unused: unknown, index: number) =>
        interaction(`p${index + 1}`, "PLAY", index + 1),
    );

    const split = splitUserInteractions(interactions);
    expect(split.testTrackIds).toEqual(["p9", "p10"]);
    expect(split.trainInteractions).toHaveLength(8);
  });

  it("returns an empty test set when there are no positives", () => {
    const split = splitUserInteractions([
      interaction("n1", "SKIP", 1),
      interaction("n2", "DISLIKE", 2),
    ]);
    expect(split.testTrackIds).toEqual([]);
    expect(split.trainInteractions).toHaveLength(2);
  });
});

describe("randomRecommend", () => {
  it("is deterministic per seed and excludes seen tracks", () => {
    const entries: TrackVectorEntry[] = ["a", "b", "c", "d", "e"].map(
      (id: string) => syncEntry(id, [1, 0], ["pop"], 50, id),
    );
    const index: TrackIndex = {
      entries,
      byId: new Map(entries.map((item) => [item.trackId, item] as const)),
    };

    const first: string[] = randomRecommend(
      index,
      ["a"],
      2,
      createSeededRandom(42),
    );
    const second: string[] = randomRecommend(
      index,
      ["a"],
      2,
      createSeededRandom(42),
    );

    expect(first).toEqual(second);
    expect(first).toHaveLength(2);
    expect(new Set(first).size).toBe(2);
    expect(first).not.toContain("a");
  });
});

describe("evaluateUsers", () => {
  function buildIndex(): TrackIndex {
    const entries: TrackVectorEntry[] = [
      syncEntry("seed", [1, 0, 0, 0, 0, 0, 0, 0, 0], ["pop"], 10, "Seed"),
      syncEntry("seed2", [1, 0, 0, 0, 0, 0, 0, 0, 0], ["pop"], 10, "Seed Two"),
      syncEntry("hit", [1, 0, 0, 0, 0, 0, 0, 0, 0], ["pop"], 100, "Hit"),
      syncEntry("other", [0, 1, 0, 0, 0, 0, 0, 0, 0], ["rock"], 0, "Other"),
      ...Array.from({ length: 5 }, (_unused: unknown, index: number) =>
        syncEntry(
          `filler-${index}`,
          [0, 0, 1, 0, 0, 0, 0, 0, 0],
          ["jazz"],
          10 * index,
          `Filler ${index}`,
        ),
      ),
    ];
    return {
      entries,
      byId: new Map(entries.map((item) => [item.trackId, item] as const)),
    };
  }

  it("evaluates all five methods on the temporal holdout without leakage", () => {
    const index: TrackIndex = buildIndex();
    const users: EvaluationUserInput[] = [
      {
        userId: "u1",
        favouriteGenres: ["pop"],
        interactions: [
          interaction("seed", "LIKE", 1),
          interaction("seed2", "LIKE", 2),
          interaction("hit", "PLAY", 3),
        ],
      },
      {
        userId: "u2",
        favouriteGenres: ["pop"],
        interactions: [
          interaction("seed", "LIKE", 1),
          interaction("hit", "PLAY", 2),
          interaction("seed2", "LIKE", 3),
          interaction("other", "PLAY", 4),
        ],
      },
    ];

    const results: MethodMetrics[] = evaluateUsers(index, users, {
      randomSeed: 42,
    });

    expect(results.map((result: MethodMetrics) => result.method)).toEqual([
      "random",
      "popular",
      "content",
      "cf",
      "hybrid",
    ]);
    for (const result of results) {
      expect(result.usersEvaluated).toBe(2);
      expect(result.precisionAt10).toBeGreaterThanOrEqual(0);
      expect(result.precisionAt10).toBeLessThanOrEqual(0.1);
      expect(result.recallAt10).toBeGreaterThanOrEqual(0);
      expect(result.catalogueCoverage).toBeGreaterThan(0);
      expect(result.intraListDiversity).toBeGreaterThanOrEqual(0);
    }

    const byMethod: Map<string, MethodMetrics> = new Map(
      results.map((result: MethodMetrics) => [result.method, result] as const),
    );
    // Popular: "hit" (popularity 100) is recommended to u1 whose
    // held-out item is "hit" -> precision 1/10 for u1, and u2's
    // held-out "other" is in the small catalogue top-10 too.
    expect(byMethod.get("popular")?.precisionAt10).toBeCloseTo(0.1);
    // CF: u1 reaches "hit" via u2's training interactions; u2 has
    // no CF neighbours for "other" -> precision halves.
    expect(byMethod.get("cf")?.precisionAt10).toBeCloseTo(0.05);
  });

  it("formats a table and CSV report", () => {
    const results: MethodMetrics[] = [
      {
        method: "hybrid",
        precisionAt10: 0.1,
        recallAt10: 0.5,
        ndcgAt10: 0.25,
        catalogueCoverage: 0.75,
        intraListDiversity: 0.8,
        usersEvaluated: 300,
      },
    ];

    const table: string = formatMetricsTable(results);
    expect(table).toContain("precision@10");
    expect(table).toContain("hybrid");

    const csv: string = formatMetricsCsv(results);
    const lines: string[] = csv.trim().split("\n");
    expect(lines[0]).toBe(
      "method,precision_at_10,recall_at_10,ndcg_at_10,catalogue_coverage,intra_list_diversity,users_evaluated",
    );
    expect(lines[1]?.split(",")).toHaveLength(7);
    expect(lines[1]).toContain("hybrid");
  });
});
