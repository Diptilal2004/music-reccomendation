import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useState, type JSX } from "react";

import { addTrackToPlaylist, fetchPlaylists } from "../api/playlists";
import { fetchSimilarTracks, fetchTrack } from "../api/tracks";
import type {
  PlaylistSummary,
  SimilarTracksResponse,
  Track,
} from "../api/types";
import { InteractionButtons } from "../components/InteractionButtons";
import { TrackCard } from "../components/TrackCard";
import {
  EmptyState,
  ErrorMessage,
  ErrorState,
  LoadingState,
} from "../components/StateViews";
import { usePlayer } from "../player/PlayerContext";
import { TrackCover } from "../components/TrackCover";
import { formatDuration } from "../lib/format";
import { navigate } from "../lib/router";

interface AudioFeatureBar {
  label: string;
  percent: number;
}

function audioFeatureBars(track: Track): AudioFeatureBar[] {
  const percentFromUnit = (value: number): number =>
    Math.min(100, Math.max(0, value * 100));
  return [
    { label: "Danceability", percent: percentFromUnit(track.danceability) },
    { label: "Energy", percent: percentFromUnit(track.energy) },
    {
      label: "Loudness",
      percent: Math.min(100, Math.max(0, ((track.loudness + 60) / 60) * 100)),
    },
    { label: "Speechiness", percent: percentFromUnit(track.speechiness) },
    { label: "Acousticness", percent: percentFromUnit(track.acousticness) },
    {
      label: "Instrumentalness",
      percent: percentFromUnit(track.instrumentalness),
    },
    { label: "Liveness", percent: percentFromUnit(track.liveness) },
    { label: "Valence", percent: percentFromUnit(track.valence) },
    {
      label: "Tempo",
      percent: Math.min(100, Math.max(0, (track.tempo / 200) * 100)),
    },
  ];
}

export function SongPage({ trackId }: { trackId: string }): JSX.Element {
  const queryClient: ReturnType<typeof useQueryClient> = useQueryClient();
  const [playlistFeedback, setPlaylistFeedback] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] =
    useState<string>("");
  const player: ReturnType<typeof usePlayer> = usePlayer();

  const trackQuery: UseQueryResult<Track> = useQuery<Track>({
    queryKey: ["track", trackId],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchTrack(trackId, signal),
  });

  const similarQuery: UseQueryResult<SimilarTracksResponse> =
    useQuery<SimilarTracksResponse>({
      queryKey: ["similar", trackId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchSimilarTracks(trackId, 10, signal),
    });

  const playlistsQuery: UseQueryResult<PlaylistSummary[]> =
    useQuery<PlaylistSummary[]>({
      queryKey: ["playlists"],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchPlaylists(signal),
    });

  const addToPlaylistMutation: UseMutationResult<void, Error, string> =
    useMutation<void, Error, string>({
      mutationFn: (playlistId: string) =>
        addTrackToPlaylist(playlistId, trackId),
      onSuccess: (_data: void, playlistId: string) => {
        setPlaylistFeedback("Added to playlist.");
        void queryClient.invalidateQueries({ queryKey: ["playlists"] });
        void queryClient.invalidateQueries({
          queryKey: ["playlist", playlistId],
        });
      },
      onError: (error: Error) => {
        setPlaylistFeedback(error.message);
      },
    });

  if (trackQuery.isPending) {
    return <LoadingState message="Loading song…" />;
  }

  if (trackQuery.isError) {
    return (
      <ErrorState
        message={trackQuery.error.message}
        onRetry={() => {
          void trackQuery.refetch();
        }}
      />
    );
  }

  const track: Track = trackQuery.data;
  const playlists: PlaylistSummary[] = playlistsQuery.data ?? [];
  const effectivePlaylistId: string =
    selectedPlaylistId !== ""
      ? selectedPlaylistId
      : ((playlists[0]?.id ?? "") as string);

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate("/")}
        className="text-sm font-medium text-emerald-300 hover:underline"
      >
        ← Back to feed
      </button>

      <header className="mt-5 flex items-start gap-5">
        <TrackCover track={track} className="h-28 w-28 text-4xl" />
        <div className="min-w-0">
          <h1 className="text-3xl font-bold">{track.name}</h1>
          <p className="mt-1 text-neutral-300">{track.artists.join(", ")}</p>
          <p className="mt-1 text-sm text-neutral-500">
            {track.album} · {formatDuration(track.durationMs)} · popularity{" "}
            {track.popularity}
            {track.explicit ? " · Explicit" : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {track.genres.map((genre: string) => (
              <span
                key={genre}
                className="rounded-full bg-neutral-800 px-3 py-1 text-xs font-medium text-neutral-200"
              >
                {genre}
              </span>
            ))}
          </div>
        </div>
      </header>

      <section className="mt-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 sm:p-5">
        {player.currentTrack?.id === track.id && player.isOpen ? (
          <iframe
            title={`Spotify player for ${track.name}`}
            src={`https://open.spotify.com/embed/track/${encodeURIComponent(track.id)}`}
            width="100%"
            height="152"
            loading="lazy"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            className="rounded-xl"
          />
        ) : (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <button
              type="button"
              onClick={() => player.openPlayer(track)}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-2xl text-neutral-950 hover:bg-emerald-400"
              aria-label="Open the Spotify player"
            >
              ▶
            </button>
            <p className="text-sm text-neutral-400">
              Open the player to preview this track on Spotify.
            </p>
          </div>
        )}
        {player.playError !== null &&
          player.currentTrack?.id === track.id && (
            <p className="mt-3 text-sm text-red-300" role="alert">
              Player opened, but recording the play failed:{" "}
              {player.playError}
            </p>
          )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <InteractionButtons trackId={track.id} track={track} />
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="add-to-playlist" className="sr-only">
              Playlist
            </label>
            <select
              id="add-to-playlist"
              value={effectivePlaylistId}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) => {
                setSelectedPlaylistId(event.target.value);
                setPlaylistFeedback(null);
              }}
              disabled={playlists.length === 0}
              className="rounded-full border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              {playlists.length === 0 ? (
                <option value="">No playlists yet</option>
              ) : (
                playlists.map((playlist: PlaylistSummary) => (
                  <option key={playlist.id} value={playlist.id}>
                    {playlist.name}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={
                playlists.length === 0 ||
                effectivePlaylistId === "" ||
                addToPlaylistMutation.isPending
              }
              onClick={() => addToPlaylistMutation.mutate(effectivePlaylistId)}
              className="rounded-full border border-emerald-700 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-950 disabled:opacity-50"
            >
              Add to playlist
            </button>
          </div>
        </div>
        {playlistFeedback !== null && (
          <p className="mt-3 text-sm text-neutral-300" role="status">
            {playlistFeedback}
          </p>
        )}
        {playlistsQuery.isError && (
          <div className="mt-3">
            <ErrorMessage>
              Could not load your playlists: {playlistsQuery.error.message}
            </ErrorMessage>
          </div>
        )}
      </section>

      <section className="mt-6 grid gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {audioFeatureBars(track).map((feature: AudioFeatureBar) => (
          <div key={feature.label}>
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>{feature.label}</span>
              <span>{Math.round(feature.percent)}%</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-800">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${String(feature.percent)}%` }}
              />
            </div>
          </div>
        ))}
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-bold">Similar songs</h2>
        <div className="mt-4">
          {similarQuery.isPending && (
            <LoadingState message="Finding similar songs…" />
          )}
          {similarQuery.isError && (
            <ErrorState
              message={similarQuery.error.message}
              onRetry={() => {
                void similarQuery.refetch();
              }}
            />
          )}
          {similarQuery.isSuccess &&
            similarQuery.data.similar.length === 0 && (
              <EmptyState
                title="No similar songs yet"
                message="We couldn't find similar tracks for this song in the catalogue."
              />
            )}
          {similarQuery.isSuccess &&
            similarQuery.data.similar.length > 0 && (
              <div className="space-y-4">
                {similarQuery.data.similar.map((item) => (
                  <TrackCard
                    key={item.track.id}
                    track={item.track}
                    footer={
                      <span className="rounded-full bg-neutral-800 px-3 py-1 text-xs font-medium text-emerald-300">
                        {Math.round(item.score * 100)}% match
                      </span>
                    }
                  />
                ))}
              </div>
            )}
        </div>
      </section>
    </div>
  );
}
