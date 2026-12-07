import { describe, expect, it } from "vitest";

import {
  buildTrackIndex,
  computeFeatureStats,
  cosineSimilarity,
  createTrackVector,
  jaccardSimilarity,
  trackSimilarity,
  type AudioFeatureKey,
  type RecommenderTrack,
  type TrackIndex,
  type TrackVectorEntry,
} from "./features.js";

function makeTrack(
  id: string,
  featureOverrides: Partial<Record<AudioFeatureKey, number>> = {},
  genres: readonly string[] = ["pop"],
  popularity = 50,
): RecommenderTrack {
  return {
    id,
    name: `Track ${id}`,
    artists: ["Artist A"],
    genres,
    popularity,
    danceability: 0,
    energy: 0,
    loudness: 0,
    speechiness: 0,
    acousticness: 0,
    instrumentalness: 0,
    liveness: 0,
    valence: 0,
    tempo: 0,
    ...featureOverrides,
  };
}

function makeEntry(
  trackId: string,
  vector: readonly number[],
  genres: readonly string[] = [],
  popularity = 50,
): TrackVectorEntry {
  return {
    trackId,
    name: trackId,
    artists: [trackId],
    genres,
    popularity,
    valence: 0,
    energy: 0,
    vector,
  };
}

describe("computeFeatureStats / createTrackVector", () => {
  it("z-score normalizes using population mean and standard deviation", () => {
    const tracks: RecommenderTrack[] = [
      makeTrack("a", { danceability: 0, energy: 0.6, tempo: 100 }),
      makeTrack("b", { danceability: 1, energy: 0.6, tempo: 100 }),
      makeTrack("c", { danceability: 2, energy: 0.6, tempo: 100 }),
    ];

    const stats = computeFeatureStats(tracks);
    // danceability is FEATURE_KEYS[0]; tempo is FEATURE_KEYS[8].
    expect(stats.means[0]).toBeCloseTo(1);
    expect(stats.standardDeviations[0]).toBeCloseTo(Math.sqrt(2 / 3));
    // Constant features: deviation falls back to 1, with no float
    // residue from averaging identical values like 0.6.
    expect(stats.standardDeviations[1]).toBe(1);
    expect(stats.standardDeviations[8]).toBe(1);
    expect(createTrackVector(tracks[0] as RecommenderTrack, stats)[1]).toBe(0);

    expect(createTrackVector(tracks[0] as RecommenderTrack, stats)[0]).toBeCloseTo(
      -1.224744871,
    );
    expect(createTrackVector(tracks[1] as RecommenderTrack, stats)[0]).toBeCloseTo(0);
    expect(createTrackVector(tracks[2] as RecommenderTrack, stats)[8]).toBeCloseTo(0);
  });

  it("normalizes a single track to the zero vector", () => {
    const track: RecommenderTrack = makeTrack("only", { energy: 0.9 });
    const stats = computeFeatureStats([track]);
    expect(createTrackVector(track, stats)).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
  });
});

describe("buildTrackIndex", () => {
  it("creates one entry per track with normalized genres", () => {
    const index: TrackIndex = buildTrackIndex([
      makeTrack("a", {}, ["Pop", "pop", " rock "]),
      makeTrack("b", {}, ["jazz"]),
    ]);

    expect(index.entries).toHaveLength(2);
    expect(index.byId.get("a")?.genres).toEqual(["Pop", "rock"]);
    expect(index.byId.get("a")?.vector).toHaveLength(9);
  });

  it("keeps the last row when a track id repeats", () => {
    const index: TrackIndex = buildTrackIndex([
      makeTrack("a", {}, ["pop"], 10),
      makeTrack("a", {}, ["rock"], 90),
    ]);

    expect(index.entries).toHaveLength(1);
    expect(index.byId.get("a")?.popularity).toBe(90);
  });
});

describe("cosineSimilarity", () => {
  it("scores identical, opposite, and orthogonal vectors", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([3, 4], [4, 3])).toBeCloseTo(24 / 25);
  });

  it("scores a zero vector as 0 and rejects length mismatches", () => {
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
    expect(() => cosineSimilarity([1], [1, 0])).toThrow(/length mismatch/);
  });
});

describe("jaccardSimilarity", () => {
  it("computes genre overlap case-insensitively", () => {
    expect(jaccardSimilarity(["pop", "Rock"], ["rock", "jazz"])).toBeCloseTo(1 / 3);
    expect(jaccardSimilarity(["pop"], ["pop"])).toBe(1);
    expect(jaccardSimilarity(["pop"], ["rock"])).toBe(0);
  });

  it("scores two genre-less tracks as 0", () => {
    expect(jaccardSimilarity([], [])).toBe(0);
  });
});

describe("trackSimilarity", () => {
  it("combines audio cosine and genre Jaccard as 0.7 / 0.3", () => {
    const left: TrackVectorEntry = makeEntry("a", [1, 0], ["pop", "rock"]);
    const sameAudioHalfGenres: TrackVectorEntry = makeEntry("b", [1, 0], ["pop"]);
    const oppositeAudioSameGenres: TrackVectorEntry = makeEntry("c", [-1, 0], [
      "pop",
      "rock",
    ]);

    // 0.7 * 1 + 0.3 * (1/2)
    expect(trackSimilarity(left, sameAudioHalfGenres)).toBeCloseTo(0.85);
    // 0.7 * -1 + 0.3 * 1
    expect(trackSimilarity(left, oppositeAudioSameGenres)).toBeCloseTo(-0.4);
  });
});
