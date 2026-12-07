import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { z } from "zod";

/**
 * Load a local `.env` file if one exists, without requiring the dotenv
 * package. When the server is run from its workspace directory
 * (`server/`), this picks up `server/.env` first and then the repo-root
 * `.env` (see the root `.env.example`).
 */
function loadLocalEnvFiles(): void {
  const candidates: string[] = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../.env"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
    }
  }
}

loadLocalEnvFiles();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8080),
  // Optional for now: nothing queries the database yet. It becomes
  // required by Prisma as soon as a service uses the client.
  DATABASE_URL: z.string().min(1).optional(),
  // Required at runtime when signing/verifying auth tokens (see
  // lib/jwt.ts); length-checked here when provided.
  JWT_SECRET: z.string().min(16).optional(),
}).superRefine((values, context) => {
  if (
    values.NODE_ENV === "production" &&
    values.JWT_SECRET === undefined
  ) {
    context.addIssue({
      code: "custom",
      path: ["JWT_SECRET"],
      message: "JWT_SECRET is required in production",
    });
  }
});

export type Env = z.infer<typeof envSchema>;

export const env: Env = envSchema.parse(process.env);
