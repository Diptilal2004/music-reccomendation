/**
 * Pure plan for the demo seed: one ADMIN account and one regular
 * user with favourite genres, a short interaction history, and a
 * starter playlist. The CLI (seedDemo.ts) persists the plan;
 * keeping the selection logic pure makes it unit-testable.
 */

export interface DemoTrackInput {
  id: string;
  genres: readonly string[];
  popularity: number;
}

export type DemoInteractionType = "PLAY" | "LIKE" | "DISLIKE" | "SKIP";

export interface DemoInteraction {
  trackId: string;
  type: DemoInteractionType;
  createdAt: Date;
}

export interface DemoSeedPlan {
  admin: {
    email: string;
    name: string;
    password: string;
  };
  user: {
    email: string;
    name: string;
    password: string;
    favouriteGenres: string[];
    interactions: DemoInteraction[];
    playlist: {
      name: string;
      trackIds: string[];
    };
  };
}

export const DEMO_ADMIN_EMAIL = "admin@example.com";
export const DEMO_ADMIN_PASSWORD = "admin-password";
export const DEMO_USER_EMAIL = "user@example.com";
export const DEMO_USER_PASSWORD = "demo-password";
export const DEMO_PLAYLIST_NAME = "Demo Mix";

const PREFERRED_GENRES: readonly string[] = ["pop", "rock", "jazz"];
const POSITIVE_TRACK_COUNT = 12;
const NEGATIVE_TRACK_COUNT = 2;
const PLAYLIST_TRACK_COUNT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

function byPopularity(
  left: DemoTrackInput,
  right: DemoTrackInput,
): number {
  return (
    right.popularity - left.popularity ||
    (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
}

function pickFavouriteGenres(tracks: readonly DemoTrackInput[]): string[] {
  const present: Set<string> = new Set(
    tracks.flatMap((track: DemoTrackInput) =>
      track.genres.map((genre: string) => genre.trim()).filter(
        (genre: string) => genre !== "",
      ),
    ),
  );

  const favourites: string[] = PREFERRED_GENRES.filter((genre: string) =>
    present.has(genre),
  );

  if (favourites.length < 3) {
    const frequencies: Map<string, number> = new Map();
    for (const track of tracks) {
      for (const genre of track.genres) {
        const trimmed: string = genre.trim();
        if (trimmed !== "") {
          frequencies.set(trimmed, (frequencies.get(trimmed) ?? 0) + 1);
        }
      }
    }
    const fillers: string[] = [...frequencies.entries()]
      .sort(
        (left: [string, number], right: [string, number]) =>
          right[1] - left[1] ||
          (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0),
      )
      .map(([genre]: [string, number]) => genre)
      .filter((genre: string) => !favourites.includes(genre));
    favourites.push(...fillers);
  }

  return favourites.slice(0, 3);
}

/**
 * Builds the deterministic demo plan from the current catalogue:
 * the demo user favourites up to 3 genres (preferring pop/rock/
 * jazz), likes/plays the 12 most popular tracks from them, also
 * skips/dislikes 2 popular outside-genre tracks, and gets a
 * 5-track starter playlist from the positive tracks.
 */
export function buildDemoSeedPlan(
  tracksInput: readonly DemoTrackInput[],
  options: { baseDate?: Date } = {},
): DemoSeedPlan {
  if (tracksInput.length === 0) {
    throw new Error(
      "Cannot build demo seed: catalogue is empty. Import the dataset first.",
    );
  }

  const baseTime: number = (
    options.baseDate ?? new Date()
  ).getTime();
  const catalogue: DemoTrackInput[] = [...tracksInput].sort(byPopularity);
  const favouriteGenres: string[] = pickFavouriteGenres(catalogue);
  const favouriteSet: Set<string> = new Set(favouriteGenres);

  const matching: DemoTrackInput[] = catalogue.filter(
    (track: DemoTrackInput) =>
      track.genres.some((genre: string) => favouriteSet.has(genre.trim())),
  );
  const positiveTracks: DemoTrackInput[] = (
    matching.length >= POSITIVE_TRACK_COUNT
      ? matching
      : catalogue
  ).slice(0, POSITIVE_TRACK_COUNT);

  const positiveIds: Set<string> = new Set(
    positiveTracks.map((track: DemoTrackInput) => track.id),
  );
  const negativeTracks: DemoTrackInput[] = catalogue
    .filter((track: DemoTrackInput) => !positiveIds.has(track.id))
    .slice(0, NEGATIVE_TRACK_COUNT);

  const interactions: DemoInteraction[] = [];
  positiveTracks.forEach((track: DemoTrackInput, index: number) => {
    interactions.push({
      trackId: track.id,
      type: index % 2 === 0 ? "LIKE" : "PLAY",
      createdAt: new Date(baseTime + (index + 1) * 2 * DAY_MS),
    });
  });
  const negativeTypes: DemoInteractionType[] = ["SKIP", "DISLIKE"];
  negativeTracks.forEach((track: DemoTrackInput, index: number) => {
    interactions.push({
      trackId: track.id,
      type: negativeTypes[index] as DemoInteractionType,
      createdAt: new Date(
        baseTime + (positiveTracks.length + index + 1) * 2 * DAY_MS,
      ),
    });
  });

  return {
    admin: {
      email: DEMO_ADMIN_EMAIL,
      name: "Demo Admin",
      password: DEMO_ADMIN_PASSWORD,
    },
    user: {
      email: DEMO_USER_EMAIL,
      name: "Demo User",
      password: DEMO_USER_PASSWORD,
      favouriteGenres,
      interactions,
      playlist: {
        name: DEMO_PLAYLIST_NAME,
        trackIds: positiveTracks
          .slice(0, PLAYLIST_TRACK_COUNT)
          .map((track: DemoTrackInput) => track.id),
      },
    },
  };
}
