import type {
  Interaction,
  InteractionType,
  Track,
} from "@prisma/client";

import { prisma } from "../lib/prisma.js";

export class TrackNotFoundError extends Error {
  public constructor() {
    super("Track not found");
    this.name = "TrackNotFoundError";
  }
}

export async function createInteraction(
  userId: string,
  input: { trackId: string; type: InteractionType },
): Promise<Interaction> {
  const track: Track | null = await prisma.track.findUnique({
    where: { id: input.trackId },
  });
  if (track === null) {
    throw new TrackNotFoundError();
  }

  return prisma.interaction.create({
    data: {
      userId,
      trackId: input.trackId,
      type: input.type,
    },
  });
}

export interface LikedTrack {
  track: Track;
  likedAt: Date;
}

/**
 * The user's currently liked tracks: a track counts as liked when
 * its most recent interaction is a LIKE (a later DISLIKE undoes
 * it). Ordered most recently liked first.
 */
export interface LikedTrackStatsInput {
  genres: readonly string[];
  energy: number;
  valence: number;
}

export interface LikedSongsStats {
  topGenres: Array<{ genre: string; count: number }>;
  averageEnergy: number | null;
  averageValence: number | null;
}

/**
 * Pure aggregation over liked tracks: genre counts across the
 * liked catalogue (most frequent first, name tie-break) and mean
 * energy/valence (null when nothing is liked).
 */
export function computeLikedStats(
  tracks: readonly LikedTrackStatsInput[],
): LikedSongsStats {
  if (tracks.length === 0) {
    return { topGenres: [], averageEnergy: null, averageValence: null };
  }

  const genreCounts: Map<string, number> = new Map();
  let energyTotal = 0;
  let valenceTotal = 0;
  for (const track of tracks) {
    energyTotal += track.energy;
    valenceTotal += track.valence;
    for (const genre of track.genres) {
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
    }
  }

  const topGenres: Array<{ genre: string; count: number }> = [
    ...genreCounts.entries(),
  ]
    .map(([genre, count]: [string, number]) => ({ genre, count }))
    .sort(
      (left, right) =>
        right.count - left.count ||
        (left.genre < right.genre ? -1 : left.genre > right.genre ? 1 : 0),
    );

  return {
    topGenres,
    averageEnergy: energyTotal / tracks.length,
    averageValence: valenceTotal / tracks.length,
  };
}

export async function getLikedTracks(
  userId: string,
): Promise<LikedTrack[]> {
  const interactions: Interaction[] = await prisma.interaction.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { trackId: "asc" }],
    select: {
      id: true,
      userId: true,
      trackId: true,
      type: true,
      createdAt: true,
    },
  });

  const likedTrackIds: string[] = [];
  const decidedTrackIds: Set<string> = new Set();
  const likedAtByTrackId: Map<string, Date> = new Map();
  for (const interaction of interactions) {
    if (decidedTrackIds.has(interaction.trackId)) {
      continue;
    }
    decidedTrackIds.add(interaction.trackId);
    if (interaction.type === "LIKE") {
      likedTrackIds.push(interaction.trackId);
      likedAtByTrackId.set(interaction.trackId, interaction.createdAt);
    }
  }

  if (likedTrackIds.length === 0) {
    return [];
  }

  const tracks: Track[] = await prisma.track.findMany({
    where: { id: { in: likedTrackIds } },
  });
  const tracksById: Map<string, Track> = new Map(
    tracks.map((track: Track) => [track.id, track] as const),
  );

  const liked: LikedTrack[] = [];
  for (const trackId of likedTrackIds) {
    const track: Track | undefined = tracksById.get(trackId);
    const likedAt: Date | undefined = likedAtByTrackId.get(trackId);
    if (track !== undefined && likedAt !== undefined) {
      liked.push({ track, likedAt });
    }
  }
  return liked;
}

export interface UserListeningStats extends LikedSongsStats {
  likedSongsCount: number;
  totalInteractions: number;
}

/** Profile-page stats: liked-song genre/energy/valence aggregates. */
export async function getUserListeningStats(
  userId: string,
): Promise<UserListeningStats> {
  const [liked, totalInteractions]: [LikedTrack[], number] =
    await Promise.all([
      getLikedTracks(userId),
      prisma.interaction.count({ where: { userId } }),
    ]);

  const stats: LikedSongsStats = computeLikedStats(
    liked.map((entry: LikedTrack) => entry.track),
  );

  return {
    ...stats,
    likedSongsCount: liked.length,
    totalInteractions,
  };
}
