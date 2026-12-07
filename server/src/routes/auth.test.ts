/**
 * Supertest integration tests for auth endpoints (real PostgreSQL).
 *
 * Run them against a dedicated test database, e.g.:
 *   docker compose up -d db   (POSTGRES_PORT=5433 on this machine)
 *   DATABASE_URL=postgresql://music_reco:music_reco_dev_password@localhost:5433/music_reco_test \
 *     npx prisma migrate deploy --schema server/prisma/schema.prisma
 *   DATABASE_URL=postgresql://...@localhost:5433/music_reco_test npm test
 *
 * Without DATABASE_URL this suite is skipped; the pure unit tests
 * (health route shape here is DB-free, dataset transforms) still run.
 */
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { app } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { hashPassword } from "../lib/passwords.js";
import { resetRateLimits } from "../middleware/rateLimit.js";
import { disconnectDatabase, hasTestDatabase, resetDatabase } from "../testDb.js";

const describeDb = hasTestDatabase ? describe : describe.skip;

function setCookiesOf(response: {
  headers: Record<string, string | string[] | undefined>;
}): string[] {
  const value: string | string[] | undefined =
    response.headers["set-cookie"];
  if (Array.isArray(value)) {
    return value;
  }
  return value === undefined ? [] : [value];
}

const VALID_USER = {
  email: "User@Example.com",
  name: "Test User",
  password: "correct-password",
} as const;

describeDb("auth endpoints", () => {
  beforeEach(async () => {
    await resetDatabase();
    resetRateLimits();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it("registers, sets an httpOnly cookie, and never exposes the password hash", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send(VALID_USER)
      .expect(201);

    const body: unknown = response.body;
    expect(body).toMatchObject({
      user: {
        email: "user@example.com",
        name: "Test User",
        role: "USER",
        favouriteGenres: [],
        isSynthetic: false,
      },
    });
    expect(JSON.stringify(body)).not.toContain("passwordHash");
    expect(JSON.stringify(body)).not.toContain("correct-password");

    const setCookie: string[] = setCookiesOf(response);
    const authCookie: string | undefined = setCookie.find((cookie: string) =>
      cookie.startsWith("auth_token="),
    );
    expect(authCookie).toBeDefined();
    expect(authCookie).toContain("HttpOnly");
  });

  it("ignores a client-supplied ADMIN role at registration", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, role: "ADMIN" })
      .expect(201);

    const body: unknown = response.body;
    expect(body).toMatchObject({ user: { role: "USER" } });
  });

  it("rejects duplicate registration with 409", async () => {
    await request(app).post("/api/auth/register").send(VALID_USER).expect(201);

    await request(app)
      .post("/api/auth/register")
      .send(VALID_USER)
      .expect(409);
  });

  it("rejects invalid registration payloads with 400", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ email: "not-an-email", name: "", password: "short" })
      .expect(400);

    await request(app).post("/api/auth/register").send({}).expect(400);
  });

  it("logs in with correct credentials and rejects wrong ones with 401", async () => {
    await request(app).post("/api/auth/register").send(VALID_USER).expect(201);

    await request(app)
      .post("/api/auth/login")
      .send({ email: "user@example.com", password: "wrong-password" })
      .expect(401);

    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: "USER@example.com", password: "correct-password" })
      .expect(200);
    const body: unknown = response.body;
    expect(body).toMatchObject({ user: { email: "user@example.com" } });
  });

  it("returns the same 401 for an unknown email", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: "ghost@example.com", password: "whatever-123" })
      .expect(401);

    const body: unknown = response.body;
    expect(body).toEqual({ error: "Invalid email or password" });
  });

  it("serves /auth/me with the session cookie and rejects anonymous or bad tokens", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(VALID_USER).expect(201);

    const me = await agent.get("/api/auth/me").expect(200);
    const meBody: unknown = me.body;
    expect(meBody).toMatchObject({
      user: { email: "user@example.com", role: "USER" },
    });

    await request(app).get("/api/auth/me").expect(401);
    await request(app)
      .get("/api/auth/me")
      .set("Cookie", "auth_token=not-a-real-token")
      .expect(401);
  });

  it("reports the ADMIN role for an admin account", async () => {
    await prisma.user.create({
      data: {
        email: "admin@example.com",
        name: "Admin",
        passwordHash: await hashPassword("admin-password"),
        role: "ADMIN",
      },
    });

    const agent = request.agent(app);
    await agent
      .post("/api/auth/login")
      .send({ email: "admin@example.com", password: "admin-password" })
      .expect(200);

    const me = await agent.get("/api/auth/me").expect(200);
    const body: unknown = me.body;
    expect(body).toMatchObject({ user: { role: "ADMIN" } });
  });

  it("clears the cookie on logout so /auth/me is rejected afterwards", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(VALID_USER).expect(201);

    const logout = await agent.post("/api/auth/logout").expect(200);
    const setCookie: string[] = setCookiesOf(logout);
    expect(
      setCookie.some((cookie: string) => cookie.startsWith("auth_token=")),
    ).toBe(true);

    await agent.get("/api/auth/me").expect(401);
  });

  it("updates favourite genres for the logged-in user (deduped)", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(VALID_USER).expect(201);

    const response = await agent
      .put("/api/me/genres")
      .send({ genres: ["pop", " pop ", "rock"] })
      .expect(200);

    const body: unknown = response.body;
    expect(body).toMatchObject({
      user: { favouriteGenres: ["pop", "rock"] },
    });
  });

  it("rejects genre updates when anonymous (401) or malformed (400)", async () => {
    await request(app)
      .put("/api/me/genres")
      .send({ genres: ["pop"] })
      .expect(401);

    const agent = request.agent(app);
    await agent.post("/api/auth/register").send(VALID_USER).expect(201);
    await agent.put("/api/me/genres").send({ genres: "pop" }).expect(400);
    await agent.put("/api/me/genres").send({ genres: [""] }).expect(400);
  });

  it("rate limits repeated login attempts with 429", async () => {
    await request(app).post("/api/auth/register").send(VALID_USER).expect(201);

    // AUTH_RATE_LIMIT_MAX is 10 per 15 minutes per IP.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app)
        .post("/api/auth/login")
        .send({ email: "user@example.com", password: "wrong-password" })
        .expect(401);
    }

    const limited = await request(app)
      .post("/api/auth/login")
      .send({ email: "user@example.com", password: "wrong-password" })
      .expect(429);
    const limitedBody: unknown = limited.body;
    expect(limitedBody).toEqual({
      error: "Too many requests, please try again later",
    });
    expect(limited.headers["retry-after"]).toBeDefined();
  });
});
