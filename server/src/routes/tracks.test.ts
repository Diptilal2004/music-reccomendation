/**
 * Supertest integration tests for track search/detail endpoints.
 * Requires DATABASE_URL pointing at a migrated test database —
 * see the header of auth.test.ts. Skipped without one.
 */
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { app } from "../app.js";
import { refreshTrackIndex } from "../services/recommendations.js";
import {
  createTrack,
  disconnectDatabase,
  hasTestDatabase,
  resetDatabase,
} from "../testDb.js";

const describeDb = hasTestDatabase ? describe : describe.skip;

interface TrackListBody {
  tracks: Array<{ id: string }>;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function trackIds(body: unknown): string[] {
  const list = body as TrackListBody;
  return list.tracks.map((track) => track.id);
}

describeDb("track endpoints", () => {
  beforeEach(async () => {
    await resetDatabase();
    await createTrack({
      id: "t1",
      name: "Song One",
      artists: ["Artist A", "Artist B"],
      genres: ["pop", "rock"],
      popularity: 90,
    });
    await createTrack({
      id: "t2",
      name: "Song Two",
      artists: ["Artist C"],
      genres: ["pop"],
      popularity: 80,
    });
    await createTrack({
      id: "t3",
      name: "Another Tune",
      artists: ["Artist A"],
      genres: ["jazz"],
      popularity: 70,
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it("lists tracks by popularity with pagination metadata", async () => {
    const response = await request(app).get("/api/tracks").expect(200);

    const body: unknown = response.body;
    expect(trackIds(body)).toEqual(["t1", "t2", "t3"]);
    expect(body).toMatchObject({
      total: 3,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
  });

  it("paginates with page/limit", async () => {
    const response = await request(app)
      .get("/api/tracks?page=2&limit=2")
      .expect(200);

    const body: unknown = response.body;
    expect(trackIds(body)).toEqual(["t3"]);
    expect(body).toMatchObject({ total: 3, page: 2, limit: 2, totalPages: 2 });
  });

  it("searches by track name case-insensitively", async () => {
    const response = await request(app)
      .get("/api/tracks?search=song")
      .expect(200);

    expect(trackIds(response.body)).toEqual(["t1", "t2"]);
  });

  it("searches by partial artist name", async () => {
    const bySecondArtist = await request(app)
      .get("/api/tracks?search=artist%20b")
      .expect(200);
    expect(trackIds(bySecondArtist.body)).toEqual(["t1"]);

    const bySharedArtist = await request(app)
      .get("/api/tracks?search=ARTIST%20A")
      .expect(200);
    expect(trackIds(bySharedArtist.body)).toEqual(["t1", "t3"]);
  });

  it("filters by genre and combines genre with search", async () => {
    const pop = await request(app).get("/api/tracks?genre=pop").expect(200);
    expect(trackIds(pop.body)).toEqual(["t1", "t2"]);

    const jazzSong = await request(app)
      .get("/api/tracks?genre=jazz&search=song")
      .expect(200);
    expect(trackIds(jazzSong.body)).toEqual([]);

    const jazz = await request(app)
      .get("/api/tracks?genre=jazz&search=tune")
      .expect(200);
    expect(trackIds(jazz.body)).toEqual(["t3"]);
  });

  it("rejects invalid pagination parameters with 400", async () => {
    await request(app).get("/api/tracks?page=0").expect(400);
    await request(app).get("/api/tracks?limit=101").expect(400);
    await request(app).get("/api/tracks?page=abc").expect(400);
  });

  it("lists genres with track counts, most common first", async () => {
    const response = await request(app).get("/api/genres").expect(200);

    const body: unknown = response.body;
    expect(body).toEqual({
      genres: [
        { genre: "pop", count: 2 },
        { genre: "jazz", count: 1 },
        { genre: "rock", count: 1 },
      ],
    });
  });

  it("returns a single track by id and 404s for unknown ids", async () => {
    const response = await request(app).get("/api/tracks/t1").expect(200);

    const body: unknown = response.body;
    expect(body).toMatchObject({
      track: { id: "t1", name: "Song One", genres: ["pop", "rock"] },
    });

    await request(app).get("/api/tracks/does-not-exist").expect(404);
  });

  it("returns similar tracks ranked by hybrid score, excluding the source", async () => {
    // The in-memory index is normally loaded once at server startup;
    // rebuild it from this test's seeded catalogue.
    await refreshTrackIndex();

    const response = await request(app)
      .get("/api/tracks/t1/similar?limit=2")
      .expect(200);

    const body: unknown = response.body;
    const similar = (
      body as {
        trackId: string;
        similar: Array<{ track: { id: string }; score: number }>;
      }
    ).similar;
    // All seeded tracks share identical audio features (zero
    // vectors), so ranking is genre-driven: t2 shares "pop" with t1
    // (Jaccard 1/2 -> 0.3 * 0.5 = 0.15), t3 shares none.
    expect(similar.map((item) => item.track.id)).toEqual(["t2", "t3"]);
    expect(similar[0]?.score).toBeCloseTo(0.15);
    expect(similar[1]?.score).toBeCloseTo(0);
  });

  it("404s similar tracks for unknown ids and rejects bad limits", async () => {
    await refreshTrackIndex();

    await request(app).get("/api/tracks/does-not-exist/similar").expect(404);
    await request(app).get("/api/tracks/t1/similar?limit=0").expect(400);
    await request(app).get("/api/tracks/t1/similar?limit=abc").expect(400);
  });
});
