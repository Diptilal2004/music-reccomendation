import { describe, expect, it } from "vitest";

import type { CfNeighbor } from "./collaborative.js";
import type { TrackIndex, TrackVectorEntry } from "./features.js";
import { matchesMood } from "./mood.js";
import type { ProfileInteraction, UserProfile } from "./profile.js";
import {
  computeHybridWeights,
  hybridRecommend,
  itemCFRecommend,
  minMaxNormalizeScores,
  mmrRerank,
  popularityRecommend,
  type Recommendation,
} from "./recommendations.js";

function vector9(first: number, second: number): number[] {
  return [first, second, 0, 0, 0, 0, 0, 0, 0];
}

interface EntryOptions {
  name?: string;
  artists?: readonly string[];
  valence?: number;
  energy?: number;
}

function entry(
  trackId: string,
  vector: readonly number[],
  genres: readonly string[],
  popularity: number,
  options: EntryOptions = {},
): TrackVectorEntry {
  return {
    trackId,
    name: options.name ?? trackId,
    artists: options.artists ?? [trackId],
    genres,
    popularity,
    valence: options.valence ?? 0,
    energy: options.energy ?? 0,
    vector,
  };
}

function makeIndex(entries: TrackVectorEntry[]): TrackIndex {
  return {
    entries,
    byId: new Map(entries.map((item) => [item.trackId, item] as const)),
  };
}

describe("matchesMood", () => {
  it("maps moods onto valence and energy thresholds", () => {
    expect(matchesMood({ valence: 0.9, energy: 0.1 }, "happy")).toBe(true);
    expect(matchesMood({ valence: 0.4, energy: 0.9 }, "happy")).toBe(false);
    expect(matchesMood({ valence: 0.4, energy: 0.9 }, "sad")).toBe(true);
    expect(matchesMood({ valence: 0.1, energy: 0.9 }, "energetic")).toBe(true);
    expect(matchesMood({ valence: 0.9, energy: 0.6 }, "energetic")).toBe(false);
    expect(matchesMood({ valence: 0.1, energy: 0.4 }, "chill")).toBe(true);
    expect(matchesMood({ valence: 0.1, energy: 0.5 }, "chill")).toBe(false);
  });
});

describe("minMaxNormalizeScores", () => {
  it("scales the range onto [0, 1]", () => {
    const normalized: Map<string, number> = minMaxNormalizeScores(
      new Map([
        ["a", 10],
        ["b", 20],
        ["c", 30],
      ]),
    );
    expect(normalized.get("a")).toBe(0);
    expect(normalized.get("b")).toBeCloseTo(0.5);
    expect(normalized.get("c")).toBe(1);
  });

  it("maps a constant list to zeros and handles empty input", () => {
    const normalized: Map<string, number> = minMaxNormalizeScores(
      new Map([
        ["a", 5],
        ["b", 5],
      ]),
    );
    expect(normalized.get("a")).toBe(0);
    expect(normalized.get("b")).toBe(0);
    expect(minMaxNormalizeScores(new Map()).size).toBe(0);
  });
});

describe("computeHybridWeights", () => {
  it("gives a brand-new user no CF weight", () => {
    expect(computeHybridWeights(0)).toEqual({
      cfWeight: 0,
      popWeight: 0.1,
      contentWeight: 0.9,
    });
  });

  it("shifts weight from content to CF as positive history grows", () => {
    const ten: ReturnType<typeof computeHybridWeights> =
      computeHybridWeights(10);
    expect(ten.cfWeight).toBeCloseTo(0.3);
    expect(ten.contentWeight).toBeCloseTo(0.6);
    expect(ten.popWeight).toBeCloseTo(0.1);

    const many: ReturnType<typeof computeHybridWeights> =
      computeHybridWeights(90);
    expect(many.cfWeight).toBeCloseTo(0.54);
    expect(many.contentWeight).toBeCloseTo(0.36);
    expect(
      many.cfWeight + many.popWeight + many.contentWeight,
    ).toBeCloseTo(1);
  });

  it("rejects negative or fractional counts", () => {
    expect(() => computeHybridWeights(-1)).toThrow(RangeError);
    expect(() => computeHybridWeights(2.5)).toThrow(RangeError);
  });
});

describe("mmrRerank", () => {
  it("diversifies near-duplicate top results (lambda=0.7)", () => {
    const index: TrackIndex = makeIndex([
      entry("a", vector9(1, 0), ["pop"], 50, { artists: ["Artist A"] }),
      entry("b", vector9(1, 0), ["pop"], 50, { artists: ["Artist B"] }),
      entry("c", vector9(0, 1), ["jazz"], 50, { artists: ["Artist C"] }),
    ]);
    const candidates: Recommendation[] = [
      { trackId: "a", score: 1, reason: "r" },
      { trackId: "b", score: 0.85, reason: "r" },
      { trackId: "c", score: 0.8, reason: "r" },
    ];

    const reranked: Recommendation[] = mmrRerank(candidates, index, { k: 3 });
    // b is almost identical to a, so c is promoted ahead of it.
    expect(reranked.map((item: Recommendation) => item.trackId)).toEqual([
      "a",
      "c",
      "b",
    ]);

    const pureRelevance: Recommendation[] = mmrRerank(candidates, index, {
      k: 3,
      lambda: 1,
    });
    expect(pureRelevance.map((item: Recommendation) => item.trackId)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("caps results at 2 tracks per artist", () => {
    // Distinct orthonormal vectors/genres => all similarities 0.
    const cappedIndex: TrackIndex = makeIndex([
      entry("a1", vector9(1, 0), ["g1"], 50, { artists: ["Same Artist"] }),
      entry("a2", vector9(0, 1), ["g2"], 50, { artists: ["Same Artist"] }),
      entry("a3", [0, 0, 1, 0, 0, 0, 0, 0, 0], ["g3"], 50, {
        artists: ["Same Artist"],
      }),
      entry("b1", [0, 0, 0, 1, 0, 0, 0, 0, 0], ["g4"], 50, {
        artists: ["Other Artist"],
      }),
    ]);

    const candidates: Recommendation[] = [
      { trackId: "a1", score: 0.9, reason: "r" },
      { trackId: "a2", score: 0.8, reason: "r" },
      { trackId: "a3", score: 0.7, reason: "r" },
      { trackId: "b1", score: 0.6, reason: "r" },
    ];

    const reranked: Recommendation[] = mmrRerank(candidates, cappedIndex, {
      k: 3,
    });
    expect(reranked.map((item: Recommendation) => item.trackId)).toEqual([
      "a1",
      "a2",
      "b1",
    ]);
  });

  it("expands beyond the first pool slice when the artist cap starves it", () => {
    const index: TrackIndex = makeIndex([
      entry("a1", vector9(1, 0), ["g1"], 50, { artists: ["Same Artist"] }),
      entry("a2", vector9(0, 1), ["g2"], 50, { artists: ["Same Artist"] }),
      entry("a3", [0, 0, 1, 0, 0, 0, 0, 0, 0], ["g3"], 50, {
        artists: ["Same Artist"],
      }),
      entry("a4", [0, 0, 0, 1, 0, 0, 0, 0, 0], ["g4"], 50, {
        artists: ["Same Artist"],
      }),
      entry("b1", [0, 0, 0, 0, 1, 0, 0, 0, 0], ["g5"], 50, {
        artists: ["Other Artist"],
      }),
    ]);
    const candidates: Recommendation[] = [
      { trackId: "a1", score: 0.9, reason: "r" },
      { trackId: "a2", score: 0.8, reason: "r" },
      { trackId: "a3", score: 0.7, reason: "r" },
      { trackId: "a4", score: 0.6, reason: "r" },
      { trackId: "b1", score: 0.5, reason: "r" },
    ];

    // Pool slices of 2: [a1,a2] fills the artist cap, [a3,a4] are
    // all capped out, [b1] in the third slice completes k=3.
    const reranked: Recommendation[] = mmrRerank(candidates, index, {
      k: 3,
      poolSize: 2,
    });
    expect(reranked.map((item: Recommendation) => item.trackId)).toEqual([
      "a1",
      "a2",
      "b1",
    ]);
  });
});

describe("popularityRecommend", () => {
  it("ranks by popularity, excludes seen, filters mood, caps per artist", () => {
    const index: TrackIndex = makeIndex([
      entry("seen", vector9(1, 0), ["pop"], 100),
      entry("p1", vector9(1, 0), ["pop"], 90, {
        artists: ["Artist A"],
        valence: 0.9,
      }),
      entry("p2", vector9(1, 0), ["rock"], 80, {
        artists: ["Artist A"],
        valence: 0.9,
      }),
      entry("p3", vector9(1, 0), ["jazz"], 70, {
        artists: ["Artist A"],
        valence: 0.9,
      }),
      entry("p4", vector9(1, 0), ["folk"], 60, {
        artists: ["Artist B"],
        valence: 0.1,
      }),
    ]);

    const happy: Recommendation[] = popularityRecommend(index, {
      k: 3,
      seenTrackIds: ["seen"],
      mood: "happy",
    });
    // p3 (3rd Artist A track) is capped out in favour of p4? No —
    // p4 is sad (valence 0.1), so happy results are just p1, p2.
    expect(happy.map((item: Recommendation) => item.trackId)).toEqual([
      "p1",
      "p2",
    ]);
    expect(happy[0]?.score).toBeCloseTo(0.9);
    expect(happy[0]?.reason).toBe("Popular right now");

    const all: Recommendation[] = popularityRecommend(index, {
      k: 3,
      seenTrackIds: ["seen"],
    });
    expect(all.map((item: Recommendation) => item.trackId)).toEqual([
      "p1",
      "p2",
      "p4",
    ]);
  });
});

describe("itemCFRecommend", () => {
  it("scores by summed neighbour similarity with a CF reason", () => {
    const index: TrackIndex = makeIndex([
      entry("seed", vector9(1, 0), ["pop"], 50, { name: "Seed Song" }),
      entry("b", vector9(0, 1), ["jazz"], 50, { name: "Song B" }),
      entry("c", vector9(0, 0), ["rock"], 50, { name: "Song C" }),
      entry("d", vector9(0, 0), ["folk"], 50, { name: "Song D" }),
    ]);
    const neighbors: Map<string, CfNeighbor[]> = new Map([
      [
        "seed",
        [
          { trackId: "b", similarity: 0.9 },
          { trackId: "d", similarity: 0.2 },
        ],
      ],
      [
        "b",
        [
          { trackId: "c", similarity: 0.8 },
          { trackId: "d", similarity: 0.1 },
        ],
      ],
    ]);

    const recommendations: Recommendation[] = itemCFRecommend(
      index,
      neighbors,
      ["seed", "b"],
      { k: 10 },
    );

    // b is already positively interacted with, so it is excluded.
    expect(recommendations.map((item: Recommendation) => item.trackId)).toEqual([
      "c",
      "d",
    ]);
    expect(recommendations[0]?.reason).toBe(
      "Listeners who liked Song B also liked this",
    );
    // d: 0.2 (via seed) + 0.1 (via b); strongest seed is Seed Song.
    expect(recommendations[1]?.score).toBeCloseTo(0.3);
    expect(recommendations[1]?.reason).toBe(
      "Listeners who liked Seed Song also liked this",
    );
  });

  it("returns nothing for a user with no positive history", () => {
    const index: TrackIndex = makeIndex([
      entry("a", vector9(1, 0), ["pop"], 50),
    ]);
    expect(itemCFRecommend(index, new Map(), [], { k: 5 })).toEqual([]);
  });
});

describe("hybridRecommend", () => {
  it("blends min-max scaled content/CF/popularity with n-based weights", () => {
    // Nine extra liked seed tracks (seed-2..seed-10) so n = 10 by
    // distinct latest-positive tracks, not by duplicate rows.
    const dummySeeds: TrackVectorEntry[] = Array.from(
      { length: 9 },
      (_unused: unknown, indexValue: number) =>
        entry(`seed-${String(indexValue + 2)}`, vector9(1, 0), ["pop"], 0, {
          name: `Seed Song ${String(indexValue + 2)}`,
          artists: [`Seed Artist ${String(indexValue + 2)}`],
        }),
    );
    const index: TrackIndex = makeIndex([
      entry("seed", vector9(1, 0), ["pop"], 0, {
        name: "Seed Song",
        artists: ["Seed Artist"],
      }),
      ...dummySeeds,
      entry("x", vector9(1, 0), ["pop"], 0, {
        name: "X Song",
        artists: ["X Artist"],
      }),
      entry("y", vector9(0, 1), ["jazz"], 100, {
        name: "Y Song",
        artists: ["Y Artist"],
      }),
      entry("z", vector9(0, 1), ["jazz"], 50, {
        name: "Z Song",
        artists: ["Z Artist"],
      }),
    ]);
    const seedIds: string[] = [
      "seed",
      ...dummySeeds.map((seed: TrackVectorEntry) => seed.trackId),
    ];
    const profile: UserProfile = {
      vector: vector9(1, 0),
      genres: ["pop"],
      seenTrackIds: seedIds,
    };
    // n = 10 distinct liked tracks => cfWeight 0.3, contentWeight 0.6.
    const interactions: ProfileInteraction[] = seedIds.map(
      (trackId: string) => ({ trackId, type: "LIKE" as const }),
    );
    const neighbors: Map<string, CfNeighbor[]> = new Map([
      ["seed", [{ trackId: "y", similarity: 1 }]],
    ]);

    const recommendations: Recommendation[] = hybridRecommend(
      index,
      profile,
      interactions,
      neighbors,
      { k: 10 },
    );

    expect(recommendations.map((item: Recommendation) => item.trackId)).toEqual([
      "x",
      "y",
      "z",
    ]);
    // x: 0.6*1 (content) = 0.6; y: 0.3*1 (CF) + 0.1*1 (pop) = 0.4;
    // z: 0.1*0.5 (pop) = 0.05.
    expect(recommendations[0]?.score).toBeCloseTo(0.6);
    expect(recommendations[1]?.score).toBeCloseTo(0.4);
    expect(recommendations[2]?.score).toBeCloseTo(0.05);
    expect(recommendations[0]?.reason).toBe("Similar to Seed Song");
    expect(recommendations[1]?.reason).toBe(
      "Listeners who liked Seed Song also liked this",
    );
    expect(recommendations[2]?.reason).toBe("Popular right now");
  });

  it("gives a brand-new user favourite-genre hybrid results", () => {
    const index: TrackIndex = makeIndex([
      entry("jazz-hit", vector9(0, 1), ["jazz"], 80, {
        name: "Jazz Hit",
        artists: ["J1"],
      }),
      entry("jazz-deep", vector9(0, 1), ["jazz"], 40, {
        name: "Jazz Deep",
        artists: ["J2"],
      }),
      entry("pop-hit", vector9(1, 0), ["pop"], 100, {
        name: "Pop Hit",
        artists: ["P1"],
      }),
    ]);
    const profile: UserProfile = {
      vector: vector9(0, 0),
      genres: ["jazz"],
      seenTrackIds: [],
    };

    const recommendations: Recommendation[] = hybridRecommend(
      index,
      profile,
      [],
      new Map(),
      { k: 10 },
    );

    expect(recommendations.map((item: Recommendation) => item.trackId)).toEqual([
      "jazz-hit",
      "jazz-deep",
      "pop-hit",
    ]);
    expect(recommendations[0]?.reason).toBe("Because you like jazz");
    expect(recommendations[2]?.reason).toBe("Popular right now");
    for (const recommendation of recommendations) {
      expect(recommendation.reason.length).toBeGreaterThan(0);
    }
  });
});
