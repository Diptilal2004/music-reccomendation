import type { NextFunction, Request, Response } from "express";

import { AUTH_COOKIE_NAME, getCookie } from "../lib/cookies.js";
import { verifyAuthToken, type AuthTokenPayload } from "../lib/jwt.js";
import { getUserById, type PublicUser } from "../services/auth.js";

function unauthorized(response: Response): void {
  response.status(401).json({ error: "Authentication required" });
}

/**
 * Verifies the auth JWT in the httpOnly cookie and loads the current
 * user onto `request.authUser`. Role in the token is not trusted on
 * its own — the user is re-read from the database, so role changes
 * and deletions take effect immediately.
 */
export async function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const token: string | undefined = getCookie(request, AUTH_COOKIE_NAME);
  if (token === undefined) {
    unauthorized(response);
    return;
  }

  let payload: AuthTokenPayload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    unauthorized(response);
    return;
  }

  try {
    const user: PublicUser | null = await getUserById(payload.userId);
    if (user === null) {
      unauthorized(response);
      return;
    }
    request.authUser = user;
    next();
  } catch (error: unknown) {
    next(error);
  }
}

/**
 * Role gate to run after requireAuth. The role comes from the
 * freshly loaded database user, never directly from the token.
 */
export function requireRole(
  role: PublicUser["role"],
): (request: Request, response: Response, next: NextFunction) => void {
  return (request: Request, response: Response, next: NextFunction): void => {
    const user: PublicUser | undefined = request.authUser;
    if (user === undefined) {
      unauthorized(response);
      return;
    }
    if (user.role !== role) {
      response.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}

export const requireAdmin: ReturnType<typeof requireRole> =
  requireRole("ADMIN");

/** For handlers that run after requireAuth: the user is guaranteed set. */
export function getRequiredAuthUser(request: Request): PublicUser {
  if (request.authUser === undefined) {
    throw new Error("requireAuth middleware is missing on this route");
  }
  return request.authUser;
}
