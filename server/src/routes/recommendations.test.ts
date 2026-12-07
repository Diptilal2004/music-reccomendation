/**
 * Supertest integration tests for GET /api/recommendations.
 * Requires DATABASE_URL pointing at a migrated test database —
 * see the header of auth.test.ts. Skipped without one.
 */
import type { User } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { app } from "../app.js";
import { prisma } from "../lib/prisma.js";
import {
  refreshCfNeighbors,
  refreshTrackIndex,
} from "../services/recommendations.js";
import {
  createTrack,
  disconnectDatabase,
  hasTestDatabase,
  resetDatabase,
} from "../testDb.js";

const describeDb = hasTestDatabase ? describe : describe.skip;

interface RecommendationsBody {
  method: string;
  mood: string | null;
  recommendations: Array<{
    track: { id: string };
    score: number;
    reason: string;
  }>;
}

function recommendationIds(body: unknown): string[] {
  return (body as RecommendationsBody).recommendations.map(
    (item) => item.track.id,
  );
}

async function registerAgent(
  email: string,
): Promise<ReturnType<typeof request.agent>> {
  const agent: ReturnType<typeof request.agent> = request.agent(app);
  await agent
    .post("/api/auth/register")
    .send({ email, name: "Listener", password: "correct-password" })
    .expect(201);
  return agent;
}

describeDb("recommendation endpoints", () => {
  beforeEach(async () => {
    await resetDatabase();

    await createTrack({
      id: "t-seed",
      name: "Seed Song",
      artists: ["Seed Artist"],
      genres: ["pop"],
      popularity: 20,
      valence: 0.9,
      energy: 0.9,
    });
    await createTrack({
      id: "t-happy",
      name: "Happy Song",
      artists: ["Happy Artist"],
      genres: ["pop"],
      popularity: 90,
      valence: 0.95,
      energy: 0.4,
    });
    await createTrack({
      id: "t-chill",
      name: "Chill Song",
      artists: ["Chill Artist"],
      genres: ["jazz"],
      popularity: 80,
      valence: 0.6,
      energy: 0.2,
    });
    await createTrack({
      id: "t-sad",
      name: "Sad Song",
      artists: ["Sad Artist"],
      genres: ["pop"],
      popularity: 70,
      valence: 0.1,
      energy: 0.2,
    });
    await createTrack({
      id: "t-energetic",
      name: "Energy Song",
      artists: ["Energy Artist"],
      genres: ["rock"],
      popularity: 60,
      valence: 0.6,
      energy: 0.95,
    });

    // Another user who liked both the seed and the happy track:
    // this is what makes t-happy a CF neighbour of t-seed.
    const otherUser: User = await prisma.user.create({
      data: {
        email: "other@example.com",
        name: "Other Listener",
        passwordHash: "unused",
      },
    });
    await prisma.interaction.createMany({
      data: [
        { userId: otherUser.id, trackId: "t-seed", type: "LIKE" },
        { userId: otherUser.id, trackId: "t-happy", type: "LIKE" },
      ],
    });

    await refreshTrackIndex();
    await refreshCfNeighbors();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it("returns hybrid recommendations with reasons, excluding seen tracks", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "listener@example.com",
    );
    await agent
      .post("/api/interactions")
      .send({ trackId: "t-seed", type: "LIKE" })
      .expect(201);

    const response = await agent.get("/api/recommendations").expect(200);

    const body: unknown = response.body;
    expect(body).toMatchObject({ method: "hybrid", mood: null });
    const ids: string[] = recommendationIds(body);
    expect(ids).not.toContain("t-seed");
    expect(new Set(ids)).toEqual(
      new Set(["t-happy", "t-chill", "t-sad", "t-energetic"]),
    );
    expect(ids[0]).toBe("t-happy");

    const recommendations = (body as RecommendationsBody).recommendations;
    for (const recommendation of recommendations) {
      expect(recommendation.reason.length).toBeGreaterThan(0);
    }
    expect(recommendations[0]?.reason).toContain("Seed Song");
  });

  it("returns CF recommendations with listener-based reasons", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "cf-listener@example.com",
    );
    await agent
      .post("/api/interactions")
      .send({ trackId: "t-seed", type: "PLAY" })
      .expect(201);

    const response = await agent
      .get("/api/recommendations?method=cf")
      .expect(200);

    const body: unknown = response.body;
    expect(recommendationIds(body)).toEqual(["t-happy"]);
    const recommendations = (body as RecommendationsBody).recommendations;
    expect(recommendations[0]?.reason).toBe(
      "Listeners who liked Seed Song also liked this",
    );
  });

  it("filters popular recommendations by mood", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "popular-listener@example.com",
    );
    await agent
      .post("/api/interactions")
      .send({ trackId: "t-seed", type: "PLAY" })
      .expect(201);

    const response = await agent
      .get("/api/recommendations?method=popular&mood=happy")
      .expect(200);

    const body: unknown = response.body;
    expect(body).toMatchObject({ method: "popular", mood: "happy" });
    // Seed excluded as seen; sad track filtered out by valence.
    expect(recommendationIds(body)).toEqual([
      "t-happy",
      "t-chill",
      "t-energetic",
    ]);
    const recommendations = (body as RecommendationsBody).recommendations;
    expect(recommendations[0]?.reason).toBe("Popular right now");
  });

  it("filters content recommendations by mood", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "content-listener@example.com",
    );
    await agent
      .post("/api/interactions")
      .send({ trackId: "t-seed", type: "LIKE" })
      .expect(201);

    const response = await agent
      .get("/api/recommendations?method=content&mood=sad")
      .expect(200);

    const body: unknown = response.body;
    expect(recommendationIds(body)).toEqual(["t-sad"]);
    const recommendations = (body as RecommendationsBody).recommendations;
    expect(recommendations[0]?.reason).toBe("Because you like pop");
  });

  it("gives a brand-new user favourite-genre recommendations", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "newbie@example.com",
    );
    await agent
      .put("/api/me/genres")
      .send({ genres: ["jazz"] })
      .expect(200);

    const response = await agent.get("/api/recommendations").expect(200);

    const body: unknown = response.body;
    const ids: string[] = recommendationIds(body);
    expect(ids[0]).toBe("t-chill");
    expect(new Set(ids)).toEqual(
      new Set(["t-seed", "t-happy", "t-chill", "t-sad", "t-energetic"]),
    );

    const recommendations = (body as RecommendationsBody).recommendations;
    expect(recommendations[0]?.reason).toBe("Because you like jazz");
    for (const recommendation of recommendations) {
      expect(recommendation.reason.length).toBeGreaterThan(0);
    }
  });

  it("rejects anonymous requests and invalid parameters", async () => {
    await request(app).get("/api/recommendations").expect(401);

    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "validator@example.com",
    );
    await agent.get("/api/recommendations?method=magic").expect(400);
    await agent.get("/api/recommendations?mood=angry").expect(400);
    await agent.get("/api/recommendations?limit=0").expect(400);
  });
});
