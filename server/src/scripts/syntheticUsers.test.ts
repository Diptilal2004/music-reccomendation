import { describe, expect, it } from "vitest";

import {
  createSeededRandom,
  generateSyntheticUsers,
  type SyntheticTrackInput,
  type SyntheticUserData,
} from "./syntheticUsers.js";

function makeTracks(): SyntheticTrackInput[] {
  const tracks: SyntheticTrackInput[] = [];
  for (const genre of ["pop", "rock", "jazz", "folk"]) {
    for (let i = 0; i < 6; i += 1) {
      tracks.push({
        id: `${genre}-${i}`,
        genres: [genre],
        popularity: 100 - i * 10,
      });
    }
  }
  return tracks;
}

describe("createSeededRandom", () => {
  it("is deterministic for a given seed and differs across seeds", () => {
    const first: () => number = createSeededRandom(42);
    const second: () => number = createSeededRandom(42);
    const other: () => number = createSeededRandom(43);

    const firstValues: number[] = [first(), first(), first()];
    const secondValues: number[] = [second(), second(), second()];
    expect(firstValues).toEqual(secondValues);

    const otherValues: number[] = [other(), other(), other()];
    expect(otherValues).not.toEqual(firstValues);
    for (const value of firstValues) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe("generateSyntheticUsers", () => {
  const tracks: SyntheticTrackInput[] = makeTracks();
  const byId: Map<string, SyntheticTrackInput> = new Map(
    tracks.map((track: SyntheticTrackInput) => [track.id, track] as const),
  );

  it("creates users with 2-3 favourite genres and distinct interactions", () => {
    const users: SyntheticUserData[] = generateSyntheticUsers(tracks, {
      seed: 7,
      userCount: 3,
      minInteractions: 8,
      maxInteractions: 8,
      poolSize: 10,
      noiseRate: 0,
    });

    expect(users).toHaveLength(3);
    users.forEach((user: SyntheticUserData, index: number) => {
      expect(user.email).toBe(`synthetic-${index + 1}@example.com`);
      expect(user.isSynthetic).toBe(true);
      expect(user.favouriteGenres.length).toBeGreaterThanOrEqual(2);
      expect(user.favouriteGenres.length).toBeLessThanOrEqual(3);
      expect(new Set(user.favouriteGenres).size).toBe(
        user.favouriteGenres.length,
      );

      expect(user.interactions).toHaveLength(8);
      expect(
        new Set(user.interactions.map((item) => item.trackId)).size,
      ).toBe(8);

      // With no noise every track must match a favourite genre.
      for (const interaction of user.interactions) {
        const track: SyntheticTrackInput = byId.get(
          interaction.trackId,
        ) as SyntheticTrackInput;
        expect(
          track.genres.some((genre: string) =>
            user.favouriteGenres.includes(genre),
          ),
        ).toBe(true);
        expect(["PLAY", "LIKE", "DISLIKE", "SKIP"]).toContain(
          interaction.type,
        );
      }

      // Timestamps strictly increase.
      for (let i = 1; i < user.interactions.length; i += 1) {
        const previous: Date = (user.interactions[i - 1] as { createdAt: Date }).createdAt;
        const current: Date = (user.interactions[i] as { createdAt: Date }).createdAt;
        expect(current.getTime()).toBeGreaterThan(previous.getTime());
      }
    });
  });

  it("is deterministic for the same seed", () => {
    const options = { seed: 99, userCount: 2, noiseRate: 0.15 };
    const first: SyntheticUserData[] = generateSyntheticUsers(tracks, options);
    const second: SyntheticUserData[] = generateSyntheticUsers(tracks, options);
    expect(first).toEqual(second);
  });

  it("draws main interactions only from the 200 most popular genre tracks", () => {
    const popTracks: SyntheticTrackInput[] = Array.from(
      { length: 250 },
      (_unused: unknown, index: number) => ({
        id: `pop-${String(index).padStart(3, "0")}`,
        genres: ["pop"],
        popularity: 250 - index,
      }),
    );

    const users: SyntheticUserData[] = generateSyntheticUsers(popTracks, {
      seed: 3,
      userCount: 1,
      minInteractions: 20,
      maxInteractions: 20,
      noiseRate: 0,
    });
    const user: SyntheticUserData = users[0] as SyntheticUserData;
    expect(user.favouriteGenres).toEqual(["pop"]);

    const allowed: Set<string> = new Set(
      popTracks.slice(0, 200).map((track: SyntheticTrackInput) => track.id),
    );
    for (const interaction of user.interactions) {
      expect(allowed.has(interaction.trackId)).toBe(true);
    }
  });

  it("rejects an empty catalogue and invalid options", () => {
    expect(() => generateSyntheticUsers([], {})).toThrow(/empty/);
    expect(() =>
      generateSyntheticUsers(tracks, { noiseRate: 1.5 }),
    ).toThrow(RangeError);
    expect(() =>
      generateSyntheticUsers(tracks, { minInteractions: 10, maxInteractions: 5 }),
    ).toThrow(RangeError);
  });
});
