import type { Track } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import {
  getSimilarTracks,
  type SimilarTrackResult,
} from "../services/recommendations.js";
import {
  getTrackById,
  listGenres,
  searchTracks,
  type GenreCount,
  type TrackSearchQuery,
  type TrackSearchResult,
} from "../services/tracks.js";
import { sendValidationError } from "./validation.js";

export const tracksRouter: Router = Router();

const trackListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  genre: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

type TrackListQueryInput = z.infer<typeof trackListQuerySchema>;

const similarTracksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

type SimilarTracksQueryInput = z.infer<typeof similarTracksQuerySchema>;

tracksRouter.get("/genres", async (_request: Request, response: Response, next: NextFunction) => {
  try {
    const genres: GenreCount[] = await listGenres();
    response.status(200).json({ genres });
  } catch (error: unknown) {
    next(error);
}
});

tracksRouter.get("/tracks", async (request: Request, response: Response, next: NextFunction) => {
  const parsed = trackListQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const input: TrackListQueryInput = parsed.data;
  const query: TrackSearchQuery = {
    ...(input.search !== undefined ? { search: input.search } : {}),
    ...(input.genre !== undefined ? { genre: input.genre } : {}),
    page: input.page,
    limit: input.limit,
  };

  try {
    const result: TrackSearchResult = await searchTracks(query);
    response.status(200).json(result);
  } catch (error: unknown) {
    next(error);
}
});

tracksRouter.get(
  "/tracks/:id/similar",
  async (request: Request, response: Response, next: NextFunction) => {
    const parsed = similarTracksQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    const input: SimilarTracksQueryInput = parsed.data;
    const trackId: string = request.params["id"] as string;
    try {
      const result: SimilarTrackResult | null = await getSimilarTracks(
        trackId,
        input.limit,
      );
      if (result === null) {
        response.status(404).json({ error: "Track not found" });
        return;
      }
      response.status(200).json(result);
    } catch (error: unknown) {
      next(error);
}
  },
);

tracksRouter.get("/tracks/:id", async (request: Request, response: Response, next: NextFunction) => {
  const trackId: string = request.params["id"] as string;
  try {
    const track: Track | null = await getTrackById(trackId);
    if (track === null) {
      response.status(404).json({ error: "Track not found" });
      return;
    }
    response.status(200).json({ track });
  } catch (error: unknown) {
    next(error);
}
});
