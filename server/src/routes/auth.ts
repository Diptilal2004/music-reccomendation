import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import { clearAuthCookie, setAuthCookie } from "../lib/cookies.js";
import {
  authLoginRateLimiter,
  authRegisterRateLimiter,
} from "../middleware/rateLimit.js";
import {
  getRequiredAuthUser,
  requireAuth,
} from "../middleware/requireAuth.js";
import {
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
  loginUser,
  registerUser,
  updateFavouriteGenres,
  type AuthResult,
  type PublicUser,
} from "../services/auth.js";
import { sendValidationError } from "./validation.js";

export const authRouter: Router = Router();

const registerSchema = z.object({
  email: z.email().transform((email: string) => email.toLowerCase()),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(72),
});

const loginSchema = z.object({
  email: z.email().transform((email: string) => email.toLowerCase()),
  password: z.string().min(1).max(72),
});

const favouriteGenresSchema = z.object({
  genres: z
    .array(z.string().trim().min(1).max(50))
    .max(20),
});

type RegisterInput = z.infer<typeof registerSchema>;
type LoginInput = z.infer<typeof loginSchema>;
type FavouriteGenresInput = z.infer<typeof favouriteGenresSchema>;

function sendAuthResult(response: Response, result: AuthResult, status: number): void {
  setAuthCookie(response, result.token);
  response.status(status).json({ user: result.user });
}

authRouter.post("/auth/register", authRegisterRateLimiter, async (request: Request, response: Response, next: NextFunction) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const input: RegisterInput = parsed.data;
  try {
    const result: AuthResult = await registerUser(input);
    sendAuthResult(response, result, 201);
  } catch (error: unknown) {
    if (error instanceof EmailAlreadyRegisteredError) {
      response.status(409).json({ error: "Email already registered" });
      return;
    }
    next(error);
  }
});

authRouter.post("/auth/login", authLoginRateLimiter, async (request: Request, response: Response, next: NextFunction) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const input: LoginInput = parsed.data;
  try {
    const result: AuthResult = await loginUser(input);
    sendAuthResult(response, result, 200);
  } catch (error: unknown) {
    if (error instanceof InvalidCredentialsError) {
      response.status(401).json({ error: "Invalid email or password" });
      return;
    }
    next(error);
  }
});

// Idempotent by design: clearing the cookie works whether or not a
// valid session cookie was sent.
authRouter.post("/auth/logout", (_request: Request, response: Response) => {
  clearAuthCookie(response);
  response.status(200).json({ message: "Logged out" });
});

authRouter.get(
  "/auth/me",
  requireAuth,
  (request: Request, response: Response) => {
    const user: PublicUser = getRequiredAuthUser(request);
    response.status(200).json({ user });
  },
);

authRouter.put(
  "/me/genres",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const parsed = favouriteGenresSchema.safeParse(request.body);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    const input: FavouriteGenresInput = parsed.data;
    const user: PublicUser = getRequiredAuthUser(request);
    try {
      const updated: PublicUser = await updateFavouriteGenres(
        user.id,
        input.genres,
      );
      response.status(200).json({ user: updated });
    } catch (error: unknown) {
      next(error);
}
  },
);
