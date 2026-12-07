/**
 * Supertest integration tests for POST /api/interactions.
 * Requires DATABASE_URL pointing at a migrated test database —
 * see the header of auth.test.ts. Skipped without one.
 */
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { app } from "../app.js";
import { prisma } from "../lib/prisma.js";
import {
  createTrack,
  disconnectDatabase,
  hasTestDatabase,
  resetDatabase,
} from "../testDb.js";

const describeDb = hasTestDatabase ? describe : describe.skip;

const VALID_USER = {
  email: "listener@example.com",
  name: "Listener",
  password: "correct-password",
} as const;

async function registerAgent(): Promise<
  ReturnType<typeof request.agent>
> {
  const agent: ReturnType<typeof request.agent> = request.agent(app);
  await agent.post("/api/auth/register").send(VALID_USER).expect(201);
  return agent;
}

describeDb("interaction endpoints", () => {
  beforeEach(async () => {
    await resetDatabase();
    await createTrack({ id: "t1", name: "Song One" });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it("creates an interaction for the logged-in user", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent();

    const response = await agent
      .post("/api/interactions")
      .send({ trackId: "t1", type: "LIKE" })
      .expect(201);

    const body: unknown = response.body;
    expect(body).toMatchObject({
      interaction: { trackId: "t1", type: "LIKE" },
    });

    const stored = await prisma.interaction.findMany({
      where: { trackId: "t1" },
    });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.type).toBe("LIKE");
  });

  it("accepts each interaction type", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent();

    for (const type of ["PLAY", "DISLIKE", "SKIP"] as const) {
      await agent
        .post("/api/interactions")
        .send({ trackId: "t1", type })
        .expect(201);
    }

    expect(await prisma.interaction.count()).toBe(3);
  });

  it("rejects anonymous interaction creation with 401", async () => {
    await request(app)
      .post("/api/interactions")
      .send({ trackId: "t1", type: "PLAY" })
      .expect(401);
  });

  it("rejects invalid payloads with 400", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent();

    await agent
      .post("/api/interactions")
      .send({ trackId: "t1", type: "LOVE" })
      .expect(400);
    await agent.post("/api/interactions").send({ type: "PLAY" }).expect(400);
    await agent
      .post("/api/interactions")
      .send({ trackId: "", type: "PLAY" })
      .expect(400);
  });

  it("lists currently liked tracks, excluding later disliked ones", async () => {
    await createTrack({ id: "t2", name: "Song Two" });
    const agent: ReturnType<typeof request.agent> = await registerAgent();

    await agent
      .post("/api/interactions")
      .send({ trackId: "t1", type: "LIKE" })
      .expect(201);
    await agent
      .post("/api/interactions")
      .send({ trackId: "t2", type: "LIKE" })
      .expect(201);
    await agent
      .post("/api/interactions")
      .send({ trackId: "t2", type: "DISLIKE" })
      .expect(201);

    const response = await agent.get("/api/me/likes").expect(200);
    const body: unknown = response.body;
    const likes = (
      body as { likes: Array<{ track: { id: string } }> }
    ).likes;
    expect(likes.map((like) => like.track.id)).toEqual(["t1"]);

    await request(app).get("/api/me/likes").expect(401);
  });

  it("reports listening stats over currently liked tracks", async () => {
    await createTrack({
      id: "t2",
      name: "Song Two",
      genres: ["pop", "rock"],
      energy: 0.4,
      valence: 0.9,
    });
    const agent: ReturnType<typeof request.agent> = await registerAgent();

    await agent
      .post("/api/interactions")
      .send({ trackId: "t1", type: "LIKE" })
      .expect(201);
    await agent
      .post("/api/interactions")
      .send({ trackId: "t2", type: "LIKE" })
      .expect(201);

    const response = await agent.get("/api/me/stats").expect(200);
    const body: unknown = response.body;
    expect(body).toMatchObject({
      likedSongsCount: 2,
      totalInteractions: 2,
      topGenres: [
        { genre: "pop", count: 2 },
        { genre: "rock", count: 1 },
      ],
    });
    const stats = body as {
      averageEnergy: number;
      averageValence: number;
    };
    // t1 defaults (energy 0.6, valence 0.7), t2 (0.4, 0.9).
    expect(stats.averageEnergy).toBeCloseTo(0.5);
    expect(stats.averageValence).toBeCloseTo(0.8);

    await request(app).get("/api/me/stats").expect(401);
  });

  it("returns null averages for a user with no liked songs", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent();

    const response = await agent.get("/api/me/stats").expect(200);
    const body: unknown = response.body;
    expect(body).toMatchObject({
      likedSongsCount: 0,
      topGenres: [],
      averageEnergy: null,
      averageValence: null,
    });
  });

  it("returns 404 for an unknown track", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent();

    await agent
      .post("/api/interactions")
      .send({ trackId: "missing-track", type: "PLAY" })
      .expect(404);
  });
});
