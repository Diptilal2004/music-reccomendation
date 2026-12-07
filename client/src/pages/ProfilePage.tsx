import {
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { JSX } from "react";

import { fetchMyStats } from "../api/userStats";
import type { GenreCountEntry, User, UserStats } from "../api/types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/StateViews";
import { navigate } from "../lib/router";

function formatAverage(value: number | null): string {
  return value === null ? "—" : `${String(Math.round(value * 100))}%`;
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}): JSX.Element {
  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </p>
      <p className="mt-1.5 text-2xl font-bold text-white">{value}</p>
      {hint !== undefined && (
        <p className="mt-0.5 text-xs text-neutral-500">{hint}</p>
      )}
    </div>
  );
}

export function ProfilePage({ user }: { user: User }): JSX.Element {
  const statsQuery: UseQueryResult<UserStats> = useQuery<UserStats>({
    queryKey: ["me-stats"],
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchMyStats(signal),
  });

  if (statsQuery.isPending) {
    return <LoadingState message="Loading your profile…" />;
  }

  if (statsQuery.isError) {
    return (
      <ErrorState
        message={statsQuery.error.message}
        onRetry={() => {
          void statsQuery.refetch();
        }}
      />
    );
  }

  const stats: UserStats = statsQuery.data;
  const maxGenreCount: number = stats.topGenres.reduce(
    (maximum: number, entry: GenreCountEntry) =>
      Math.max(maximum, entry.count),
    0,
  );

  return (
    <div>
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">{user.name}</h1>
        <p className="mt-1 text-sm text-neutral-400">
          {user.email} · {user.role}
          {user.isSynthetic ? " · synthetic user" : ""}
        </p>
      </header>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Liked songs" value={String(stats.likedSongsCount)} />
        <StatCard
          label="Total interactions"
          value={String(stats.totalInteractions)}
        />
        <StatCard
          label="Average energy"
          value={formatAverage(stats.averageEnergy)}
          hint={
            stats.averageEnergy !== null
              ? `of liked songs (${stats.averageEnergy.toFixed(2)} / 1)`
              : "like a song to see this"
          }
        />
        <StatCard
          label="Average valence"
          value={formatAverage(stats.averageValence)}
          hint={
            stats.averageValence !== null
              ? `of liked songs (${stats.averageValence.toFixed(2)} / 1)`
              : "like a song to see this"
          }
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
          <h2 className="font-semibold">Favourite genres</h2>
          <p className="mt-1 text-xs text-neutral-500">
            From your onboarding picks — used for genre-only ranking before
            you have listening history.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {stats.favouriteGenres.length === 0 ? (
              <p className="text-sm text-neutral-400">No favourites set.</p>
            ) : (
              stats.favouriteGenres.map((genre: string) => (
                <span
                  key={genre}
                  className="rounded-full bg-emerald-950 px-3 py-1.5 text-sm font-medium text-emerald-300"
                >
                  {genre}
                </span>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
          <h2 className="font-semibold">Top genres from liked songs</h2>
          {stats.topGenres.length === 0 ? (
            <p className="mt-3 text-sm text-neutral-400">
              No liked songs yet — like a few tracks and your top genres will
              appear here.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {stats.topGenres.map((entry: GenreCountEntry) => (
                <li key={entry.genre}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-neutral-100">
                      {entry.genre}
                    </span>
                    <span className="text-neutral-400">
                      {entry.count} song{entry.count === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-neutral-800">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{
                        width: `${maxGenreCount === 0 ? 0 : (entry.count / maxGenreCount) * 100}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {stats.likedSongsCount === 0 && (
        <div className="mt-6">
          <EmptyState
            title="No liked songs yet"
            message="Tap ♥ Like on songs in your feed or search results — they'll shape your top genres, average energy, and average valence here."
            actionLabel="Go to your feed"
            onAction={() => navigate("/")}
          />
        </div>
      )}
    </div>
  );
}
