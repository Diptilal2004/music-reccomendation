import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useState, type JSX } from "react";

import { fetchGenres } from "../api/tracks";
import { updateFavouriteGenres } from "../api/auth";
import type { GenresResponse, User } from "../api/types";
import { GenrePicker } from "../components/GenrePicker";
import {
  EmptyState,
  ErrorMessage,
  ErrorState,
  LoadingState,
} from "../components/StateViews";
import { ME_QUERY_KEY } from "../hooks/useCurrentUser";
import { useLogout } from "../hooks/useLogout";

const MIN_GENRES = 3;

export function GenreOnboardingPage({ user }: { user: User }): JSX.Element {
  const queryClient: ReturnType<typeof useQueryClient> = useQueryClient();
  const [selected, setSelected] = useState<string[]>([
    ...user.favouriteGenres,
  ]);

  const genresQuery: UseQueryResult<GenresResponse> = useQuery<GenresResponse>({
    queryKey: ["genres"],
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchGenres(signal),
  });

  const saveMutation: UseMutationResult<User, Error, string[]> = useMutation<
    User,
    Error,
    string[]
  >({
    mutationFn: (genres: string[]) => updateFavouriteGenres(genres),
    onSuccess: (updatedUser: User) => {
      queryClient.setQueryData<User>(ME_QUERY_KEY, updatedUser);
    },
  });

  const logoutMutation: ReturnType<typeof useLogout> = useLogout();

  const genreNames: string[] = (
    genresQuery.data?.genres ?? []
  ).map((entry) => entry.genre);

  // On a tiny catalogue with fewer than MIN_GENRES genres overall,
  // requiring MIN_GENRES picks would deadlock onboarding.
  const requiredGenres: number =
    genresQuery.data !== undefined
      ? Math.min(MIN_GENRES, genreNames.length)
      : MIN_GENRES;

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <p className="text-lg font-bold text-emerald-400">♪ MusicReco</p>
          <button
            type="button"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
            className="rounded-full border border-neutral-700 px-4 py-2 text-sm text-neutral-200 hover:bg-neutral-800 disabled:opacity-50"
          >
            Log out
          </button>
        </div>

        <section className="mt-10 rounded-2xl border border-neutral-800 bg-neutral-900 p-6 sm:p-8">
          <h1 className="text-2xl font-bold">Pick your genres</h1>
          <p className="mt-2 text-sm text-neutral-400">
            Choose at least {requiredGenres} genres you love — we'll use them
            to personalise your feed from day one. You picked{" "}
            <span className="font-semibold text-emerald-300">
              {selected.length}
            </span>{" "}
            so far.
          </p>

          {saveMutation.isError && (
            <div className="mt-5">
              <ErrorMessage>{saveMutation.error.message}</ErrorMessage>
            </div>
          )}

          <div className="mt-6">
            {genresQuery.isPending && (
              <LoadingState message="Loading genres…" />
            )}

            {genresQuery.isError && (
              <ErrorState
                message={genresQuery.error.message}
                onRetry={() => {
                  void genresQuery.refetch();
                }}
              />
            )}

            {genresQuery.isSuccess && genreNames.length === 0 && (
              <EmptyState
                title="No genres available yet"
                message="The catalogue has no genre-tagged tracks yet. Check back after the dataset is imported."
              />
            )}

            {genresQuery.isSuccess && genreNames.length > 0 && (
              <GenrePicker
                genres={genreNames}
                selected={selected}
                onChange={setSelected}
              />
            )}
          </div>

          <button
            type="button"
            disabled={
              selected.length < requiredGenres ||
              saveMutation.isPending ||
              genresQuery.isPending
            }
            onClick={() => saveMutation.mutate(selected)}
            className="mt-8 w-full rounded-full bg-emerald-500 py-3 text-sm font-bold text-neutral-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:px-8"
          >
            {saveMutation.isPending
              ? "Saving…"
              : selected.length < requiredGenres
                ? `Pick ${String(requiredGenres - selected.length)} more genre${requiredGenres - selected.length === 1 ? "" : "s"}`
                : "Continue to your feed"}
          </button>
        </section>
      </div>
    </main>
  );
}
