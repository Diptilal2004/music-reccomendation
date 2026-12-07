/**
 * Supertest integration tests for GET /api/admin/evaluation.
 * Requires DATABASE_URL pointing at a migrated test database —
 * see the header of auth.test.ts. Skipped without one.
 */
import type { Prisma } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { app } from "../app.js";
import { hashPassword } from "../lib/passwords.js";
import { prisma } from "../lib/prisma.js";
import {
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

async function loginAdminAgent(): Promise<
  ReturnType<typeof request.agent>
> {
  await prisma.user.create({
    data: {
      email: "admin@example.com",
      name: "Admin",
      passwordHash: await hashPassword("admin-password"),
      role: "ADMIN",
    },
  });
  const agent: ReturnType<typeof request.agent> = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ email: "admin@example.com", password: "admin-password" })
    .expect(200);
  return agent;
}

function evaluationResults(
  generatedAt: string,
): Prisma.InputJsonObject {
  return {
    generatedAt,
    usersEvaluated: 300,
    syntheticUsersTotal: 300,
    catalogueSize: 480,
    randomSeed: 42,
    holdoutFraction: 0.2,
    topK: 10,
    metrics: {
      hybrid: {
        precisionAt10: 0.1367,
        recallAt10: 0.1438,
        ndcgAt10: 0.1538,
        catalogueCoverage: 0.5958,
        intraListDiversity: 0.8048,
      },
      random: {
        precisionAt10: 0.0203,
        recallAt10: 0.022,
        ndcgAt10: 0.0235,
        catalogueCoverage: 1,
        intraListDiversity: 0.8758,
      },
    },
  };
}

describeDb("admin evaluation endpoint", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it("rejects anonymous requests with 401", async () => {
    await request(app).get("/api/admin/evaluation").expect(401);
  });

  it("rejects non-admin users with 403", async () => {
    const agent: ReturnType<typeof request.agent> = await registerAgent(
      "regular@example.com",
    );
    await agent.get("/api/admin/evaluation").expect(403);
  });

  it("returns evaluation: null for admins before any run exists", async () => {
    const agent: ReturnType<typeof request.agent> = await loginAdminAgent();

    const response = await agent.get("/api/admin/evaluation").expect(200);
    const body: unknown = response.body;
    expect(body).toEqual({ evaluation: null });
  });

  it("returns the latest run with metrics in canonical method order", async () => {
    const agent: ReturnType<typeof request.agent> = await loginAdminAgent();

    await prisma.evaluationRun.create({
      data: { results: evaluationResults("2024-01-01T00:00:00.000Z") },
    });
    const latest = await prisma.evaluationRun.create({
      data: { results: evaluationResults("2024-02-01T00:00:00.000Z") },
    });

    const response = await agent.get("/api/admin/evaluation").expect(200);
    const body: unknown = response.body;
    const evaluation = (
      body as {
        evaluation: {
          id: string;
          usersEvaluated: number;
          catalogueSize: number;
          metrics: Array<{ method: string; precisionAt10: number }>;
        } | null;
      }
    ).evaluation;

    expect(evaluation).not.toBeNull();
    expect(evaluation?.id).toBe(latest.id);
    expect(evaluation?.usersEvaluated).toBe(300);
    expect(evaluation?.catalogueSize).toBe(480);
    expect(evaluation?.metrics.map((metric) => metric.method)).toEqual([
      "random",
      "hybrid",
    ]);
    expect(evaluation?.metrics[1]?.precisionAt10).toBeCloseTo(0.1367);
  });

  it("tolerates malformed stored results instead of failing", async () => {
    const agent: ReturnType<typeof request.agent> = await loginAdminAgent();

    await prisma.evaluationRun.create({
      data: { results: { metrics: "not-an-object" } },
    });

    const response = await agent.get("/api/admin/evaluation").expect(200);
    const body: unknown = response.body;
    const evaluation = (
      body as {
        evaluation: { metrics: unknown[]; usersEvaluated: number | null } | null;
      }
    ).evaluation;
    expect(evaluation?.metrics).toEqual([]);
    expect(evaluation?.usersEvaluated).toBeNull();
  });
});
