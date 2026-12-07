import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { JSX } from "react";

import {
  deletePlaylist,
  fetchPlaylist,
  removeTrackFromPlaylist,
} from "../api/playlists";
import type { PlaylistDetail } from "../api/types";
import { TrackCard } from "../components/TrackCard";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/StateViews";
import { navigate } from "../lib/router";

export function PlaylistDetailPage({
  playlistId,
}: {
  playlistId: string;
}): JSX.Element {
  const queryClient: ReturnType<typeof useQueryClient> = useQueryClient();

  const playlistQuery: UseQueryResult<PlaylistDetail> =
    useQuery<PlaylistDetail>({
      queryKey: ["playlist", playlistId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchPlaylist(playlistId, signal),
    });

  const invalidatePlaylistQueries = (): void => {
    void queryClient.invalidateQueries({
      queryKey: ["playlist", playlistId],
    });
    void queryClient.invalidateQueries({ queryKey: ["playlists"] });
  };

  const removeMutation: UseMutationResult<void, Error, string> = useMutation<
    void,
    Error,
    string
  >({
    mutationFn: (trackId: string) =>
      removeTrackFromPlaylist(playlistId, trackId),
    onSuccess: invalidatePlaylistQueries,
  });

  const deleteMutation: UseMutationResult<void, Error, void> = useMutation<
    void,
    Error,
    void
  >({
    mutationFn: () => deletePlaylist(playlistId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["playlists"] });
      queryClient.removeQueries({ queryKey: ["playlist", playlistId] });
      navigate("/playlists");
    },
  });

  if (playlistQuery.isPending) {
    return <LoadingState message="Loading playlist…" />;
  }

  if (playlistQuery.isError) {
    return (
      <ErrorState
        message={playlistQuery.error.message}
        onRetry={() => {
          void playlistQuery.refetch();
        }}
      />
    );
  }

  const playlist: PlaylistDetail = playlistQuery.data;

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate("/playlists")}
        className="text-sm font-medium text-emerald-300 hover:underline"
      >
        ← All playlists
      </button>

      <header className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{playlist.name}</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {playlist.tracks.length} track
            {playlist.tracks.length === 1 ? "" : "s"}
          </p>
        </div>
        <button
          type="button"
          disabled={deleteMutation.isPending}
          onClick={() => {
            if (
              window.confirm(
                `Delete playlist "${playlist.name}"? This cannot be undone.`,
              )
            ) {
              deleteMutation.mutate();
            }
          }}
          className="rounded-full border border-red-900 px-4 py-2 text-sm font-medium text-red-300 hover:bg-red-950 disabled:opacity-50"
        >
          Delete playlist
        </button>
      </header>

      {removeMutation.isError && (
        <p className="mt-4 text-sm text-red-300" role="alert">
          {removeMutation.error.message}
        </p>
      )}
      {deleteMutation.isError && (
        <p className="mt-4 text-sm text-red-300" role="alert">
          {deleteMutation.error.message}
        </p>
      )}

      <div className="mt-6">
        {playlist.tracks.length === 0 ? (
          <EmptyState
            title="This playlist is empty"
            message="Open any song and use “Add to playlist” to start filling it."
            actionLabel="Find songs"
            onAction={() => navigate("/search")}
          />
        ) : (
          <div className="space-y-4">
            {playlist.tracks.map((entry) => (
              <TrackCard
                key={entry.playlistTrackId}
                track={entry.track}
                footer={
                  <button
                    type="button"
                    disabled={
                      removeMutation.isPending &&
                      removeMutation.variables === entry.track.id
                    }
                    onClick={() => removeMutation.mutate(entry.track.id)}
                    className="rounded-full border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:bg-neutral-800 disabled:opacity-50"
                  >
                    Remove
                  </button>
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
