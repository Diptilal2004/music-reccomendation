import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";

describe("GET /api/health", () => {
  it("trusts one proxy hop so rate limiting sees real client IPs", () => {
    const trustProxy: unknown = app.get("trust proxy");
    expect(trustProxy).toBe(1);
  });
  it("responds 200 with { status: \"ok\" }", async () => {
    const response = await request(app).get("/api/health").expect(200);

    const body: unknown = response.body;
    expect(body).toEqual({ status: "ok" });
  });

  it("returns the shared JSON 404 shape for unknown routes", async () => {
    const response = await request(app).get("/api/nope").expect(404);

    const body: unknown = response.body;
    expect(body).toEqual({ error: "Not found" });
  });

  it("returns a JSON 400 for malformed JSON bodies", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email":')
      .expect(400);

    const body: unknown = response.body;
    expect(body).toEqual({ error: "Invalid JSON body" });
  });
});
