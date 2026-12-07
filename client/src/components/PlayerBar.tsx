import type { JSX } from "react";

import type { Track } from "../api/types";
import { usePlayer } from "../player/PlayerContext";
import { navigate } from "../lib/router";
import { InteractionButtons } from "./InteractionButtons";
import { TrackCover } from "./TrackCover";

/**
 * Persistent bottom player bar: stays mounted across pages, with
 * the Spotify embed expandable inline. Opening a track here is
 * what records the PLAY interaction (see PlayerContext).
 */
export function PlayerBar(): JSX.Element | null {
  const player: ReturnType<typeof usePlayer> = usePlayer();
  const track: Track | null = player.currentTrack;

  if (track === null) {
    return null;
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-neutral-800 bg-neutral-950/95 shadow-2xl backdrop-blur">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {player.isOpen && (
          <div className="pt-3">
            <iframe
              title={`Spotify player for ${track.name}`}
              src={`https://open.spotify.com/embed/track/${encodeURIComponent(track.id)}`}
              width="100%"
              height="152"
              loading="lazy"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              className="rounded-xl"
            />
            {player.playError !== null && (
              <p className="pb-2 text-xs text-red-300" role="alert">
                Player opened, but recording the play failed:{" "}
                {player.playError}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center gap-3 py-3">
          <TrackCover track={track} className="h-11 w-11 text-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {track.name}
            </p>
            <p className="truncate text-xs text-neutral-400">
              {track.artists.join(", ")}
            </p>
          </div>

          <div className="hidden sm:block">
            <InteractionButtons trackId={track.id} track={track} />
          </div>

          <button
            type="button"
            onClick={() => navigate(`/tracks/${encodeURIComponent(track.id)}`)}
            className="rounded-full border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-800"
          >
            Details
          </button>
          <button
            type="button"
            onClick={player.toggleOpen}
            aria-label={player.isOpen ? "Collapse player" : "Expand player"}
            aria-expanded={player.isOpen}
            className="rounded-full border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:bg-neutral-800"
          >
            {player.isOpen ? "▾" : "▴"}
          </button>
          <button
            type="button"
            onClick={player.closePlayer}
            aria-label="Close player"
            className="rounded-full border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:bg-neutral-800"
          >
            ✕
          </button>
        </div>

        <div className="pb-3 sm:hidden">
          <InteractionButtons trackId={track.id} track={track} />
        </div>
      </div>
    </div>
  );
}
