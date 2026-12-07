import { defineConfig } from "vitest/config";

// Test-only JWT secret so auth tests can sign/verify tokens without a
// local .env. Real deployments must set JWT_SECRET (see .env.example);
// this value is never used outside tests.
process.env["JWT_SECRET"] ??= "test-only-jwt-secret-at-least-32-chars";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // DB-backed suites share one test database and truncate it
    // between tests, so test files must run one at a time.
    fileParallelism: false,
  },
});
