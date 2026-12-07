import { describe, expect, it } from "vitest";

import {
  buildDemoSeedPlan,
  type DemoInteraction,
  type DemoSeedPlan,
  type DemoTrackInput,
} from "./demoSeed.js";

function makeTracks(): DemoTrackInput[] {
  const tracks: DemoTrackInput[] = [];
  for (let i = 0; i < 15; i += 1) {
    tracks.push({
      id: `pop-${String(i).padStart(2, "0")}`,
      genres: ["pop"],
      popularity: 100 - i,
    });
  }
  for (let i = 0; i < 5; i += 1) {
    tracks.push({
      id: `rock-${i}`,
      genres: ["rock"],
      popularity: 90 - i * 10,
    });
    tracks.push({
      id: `other-${i}`,
      genres: ["metal"],
      popularity: 80 - i * 10,
    });
  }
  return tracks;
}

describe("buildDemoSeedPlan", () => {
  const plan: DemoSeedPlan = buildDemoSeedPlan(makeTracks(), {
    baseDate: new Date("2024-01-01T00:00:00.000Z"),
  });

  it("contains one admin and one regular demo user", () => {
    expect(plan.admin.email).toBe("admin@example.com");
    expect(plan.user.email).toBe("user@example.com");
    expect(plan.user.favouriteGenres).toContain("pop");
    expect(plan.user.favouriteGenres.length).toBeLessThanOrEqual(3);
  });

  it("builds a positive history from favourite-genre tracks", () => {
    const positives: DemoInteraction[] = plan.user.interactions.filter(
      (interaction: DemoInteraction) =>
        interaction.type === "LIKE" || interaction.type === "PLAY",
    );
    expect(positives).toHaveLength(12);
    const byId: Map<string, DemoTrackInput> = new Map(
      makeTracks().map((track: DemoTrackInput) => [track.id, track] as const),
    );
    for (const interaction of positives) {
      const track: DemoTrackInput = byId.get(
        interaction.trackId,
      ) as DemoTrackInput;
      expect(
        track.genres.some((genre: string) =>
          plan.user.favouriteGenres.includes(genre),
        ),
      ).toBe(true);
    }
    expect(positives[0]?.type).toBe("LIKE");
    expect(positives[1]?.type).toBe("PLAY");
  });

  it("adds SKIP/DISLIKE contrast tracks and increasing timestamps", () => {
    const negatives: DemoInteraction[] = plan.user.interactions.filter(
      (interaction: DemoInteraction) =>
        interaction.type === "SKIP" || interaction.type === "DISLIKE",
    );
    expect(negatives.map((item: DemoInteraction) => item.type)).toEqual([
      "SKIP",
      "DISLIKE",
    ]);

    for (let i = 1; i < plan.user.interactions.length; i += 1) {
      const previous: Date = (
        plan.user.interactions[i - 1] as DemoInteraction
      ).createdAt;
      const current: Date = (plan.user.interactions[i] as DemoInteraction)
        .createdAt;
      expect(current.getTime()).toBeGreaterThan(previous.getTime());
    }
  });

  it("puts the first positive tracks into the starter playlist", () => {
    const positives: DemoInteraction[] = plan.user.interactions.filter(
      (interaction: DemoInteraction) =>
        interaction.type === "LIKE" || interaction.type === "PLAY",
    );
    expect(plan.user.playlist.trackIds).toEqual(
      positives.slice(0, 5).map((item: DemoInteraction) => item.trackId),
    );
  });

  it("rejects an empty catalogue", () => {
    expect(() => buildDemoSeedPlan([])).toThrow(/empty/);
  });
});
