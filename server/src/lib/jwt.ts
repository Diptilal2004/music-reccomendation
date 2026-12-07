import type { UserRole } from "@prisma/client";
import jwt from "jsonwebtoken";

import { env } from "./env.js";

export interface AuthTokenPayload {
  userId: string;
  role: UserRole;
}

const AUTH_TOKEN_EXPIRES_IN = "7d";

/**
 * Fails fast when JWT_SECRET is not configured. Auth services call
 * this before any database writes so a missing secret can never
 * leave a half-created account behind a 500 response.
 */
export function ensureJwtSecretConfigured(): void {
  getJwtSecret();
}

function getJwtSecret(): string {
  if (env.JWT_SECRET === undefined) {
    throw new Error(
      "JWT_SECRET is not set. Add it to .env (see .env.example).",
    );
  }
  return env.JWT_SECRET;
}

export function signAuthToken(user: {
  id: string;
  role: UserRole;
}): string {
  return jwt.sign({ role: user.role }, getJwtSecret(), {
    subject: user.id,
    expiresIn: AUTH_TOKEN_EXPIRES_IN,
  });
}

function isUserRole(value: unknown): value is UserRole {
  return value === "USER" || value === "ADMIN";
}

/** Throws if the token is invalid, expired, or missing claims. */
export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded: string | jwt.JwtPayload = jwt.verify(token, getJwtSecret());
  if (typeof decoded === "string") {
    throw new Error("Invalid auth token payload");
  }

  const userId: unknown = decoded.sub;
  const role: unknown = decoded.role;
  if (typeof userId !== "string" || userId === "" || !isUserRole(role)) {
    throw new Error("Invalid auth token claims");
  }

  return { userId, role };
}
