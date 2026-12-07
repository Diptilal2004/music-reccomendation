import { describe, expect, it } from "vitest";

import type { TrackIndex, TrackVectorEntry } from "./features.js";
import {
  buildUserProfile,
  latestInteractionsByTrack,
  type UserProfile,
} from "./profile.js";

/** 9-d vector with the given first two components. */
function vector9(first: number, second: number): number[] {
  return [first, second, 0, 0, 0, 0, 0, 0, 0];
}

function makeIndex(entries: TrackVectorEntry[]): TrackIndex {
  return {
    entries,
    byId: new Map(entries.map((entry) => [entry.trackId, entry] as const)),
  };
}

function entry(
  trackId: string,
  vector: readonly number[],
  genres: readonly string[] = [],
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

const INDEX: TrackIndex = makeIndex([
  entry("liked", vector9(1, 0), ["pop"]),
  entry("played", vector9(0, 1), ["rock"]),
  entry("skipped", vector9(1, 0), ["metal"]),
  entry("disliked", vector9(0, 1), ["metal"]),
]);

describe("buildUserProfile", () => {
  it("averages positives (LIKE=3, PLAY=1) and subtracts 0.5 * negatives (SKIP=1, DISLIKE=3)", () => {
    const profile: UserProfile = buildUserProfile(
      {
        interactions: [
          { trackId: "liked", type: "LIKE" },
          { trackId: "played", type: "PLAY" },
          { trackId: "skipped", type: "SKIP" },
          { trackId: "disliked", type: "DISLIKE" },
        ],
        favouriteGenres: ["jazz"],
      },
      INDEX,
    );

    // Positive average: (3*[1,0] + 1*[0,1]) / 4 = [0.75, 0.25]
    // Negative average: (1*[1,0] + 3*[0,1]) / 4 = [0.25, 0.75]
    // Profile: [0.75 - 0.5*0.25, 0.25 - 0.5*0.75] = [0.625, -0.125]
    expect(profile.vector[0]).toBeCloseTo(0.625);
    expect(profile.vector[1]).toBeCloseTo(-0.125);
    expect(profile.vector).toHaveLength(9);

    // Positive-interaction genres, heaviest first.
    expect(profile.genres).toEqual(["pop", "rock"]);
    expect(profile.seenTrackIds).toEqual([
      "liked",
      "played",
      "skipped",
      "disliked",
    ]);
  });

  it("falls back to favourite genres and a zero vector for new users", () => {
    const profile: UserProfile = buildUserProfile(
      { interactions: [], favouriteGenres: ["jazz", "Soul"] },
      INDEX,
    );

    expect(profile.vector).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(profile.genres).toEqual(["jazz", "Soul"]);
    expect(profile.seenTrackIds).toEqual([]);
  });

  it("uses only negative history as a negative profile with favourite genres", () => {
    const profile: UserProfile = buildUserProfile(
      {
        interactions: [
          { trackId: "skipped", type: "SKIP" },
          { trackId: "disliked", type: "DISLIKE" },
        ],
        favouriteGenres: ["jazz"],
      },
      INDEX,
    );

    // -0.5 * negative average [0.25, 0.75]
    expect(profile.vector[0]).toBeCloseTo(-0.125);
    expect(profile.vector[1]).toBeCloseTo(-0.375);
    expect(profile.genres).toEqual(["jazz"]);
  });

  it("latest interaction wins: dislike-then-like counts purely as a like", () => {
    const profile: UserProfile = buildUserProfile(
      {
        interactions: [
          { trackId: "liked", type: "DISLIKE" },
          { trackId: "liked", type: "LIKE" },
        ],
        favouriteGenres: ["jazz"],
      },
      INDEX,
    );

    // Only the LIKE counts: profile is exactly the liked vector.
    expect(profile.vector[0]).toBeCloseTo(1);
    expect(profile.vector[1]).toBeCloseTo(0);
    expect(profile.genres).toEqual(["pop"]);
    expect(profile.seenTrackIds).toEqual(["liked"]);
  });

  it("latest interaction wins: like-then-dislike counts purely as a dislike", () => {
    const profile: UserProfile = buildUserProfile(
      {
        interactions: [
          { trackId: "liked", type: "LIKE" },
          { trackId: "liked", type: "DISLIKE" },
        ],
        favouriteGenres: ["jazz"],
      },
      INDEX,
    );

    // Only the DISLIKE counts: -0.5 * negated average, favourite
    // genres as the (positiveWeight = 0) genre fallback.
    expect(profile.vector[0]).toBeCloseTo(-0.5);
    expect(profile.vector[1]).toBeCloseTo(0);
    expect(profile.genres).toEqual(["jazz"]);
  });

  it("repeated likes of one track count once, not stacked", () => {
    const profile: UserProfile = buildUserProfile(
      {
        interactions: [
          { trackId: "liked", type: "LIKE" },
          { trackId: "liked", type: "LIKE" },
          { trackId: "played", type: "PLAY" },
        ],
      },
      INDEX,
    );

    // (3*[1,0] + 1*[0,1]) / 4, exactly as a single LIKE would give.
    expect(profile.vector[0]).toBeCloseTo(0.75);
    expect(profile.vector[1]).toBeCloseTo(0.25);
  });

  it("latestInteractionsByTrack keeps the last occurrence per track", () => {
    const latest = latestInteractionsByTrack([
      { trackId: "a", type: "LIKE" as const },
      { trackId: "b", type: "PLAY" as const },
      { trackId: "a", type: "DISLIKE" as const },
    ]);
    expect(latest).toEqual([
      { trackId: "a", type: "DISLIKE" },
      { trackId: "b", type: "PLAY" },
    ]);
  });

  it("ignores interactions for tracks missing from the index", () => {
    const profile: UserProfile = buildUserProfile(
      {
        interactions: [{ trackId: "ghost", type: "LIKE" }],
        favouriteGenres: ["blues"],
      },
      INDEX,
    );

    expect(profile.vector).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(profile.genres).toEqual(["blues"]);
    expect(profile.seenTrackIds).toEqual(["ghost"]);
  });
});
