import { describe, expect, it } from "vitest";

import {
  buildItemCfNeighbors,
  CF_MAX_NEIGHBORS,
  type CfNeighbor,
  type PositiveInteraction,
} from "./collaborative.js";

function pair(userId: string, trackId: string): PositiveInteraction {
  return { userId, trackId };
}

describe("buildItemCfNeighbors", () => {
  const interactions: PositiveInteraction[] = [
    pair("u1", "A"),
    pair("u1", "B"),
    pair("u1", "A"), // duplicate within a user: still binary
    pair("u2", "A"),
    pair("u2", "B"),
    pair("u2", "C"),
    pair("u3", "A"),
    pair("u4", "B"),
    pair("u4", "C"),
  ];

  it("computes binary cosine similarity from co-occurrence", () => {
    const neighbors: Map<string, CfNeighbor[]> =
      buildItemCfNeighbors(interactions);

    // Counts: A=3 (u1,u2,u3), B=3 (u1,u2,u4), C=2 (u2,u4).
    // AB co-occur twice, AC once, BC twice.
    const aNeighbors: CfNeighbor[] = neighbors.get("A") as CfNeighbor[];
    expect(aNeighbors.map((n: CfNeighbor) => n.trackId)).toEqual(["B", "C"]);
    expect(aNeighbors[0]?.similarity).toBeCloseTo(2 / 3);
    expect(aNeighbors[1]?.similarity).toBeCloseTo(1 / Math.sqrt(6));

    const bNeighbors: CfNeighbor[] = neighbors.get("B") as CfNeighbor[];
    expect(bNeighbors.map((n: CfNeighbor) => n.trackId)).toEqual(["C", "A"]);
    expect(bNeighbors[0]?.similarity).toBeCloseTo(2 / Math.sqrt(6));
  });

  it("keeps only the top N neighbours per track", () => {
    const many: PositiveInteraction[] = Array.from(
      { length: 55 },
      (_unused: unknown, index: number) =>
        pair("u1", `t${String(index).padStart(3, "0")}`),
    );

    const neighbors: Map<string, CfNeighbor[]> = buildItemCfNeighbors(many);
    const t0Neighbors: CfNeighbor[] = neighbors.get("t000") as CfNeighbor[];

    expect(CF_MAX_NEIGHBORS).toBe(50);
    expect(t0Neighbors).toHaveLength(50);
    expect(t0Neighbors[0]?.trackId).toBe("t001");
    expect(t0Neighbors[49]?.trackId).toBe("t050");
  });

  it("honours a custom neighbour limit and rejects invalid ones", () => {
    const neighbors: Map<string, CfNeighbor[]> = buildItemCfNeighbors(
      interactions,
      1,
    );
    expect(neighbors.get("A")).toHaveLength(1);

    expect(() => buildItemCfNeighbors(interactions, 0)).toThrow(RangeError);
  });

  it("returns an empty map when no track is shared between users", () => {
    const neighbors: Map<string, CfNeighbor[]> = buildItemCfNeighbors([
      pair("u1", "A"),
      pair("u2", "B"),
    ]);
    expect(neighbors.size).toBe(0);
  });
});
