import { describe, expect, it } from "vitest";

import type { TrackIndex, TrackVectorEntry } from "./features.js";
import type { UserProfile } from "./profile.js";
import { contentRecommend, similarTracks } from "./recommend.js";

function vector9(first: number, second: number): number[] {
  return [first, second, 0, 0, 0, 0, 0, 0, 0];
}

function entry(
  trackId: string,
  vector: readonly number[],
  genres: readonly string[],
  popularity: number,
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

function makeIndex(entries: TrackVectorEntry[]): TrackIndex {
  return {
    entries,
    byId: new Map(entries.map((item) => [item.trackId, item] as const)),
  };
}

const INDEX: TrackIndex = makeIndex([
  entry("seen", vector9(1, 0), ["pop"], 100),
  entry("best", vector9(1, 0), ["pop"], 10),
  entry("audio-only", vector9(1, 0), ["jazz"], 90),
  entry("genre-only", vector9(0, 1), ["pop"], 90),
  entry("none", vector9(0, 1), ["jazz"], 90),
]);

const PROFILE: UserProfile = {
  vector: vector9(1, 0),
  genres: ["pop"],
  seenTrackIds: ["seen"],
};

describe("contentRecommend", () => {
  it("ranks by hybrid score and excludes already-seen tracks", () => {
    const recommendations = contentRecommend(INDEX, PROFILE, 10);

    expect(recommendations.map((item) => item.trackId)).toEqual([
      "best",
      "audio-only",
      "genre-only",
      "none",
    ]);
    expect(recommendations[0]?.score).toBeCloseTo(1);
    expect(recommendations[1]?.score).toBeCloseTo(0.7);
    expect(recommendations[2]?.score).toBeCloseTo(0.3);
    expect(recommendations[3]?.score).toBeCloseTo(0);
  });

  it("respects k and returns [] for k = 0", () => {
    expect(contentRecommend(INDEX, PROFILE, 2).map((item) => item.trackId)).toEqual([
      "best",
      "audio-only",
    ]);
    expect(contentRecommend(INDEX, PROFILE, 0)).toEqual([]);
  });

  it("breaks score ties by popularity, then track id", () => {
    const tieIndex: TrackIndex = makeIndex([
      entry("b-track", vector9(1, 0), ["pop"], 50),
      entry("a-track", vector9(1, 0), ["pop"], 50),
      entry("popular", vector9(1, 0), ["pop"], 99),
    ]);

    const recommendations = contentRecommend(tieIndex, PROFILE, 10);
    expect(recommendations.map((item) => item.trackId)).toEqual([
      "popular",
      "a-track",
      "b-track",
    ]);
  });

  it("rejects negative or fractional k", () => {
    expect(() => contentRecommend(INDEX, PROFILE, -1)).toThrow(RangeError);
    expect(() => contentRecommend(INDEX, PROFILE, 1.5)).toThrow(RangeError);
  });
});

describe("similarTracks", () => {
  it("ranks hybrid-similar tracks and excludes the source track", () => {
    const similar = similarTracks(INDEX, "best", 10);

    expect(similar).not.toBeNull();
    expect(similar?.map((item) => item.trackId)).toEqual([
      "seen",
      "audio-only",
      "genre-only",
      "none",
    ]);
    expect(similar?.[0]?.score).toBeCloseTo(1);
  });

  it("returns null for an unknown track id", () => {
    expect(similarTracks(INDEX, "missing", 5)).toBeNull();
  });

  it("treats a favourite-genre profile as genre-only ranking (new user)", () => {
    const newUserProfile: UserProfile = {
      vector: vector9(0, 0),
      genres: ["jazz"],
      seenTrackIds: [],
    };

    const recommendations = contentRecommend(INDEX, newUserProfile, 10);
    // Zero audio vector => cosine 0 for all; jazz tracks score 0.3
    // and tie-break on popularity (90), then id.
    expect(recommendations.map((item) => item.trackId)).toEqual([
      "audio-only",
      "none",
      "seen",
      "genre-only",
      "best",
    ]);
    expect(recommendations[0]?.score).toBeCloseTo(0.3);
    expect(recommendations[2]?.score).toBeCloseTo(0);
  });
});
