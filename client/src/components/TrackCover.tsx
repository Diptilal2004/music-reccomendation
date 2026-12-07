import type { JSX } from "react";

import type { Track } from "../api/types";

function hashString(value: string): number {
  let hash: number = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + (value.charCodeAt(index) as number)) >>> 0;
  }
  return hash;
}

function initialsFor(label: string): string {
  const words: string[] = label
    .split(/[^A-Za-z0-9]+/)
    .filter((word: string) => word !== "");
  const initials: string = words
    .slice(0, 2)
    .map((word: string) => (word[0] as string).toUpperCase())
    .join("");
  return initials === "" ? "♪" : initials;
}

/**
 * Deterministic generated cover art: the catalogue has no artwork,
 * so each track gets a stable gradient (hue derived from its id)
 * with its initials — the same everywhere the track appears.
 */
export function CoverArt({
  seed,
  label,
  className = "h-14 w-14 text-xl",
}: {
  seed: string;
  label: string;
  className?: string;
}): JSX.Element {
  const hash: number = hashString(seed);
  const hue: number = hash % 360;
  const hue2: number = (hue + 45 + (hash % 40)) % 360;

  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl font-bold text-white shadow-inner ${className}`}
      style={{
        backgroundImage: `linear-gradient(135deg, hsl(${String(hue)} 65% 42%), hsl(${String(hue2)} 70% 28%))`,
      }}
    >
      {initialsFor(label)}
    </div>
  );
}

export function TrackCover({
  track,
  className,
}: {
  track: Track;
  className?: string;
}): JSX.Element {
  return (
    <CoverArt
      seed={track.id}
      label={track.name}
      {...(className !== undefined ? { className } : {})}
    />
  );
}
