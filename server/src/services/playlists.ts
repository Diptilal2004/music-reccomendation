import {
  Prisma,
  type Playlist,
  type PlaylistTrack,
  type Track,
} from "@prisma/client";

import { prisma } from "../lib/prisma.js";
import { TrackNotFoundError } from "./interactions.js";

export class PlaylistNotFoundError extends Error {
  public constructor() {
    super("Playlist not found");
    this.name = "PlaylistNotFoundError";
  }
}

export class PlaylistTrackAlreadyExistsError extends Error {
  public constructor() {
    super("Track already in playlist");
    this.name = "PlaylistTrackAlreadyExistsError";
  }
}

export class PlaylistTrackNotFoundError extends Error {
  public constructor() {
    super("Track not in playlist");
    this.name = "PlaylistTrackNotFoundError";
  }
}

export interface PlaylistSummary {
  id: string;
  name: string;
  createdAt: Date;
  trackCount: number;
}

export interface PlaylistDetail {
  id: string;
  name: string;
  createdAt: Date;
  tracks: Array<{
    playlistTrackId: string;
    position: number;
    track: Track;
  }>;
}

type PlaylistWithCount = Playlist & { _count: { tracks: number } };

function toPlaylistSummary(playlist: PlaylistWithCount): PlaylistSummary {
  return {
    id: playlist.id,
    name: playlist.name,
    createdAt: playlist.createdAt,
    trackCount: playlist._count.tracks,
  };
}

async function findOwnedPlaylist(
  userId: string,
  playlistId: string,
): Promise<Playlist | null> {
  return prisma.playlist.findFirst({
    where: { id: playlistId, userId },
  });
}

export async function listPlaylists(
  userId: string,
): Promise<PlaylistSummary[]> {
  const playlists: PlaylistWithCount[] = await prisma.playlist.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { tracks: true } } },
  });
  return playlists.map(toPlaylistSummary);
}

export async function createPlaylist(
  userId: string,
  name: string,
): Promise<PlaylistSummary> {
  const playlist: PlaylistWithCount = await prisma.playlist.create({
    data: { userId, name },
    include: { _count: { select: { tracks: true } } },
  });
  return toPlaylistSummary(playlist);
}

export async function getPlaylistForUser(
  userId: string,
  playlistId: string,
): Promise<PlaylistDetail | null> {
  const playlist: (Playlist & {
    tracks: Array<PlaylistTrack & { track: Track }>;
  }) | null = await prisma.playlist.findFirst({
    where: { id: playlistId, userId },
    include: {
      tracks: {
        orderBy: { position: "asc" },
        include: { track: true },
      },
    },
  });

  if (playlist === null) {
    return null;
  }

  return {
    id: playlist.id,
    name: playlist.name,
    createdAt: playlist.createdAt,
    tracks: playlist.tracks.map(
      (entry: PlaylistTrack & { track: Track }) => ({
        playlistTrackId: entry.id,
        position: entry.position,
        track: entry.track,
      }),
    ),
  };
}

export async function addTrackToPlaylist(
  userId: string,
  playlistId: string,
  trackId: string,
): Promise<PlaylistTrack> {
  const playlist: Playlist | null = await findOwnedPlaylist(
    userId,
    playlistId,
  );
  if (playlist === null) {
    throw new PlaylistNotFoundError();
  }

  const track: Track | null = await prisma.track.findUnique({
    where: { id: trackId },
  });
  if (track === null) {
    throw new TrackNotFoundError();
  }

  const lastEntry: { position: number } | null =
    await prisma.playlistTrack.findFirst({
      where: { playlistId },
      orderBy: { position: "desc" },
      select: { position: true },
    });
  const position: number = (lastEntry?.position ?? 0) + 1;

  try {
    return await prisma.playlistTrack.create({
      data: { playlistId, trackId, position },
    });
  } catch (error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new PlaylistTrackAlreadyExistsError();
    }
    throw error;
  }
}

export async function removeTrackFromPlaylist(
  userId: string,
  playlistId: string,
  trackId: string,
): Promise<void> {
  const playlist: Playlist | null = await findOwnedPlaylist(
    userId,
    playlistId,
  );
  if (playlist === null) {
    throw new PlaylistNotFoundError();
  }

  const deleted: { count: number } =
    await prisma.playlistTrack.deleteMany({
      where: { playlistId, trackId },
    });
  if (deleted.count === 0) {
    throw new PlaylistTrackNotFoundError();
  }
}

export async function deletePlaylist(
  userId: string,
  playlistId: string,
): Promise<void> {
  const deleted: { count: number } = await prisma.playlist.deleteMany({
    where: { id: playlistId, userId },
  });
  if (deleted.count === 0) {
    throw new PlaylistNotFoundError();
  }
}
