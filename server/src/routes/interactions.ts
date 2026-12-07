import type { Interaction } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import {
  getRequiredAuthUser,
  requireAuth,
} from "../middleware/requireAuth.js";
import type { PublicUser } from "../services/auth.js";
import {
  createInteraction,
  getLikedTracks,
  getUserListeningStats,
  TrackNotFoundError,
  type LikedTrack,
  type UserListeningStats,
} from "../services/interactions.js";
import { sendValidationError } from "./validation.js";

export const interactionsRouter: Router = Router();

const createInteractionSchema = z.object({
  trackId: z.string().trim().min(1).max(200),
  type: z.enum(["PLAY", "LIKE", "DISLIKE", "SKIP"]),
});

type CreateInteractionInput = z.infer<typeof createInteractionSchema>;

interactionsRouter.get(
  "/me/likes",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const user: PublicUser = getRequiredAuthUser(request);
    try {
      const likes: LikedTrack[] = await getLikedTracks(user.id);
      response.status(200).json({ likes });
    } catch (error: unknown) {
      next(error);
}
  },
);

interactionsRouter.get(
  "/me/stats",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const user: PublicUser = getRequiredAuthUser(request);
    try {
      const stats: UserListeningStats = await getUserListeningStats(user.id);
      response.status(200).json({
        favouriteGenres: user.favouriteGenres,
        ...stats,
      });
    } catch (error: unknown) {
      next(error);
}
  },
);

interactionsRouter.post(
  "/interactions",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const parsed = createInteractionSchema.safeParse(request.body);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    const input: CreateInteractionInput = parsed.data;
    const user: PublicUser = getRequiredAuthUser(request);
    try {
      const interaction: Interaction = await createInteraction(user.id, input);
      response.status(201).json({ interaction });
    } catch (error: unknown) {
      if (error instanceof TrackNotFoundError) {
        response.status(404).json({ error: "Track not found" });
        return;
      }
      next(error);
    }
  },
);
