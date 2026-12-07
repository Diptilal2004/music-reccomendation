import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useState, type FormEvent, type JSX } from "react";

import { createPlaylist, fetchPlaylists } from "../api/playlists";
import type { PlaylistSummary } from "../api/types";
import {
  EmptyState,
  ErrorMessage,
  ErrorState,
  LoadingState,
} from "../components/StateViews";
import { CoverArt } from "../components/TrackCover";
import { formatDate } from "../lib/format";
import { navigate } from "../lib/router";

export function PlaylistsPage(): JSX.Element {
  const queryClient: ReturnType<typeof useQueryClient> = useQueryClient();
  const [name, setName] = useState<string>("");

  const playlistsQuery: UseQueryResult<PlaylistSummary[]> =
    useQuery<PlaylistSummary[]>({
      queryKey: ["playlists"],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchPlaylists(signal),
    });

  const createMutation: UseMutationResult<PlaylistSummary, Error, string> =
    useMutation<PlaylistSummary, Error, string>({
      mutationFn: (playlistName: string) => createPlaylist(playlistName),
      onSuccess: (playlist: PlaylistSummary) => {
        setName("");
        void queryClient.invalidateQueries({ queryKey: ["playlists"] });
        navigate(`/playlists/${encodeURIComponent(playlist.id)}`);
      },
    });

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const trimmed: string = name.trim();
    if (trimmed !== "") {
      createMutation.mutate(trimmed);
    }
  };

  const playlists: PlaylistSummary[] = playlistsQuery.data ?? [];

  return (
    <div>
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Your playlists</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Create a playlist, then add songs from any song page.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="mt-6 flex flex-col gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 sm:flex-row sm:items-center sm:p-5"
      >
        <label htmlFor="new-playlist-name" className="sr-only">
          New playlist name
        </label>
        <input
          id="new-playlist-name"
          type="text"
          required
          maxLength={100}
          value={name}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
            setName(event.target.value);
          }}
          placeholder="New playlist name…"
          className="flex-1 rounded-full border border-neutral-700 bg-neutral-950 px-5 py-3 text-sm text-white placeholder-neutral-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={createMutation.isPending || name.trim() === ""}
          className="rounded-full bg-emerald-500 px-6 py-3 text-sm font-bold text-neutral-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {createMutation.isPending ? "Creating…" : "Create playlist"}
        </button>
      </form>

      {createMutation.isError && (
        <div className="mt-4">
          <ErrorMessage>{createMutation.error.message}</ErrorMessage>
        </div>
      )}

      <div className="mt-6">
        {playlistsQuery.isPending && (
          <LoadingState message="Loading playlists…" />
        )}

        {playlistsQuery.isError && (
          <ErrorState
            message={playlistsQuery.error.message}
            onRetry={() => {
              void playlistsQuery.refetch();
            }}
          />
        )}

        {playlistsQuery.isSuccess && playlists.length === 0 && (
          <EmptyState
            title="No playlists yet"
            message="Create your first playlist above, then open any song and choose “Add to playlist”."
          />
        )}

        {playlistsQuery.isSuccess && playlists.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {playlists.map((playlist: PlaylistSummary) => (
              <button
                key={playlist.id}
                type="button"
                onClick={() =>
                  navigate(`/playlists/${encodeURIComponent(playlist.id)}`)
                }
                className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5 text-left transition-colors hover:border-emerald-700"
              >
                <CoverArt
                  seed={playlist.id}
                  label={playlist.name}
                  className="h-12 w-12 text-lg"
                />
                <span className="mt-4 block font-semibold text-white">
                  {playlist.name}
                </span>
                <span className="mt-1 block text-sm text-neutral-400">
                  {playlist.trackCount} track
                  {playlist.trackCount === 1 ? "" : "s"} · created{" "}
                  {formatDate(playlist.createdAt)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
