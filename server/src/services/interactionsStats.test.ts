import { describe, expect, it } from "vitest";

import { computeLikedStats } from "./interactions.js";

describe("computeLikedStats", () => {
  it("counts genres across liked tracks and averages energy/valence", () => {
    const stats = computeLikedStats([
      { genres: ["pop", "rock"], energy: 0.8, valence: 0.4 },
      { genres: ["pop"], energy: 0.4, valence: 0.8 },
      { genres: ["jazz", "pop"], energy: 0.6, valence: 0.6 },
    ]);

    expect(stats.topGenres).toEqual([
      { genre: "pop", count: 3 },
      { genre: "jazz", count: 1 },
      { genre: "rock", count: 1 },
    ]);
    expect(stats.averageEnergy).toBeCloseTo(0.6);
    expect(stats.averageValence).toBeCloseTo(0.6);
  });

  it("returns empty genres and null averages when nothing is liked", () => {
    expect(computeLikedStats([])).toEqual({
      topGenres: [],
      averageEnergy: null,
      averageValence: null,
    });
  });
});
