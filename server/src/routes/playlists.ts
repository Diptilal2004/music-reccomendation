import type { PlaylistTrack } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

import {
  getRequiredAuthUser,
  requireAuth,
} from "../middleware/requireAuth.js";
import { TrackNotFoundError } from "../services/interactions.js";
import {
  addTrackToPlaylist,
  createPlaylist,
  deletePlaylist,
  getPlaylistForUser,
  listPlaylists,
  PlaylistNotFoundError,
  PlaylistTrackAlreadyExistsError,
  PlaylistTrackNotFoundError,
  removeTrackFromPlaylist,
  type PlaylistDetail,
  type PlaylistSummary,
} from "../services/playlists.js";
import { sendValidationError } from "./validation.js";

export const playlistsRouter: Router = Router();

// Scoped to /playlists only: a bare router.use(requireAuth) would
// also intercept unknown /api/* paths and answer 401 instead of 404.
playlistsRouter.use("/playlists", requireAuth);

const createPlaylistSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

const addTrackSchema = z.object({
  trackId: z.string().trim().min(1).max(200),
});

function handlePlaylistError(
  error: unknown,
  response: Response,
  next: NextFunction,
): void {
  if (error instanceof PlaylistNotFoundError) {
    response.status(404).json({ error: "Playlist not found" });
    return;
  }
  if (error instanceof TrackNotFoundError) {
    response.status(404).json({ error: "Track not found" });
    return;
  }
  if (error instanceof PlaylistTrackAlreadyExistsError) {
    response.status(409).json({ error: "Track already in playlist" });
    return;
  }
  if (error instanceof PlaylistTrackNotFoundError) {
    response.status(404).json({ error: "Track not in playlist" });
    return;
  }
  next(error);
}

playlistsRouter.get("/playlists", async (request: Request, response: Response, next: NextFunction) => {
  const userId: string = getRequiredAuthUser(request).id;
  try {
    const playlists: PlaylistSummary[] = await listPlaylists(userId);
    response.status(200).json({ playlists });
  } catch (error: unknown) {
    next(error);
}
});

playlistsRouter.post("/playlists", async (request: Request, response: Response, next: NextFunction) => {
  const parsed = createPlaylistSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const userId: string = getRequiredAuthUser(request).id;
  try {
    const playlist: PlaylistSummary = await createPlaylist(
      userId,
      parsed.data.name,
    );
    response.status(201).json({ playlist });
  } catch (error: unknown) {
    next(error);
}
});

playlistsRouter.get(
  "/playlists/:id",
  async (request: Request, response: Response, next: NextFunction) => {
    const userId: string = getRequiredAuthUser(request).id;
    const playlistId: string = request.params["id"] as string;
    try {
      const playlist: PlaylistDetail | null = await getPlaylistForUser(
        userId,
        playlistId,
      );
      if (playlist === null) {
        response.status(404).json({ error: "Playlist not found" });
        return;
      }
      response.status(200).json({ playlist });
    } catch (error: unknown) {
      next(error);
}
  },
);

playlistsRouter.post(
  "/playlists/:id/tracks",
  async (request: Request, response: Response, next: NextFunction) => {
    const parsed = addTrackSchema.safeParse(request.body);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    const userId: string = getRequiredAuthUser(request).id;
    const playlistId: string = request.params["id"] as string;
    try {
      const playlistTrack: PlaylistTrack = await addTrackToPlaylist(
        userId,
        playlistId,
        parsed.data.trackId,
      );
      response.status(201).json({ playlistTrack });
    } catch (error: unknown) {
      handlePlaylistError(error, response, next);
    }
  },
);

playlistsRouter.delete(
  "/playlists/:id/tracks/:trackId",
  async (request: Request, response: Response, next: NextFunction) => {
    const userId: string = getRequiredAuthUser(request).id;
    const playlistId: string = request.params["id"] as string;
    const trackId: string = request.params["trackId"] as string;
    try {
      await removeTrackFromPlaylist(userId, playlistId, trackId);
      response.status(200).json({ message: "Removed from playlist" });
    } catch (error: unknown) {
      handlePlaylistError(error, response, next);
    }
  },
);

playlistsRouter.delete(
  "/playlists/:id",
  async (request: Request, response: Response, next: NextFunction) => {
    const userId: string = getRequiredAuthUser(request).id;
    const playlistId: string = request.params["id"] as string;
    try {
      await deletePlaylist(userId, playlistId);
      response.status(200).json({ message: "Playlist deleted" });
    } catch (error: unknown) {
      handlePlaylistError(error, response, next);
    }
  },
);
