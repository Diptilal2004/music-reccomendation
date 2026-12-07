import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import { MOODS } from "../recommender/index.js";
import {
  getRequiredAuthUser,
  requireAuth,
} from "../middleware/requireAuth.js";
import type { PublicUser } from "../services/auth.js";
import {
  getRecommendationsForUser,
  type RecommendationMethod,
  type UserRecommendation,
} from "../services/recommendations.js";
import { sendValidationError } from "./validation.js";

export const recommendationsRouter: Router = Router();

const recommendationsQuerySchema = z.object({
  method: z.enum(["hybrid", "content", "cf", "popular"]).default("hybrid"),
  mood: z.enum(MOODS).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

type RecommendationsQueryInput = z.infer<
  typeof recommendationsQuerySchema
>;

recommendationsRouter.get(
  "/recommendations",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const parsed = recommendationsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    const input: RecommendationsQueryInput = parsed.data;
    const user: PublicUser = getRequiredAuthUser(request);
    const method: RecommendationMethod = input.method;

    try {
      const recommendations: UserRecommendation[] =
        await getRecommendationsForUser(user, method, {
          ...(input.mood !== undefined ? { mood: input.mood } : {}),
          limit: input.limit,
        });
      response.status(200).json({
        method,
        mood: input.mood ?? null,
        recommendations,
      });
    } catch (error: unknown) {
      next(error);
}
  },
);
