/**
 * Supertest integration tests for playlist endpoints.
 * Requires DATABASE_URL pointing at a migrated test database —
 * see the header of auth.test.ts. Skipped without one.
 */
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { app } from "../app.js";
import {
  createTrack,
  disconnectDatabase,
  hasTestDatabase,
  resetDatabase,
} from "../testDb.js";

const describeDb = hasTestDatabase ? describe : describe.skip;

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

async function createPlaylist(
  agent: ReturnType<typeof request.agent>,
  name: string,
): Promise<string> {
  const response = await agent
    .post("/api/playlists")
    .send({ name })
    .expect(201);
  const body: unknown = response.body;
  return (body as { playlist: { id: string } }).playlist.id;
}

describeDb("playlist endpoints", () => {
  beforeEach(async () => {
    await resetDatabase();
    await createTrack({ id: "t1", name: "Song One" });
    await createTrack({ id: "t2", name: "Song Two" });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it("creates and lists playlists for the owner", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "owner@example.com",
    );

    const created = await agent
      .post("/api/playlists")
      .send({ name: "Favourites" })
      .expect(201);
    const createdBody: unknown = created.body;
    expect(createdBody).toMatchObject({
      playlist: { name: "Favourites", trackCount: 0 },
    });

    const list = await agent.get("/api/playlists").expect(200);
    const listBody: unknown = list.body;
    expect(listBody).toMatchObject({
      playlists: [{ name: "Favourites", trackCount: 0 }],
    });
  });

  it("rejects empty names with 400 and anonymous access with 401", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "validator@example.com",
    );
    await agent.post("/api/playlists").send({ name: "  " }).expect(400);
    await agent.post("/api/playlists").send({}).expect(400);

    await request(app).get("/api/playlists").expect(401);
    await request(app)
      .post("/api/playlists")
      .send({ name: "Nope" })
      .expect(401);
  });

  it("adds tracks in order and shows them in the detail view", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "adder@example.com",
    );
    const playlistId: string = await createPlaylist(agent, "Mix");

    const first = await agent
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "t2" })
      .expect(201);
    const firstBody: unknown = first.body;
    expect(firstBody).toMatchObject({
      playlistTrack: { trackId: "t2", position: 1 },
    });

    await agent
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "t1" })
      .expect(201);

    const detail = await agent
      .get(`/api/playlists/${playlistId}`)
      .expect(200);
    const detailBody: unknown = detail.body;
    const playlist = (
      detailBody as {
        playlist: { tracks: Array<{ track: { id: string }; position: number }> };
      }
    ).playlist;
    expect(playlist.tracks.map((entry) => entry.track.id)).toEqual([
      "t2",
      "t1",
    ]);
    expect(playlist.tracks.map((entry) => entry.position)).toEqual([1, 2]);
  });

  it("rejects duplicates with 409 and unknown tracks/playlists with 404", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "duplicates@example.com",
    );
    const playlistId: string = await createPlaylist(agent, "Mix");

    await agent
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "t1" })
      .expect(201);
    await agent
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "t1" })
      .expect(409);
    await agent
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "missing-track" })
      .expect(404);
    await agent
      .post("/api/playlists/missing-playlist/tracks")
      .send({ trackId: "t1" })
      .expect(404);
    await agent.get("/api/playlists/missing-playlist").expect(404);
  });

  it("keeps other users' playlists invisible", async () => {
    const owner: ReturnType<typeof request.agent> = await registerAgent(
      "private-owner@example.com",
    );
    const playlistId: string = await createPlaylist(owner, "Private");

    const intruder: ReturnType<typeof request.agent> = await registerAgent(
      "intruder@example.com",
    );
    await intruder.get(`/api/playlists/${playlistId}`).expect(404);
    await intruder
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "t1" })
      .expect(404);

    const list = await intruder.get("/api/playlists").expect(200);
    const listBody: unknown = list.body;
    expect(listBody).toEqual({ playlists: [] });
  });

  it("removes tracks and deletes playlists", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "remover@example.com",
    );
    const playlistId: string = await createPlaylist(agent, "Mix");
    await agent
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "t1" })
      .expect(201);
    await agent
      .post(`/api/playlists/${playlistId}/tracks`)
      .send({ trackId: "t2" })
      .expect(201);

    await agent
      .delete(`/api/playlists/${playlistId}/tracks/t1`)
      .expect(200);
    await agent
      .delete(`/api/playlists/${playlistId}/tracks/t1`)
      .expect(404);

    const detail = await agent
      .get(`/api/playlists/${playlistId}`)
      .expect(200);
    const detailBody: unknown = detail.body;
    const playlist = (
      detailBody as { playlist: { tracks: Array<{ track: { id: string } }> } }
    ).playlist;
    expect(playlist.tracks.map((entry) => entry.track.id)).toEqual(["t2"]);

    await agent.delete(`/api/playlists/${playlistId}`).expect(200);
    await agent.get(`/api/playlists/${playlistId}`).expect(404);
    await agent.delete(`/api/playlists/${playlistId}`).expect(404);
  });
});
