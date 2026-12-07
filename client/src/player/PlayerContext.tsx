import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type JSX,
  type ReactNode,
} from "react";

import type { Track } from "../api/types";
import { useRecordInteraction } from "../hooks/useInteractions";

export interface PlayerContextValue {
  currentTrack: Track | null;
  isOpen: boolean;
  playError: string | null;
  openPlayer: (track: Track) => void;
  closePlayer: () => void;
  toggleOpen: () => void;
}

const PlayerContext: React.Context<PlayerContextValue | null> =
  createContext<PlayerContextValue | null>(null);

/**
 * Global player state. Opening a track records exactly one PLAY
 * (when the track changes), shows the persistent player bar, and
 * expands the Spotify embed. The bar survives page navigation
 * because App mounts this provider around the whole authed layout.
 */
export function PlayerProvider({ children }: { children: ReactNode }): JSX.Element {
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const recordInteraction: ReturnType<typeof useRecordInteraction> =
    useRecordInteraction();

  const openPlayer = useCallback(
    (track: Track): void => {
      if (currentTrack?.id !== track.id) {
        setPlayError(null);
        recordInteraction.mutate(
          { trackId: track.id, type: "PLAY" },
          {
            onError: (error: Error) => {
              setPlayError(error.message);
            },
          },
        );
      }
      setCurrentTrack(track);
      setIsOpen(true);
    },
    [currentTrack, recordInteraction],
  );

  const closePlayer = useCallback((): void => {
    setCurrentTrack(null);
    setIsOpen(false);
    setPlayError(null);
  }, []);

  const toggleOpen = useCallback((): void => {
    setIsOpen((previous: boolean) => !previous);
  }, []);

  const value: PlayerContextValue = useMemo(
    () => ({
      currentTrack,
      isOpen,
      playError,
      openPlayer,
      closePlayer,
      toggleOpen,
    }),
    [currentTrack, isOpen, playError, openPlayer, closePlayer, toggleOpen],
  );

  return (
    <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const context: PlayerContextValue | null = useContext(PlayerContext);
  if (context === null) {
    throw new Error("usePlayer must be used inside PlayerProvider");
  }
  return context;
}
