import type { JSX, ReactNode } from "react";

import type { Track } from "../api/types";
import { usePlayer } from "../player/PlayerContext";
import { formatDuration } from "../lib/format";
import { navigate } from "../lib/router";
import { InteractionButtons } from "./InteractionButtons";
import { TrackCover } from "./TrackCover";

export function TrackCard({
  track,
  reason,
  footer,
}: {
  track: Track;
  reason?: string;
  footer?: ReactNode;
}): JSX.Element {
  const player: ReturnType<typeof usePlayer> = usePlayer();

  const openSong: () => void = () => {
    navigate(`/tracks/${encodeURIComponent(track.id)}`);
  };

  return (
    <article className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-sm transition-colors hover:border-neutral-700 sm:p-5">
      <div className="flex items-start gap-4">
        <TrackCover track={track} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openSong}
              className="text-left font-semibold text-white hover:text-emerald-300 hover:underline"
            >
              {track.name}
            </button>
            {track.explicit && (
              <span className="rounded bg-neutral-700 px-1.5 py-0.5 text-[10px] font-bold text-neutral-200">
                E
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-sm text-neutral-300">
            {track.artists.join(", ")}
          </p>
          <p className="truncate text-xs text-neutral-500">
            {track.album} · {formatDuration(track.durationMs)} · popularity{" "}
            {track.popularity}
          </p>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {track.genres.slice(0, 4).map((genre: string) => (
              <span
                key={genre}
                className="rounded-full bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-neutral-300"
              >
                {genre}
              </span>
            ))}
          </div>

          <div
            className="mt-3 h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-neutral-800"
            role="img"
            aria-label={`Popularity ${String(track.popularity)} of 100`}
          >
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${String(Math.min(100, Math.max(0, track.popularity)))}%` }}
            />
          </div>
        </div>
      </div>

      {reason !== undefined && (
        <p className="mt-4 rounded-lg bg-neutral-950/60 px-3 py-2 text-sm text-neutral-300">
          <span className="font-semibold text-emerald-400">Why this?</span>{" "}
          {reason}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <InteractionButtons trackId={track.id} track={track} />
        <div className="flex items-center gap-2">
          {footer}
          <button
            type="button"
            onClick={() => player.openPlayer(track)}
            className="rounded-full bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-neutral-950 hover:bg-emerald-400"
          >
            ▶ Play
          </button>
        </div>
      </div>
    </article>
  );
}
