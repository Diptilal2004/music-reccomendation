import { describe, expect, it } from "vitest";

import type { TrackIndex, TrackVectorEntry } from "./features.js";
import {
  catalogueCoverage,
  intraListDiversity,
  ndcgAtK,
  precisionAtK,
  recallAtK,
} from "./metrics.js";

function entry(
  trackId: string,
  vector: readonly number[],
  genres: readonly string[],
): TrackVectorEntry {
  return {
    trackId,
    name: trackId,
    artists: [trackId],
    genres,
    popularity: 50,
    valence: 0,
    energy: 0,
    vector,
  };
}

const INDEX: TrackIndex = (() => {
  const entries: TrackVectorEntry[] = [
    entry("a", [1, 0], ["pop"]),
    entry("b", [1, 0], ["pop"]),
    entry("c", [0, 1], ["jazz"]),
    // Opposite audio vector + disjoint genres vs "a": raw
    // similarity is -0.7, so dissimilarity clamps to 1.
    entry("d", [-1, 0], ["jazz"]),
  ];
  return {
    entries,
    byId: new Map(entries.map((item: TrackVectorEntry) => [item.trackId, item] as const)),
  };
})();

describe("precisionAtK / recallAtK", () => {
  const recommended: string[] = ["a", "b", "c"];
  const relevant: Set<string> = new Set(["b", "c", "d", "e"]);

  it("computes hits / k and hits / total relevant", () => {
    // Top-2 of [a,b,c] contains one relevant item (b).
    expect(precisionAtK(recommended, relevant, 2)).toBeCloseTo(1 / 2);
    expect(recallAtK(recommended, relevant, 2)).toBeCloseTo(1 / 4);
    // Top-10 (default denominator k) contains two relevant items.
    expect(precisionAtK(recommended, relevant)).toBeCloseTo(2 / 10);
    expect(recallAtK(recommended, relevant)).toBeCloseTo(2 / 4);
  });

  it("returns 0 recall when nothing is relevant", () => {
    expect(recallAtK(recommended, new Set<string>(), 10)).toBe(0);
    expect(precisionAtK(recommended, new Set<string>(), 10)).toBe(0);
  });

  it("rejects k < 1", () => {
    expect(() => precisionAtK(recommended, relevant, 0)).toThrow(RangeError);
    expect(() => ndcgAtK(recommended, relevant, 0)).toThrow(RangeError);
  });
});

describe("ndcgAtK", () => {
  it("matches the hand-calculated binary NDCG", () => {
    const recommended: string[] = ["a", "b", "c", "d"];
    const relevant: Set<string> = new Set(["b", "d", "e", "f"]);

    // Hits at ranks 2 and 4:
    // DCG  = 1/log2(3) + 1/log2(5)
    // IDCG = 1/log2(2) + 1/log2(3) + 1/log2(4) + 1/log2(5)
    const expected: number =
      (1 / Math.log2(3) + 1 / Math.log2(5)) /
      (1 + 1 / Math.log2(3) + 1 / Math.log2(4) + 1 / Math.log2(5));
    expect(ndcgAtK(recommended, relevant, 4)).toBeCloseTo(expected);
  });

  it("scores a perfect ranking as 1 and no hits as 0", () => {
    const relevant: Set<string> = new Set(["b", "d"]);
    expect(ndcgAtK(["b", "d", "a"], relevant, 3)).toBeCloseTo(1);
    expect(ndcgAtK(["a", "c"], relevant, 2)).toBe(0);
    expect(ndcgAtK(["a"], new Set<string>(), 10)).toBe(0);
  });
});

describe("catalogueCoverage", () => {
  it("counts distinct catalogue tracks recommended at least once", () => {
    const catalogue: Set<string> = new Set(["a", "b", "c", "d"]);
    expect(catalogueCoverage(["a", "b", "a", "x"], catalogue)).toBeCloseTo(2 / 4);
    expect(catalogueCoverage([], catalogue)).toBe(0);
    expect(catalogueCoverage(["a"], new Set<string>())).toBe(0);
  });
});

describe("intraListDiversity", () => {
  it("averages pairwise 1 - similarity over the list", () => {
    // a~b identical (similarity 1 -> diversity 0);
    // a~c and b~c orthogonal with disjoint genres (diversity 1 each).
    expect(intraListDiversity(["a", "b", "c"], INDEX)).toBeCloseTo(2 / 3);
    expect(intraListDiversity(["a", "b"], INDEX)).toBeCloseTo(0);
    expect(intraListDiversity(["a", "d"], INDEX)).toBeCloseTo(1);
  });

  it("returns 0 for lists shorter than 2", () => {
    expect(intraListDiversity(["a"], INDEX)).toBe(0);
    expect(intraListDiversity([], INDEX)).toBe(0);
  });
});
