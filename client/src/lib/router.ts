import { useEffect, useState } from "react";

export type Route =
  | { name: "home" }
  | { name: "search" }
  | { name: "track"; trackId: string }
  | { name: "playlists" }
  | { name: "playlist"; playlistId: string }
  | { name: "liked" }
  | { name: "profile" }
  | { name: "admin" };

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Tiny hash router (no router dependency): routes live in
 * `location.hash` (`#/tracks/:id`), so back/forward buttons work
 * and deep links need no server rewrites.
 */
export function parseHash(hash: string): Route {
  const path: string = hash.replace(/^#\/?/, "");
  const parts: string[] = path.split("/").filter((part: string) => part !== "");

  if (parts[0] === "search") {
    return { name: "search" };
  }
  if (parts[0] === "liked") {
    return { name: "liked" };
  }
  if (parts[0] === "profile") {
    return { name: "profile" };
  }
  if (parts[0] === "admin") {
    return { name: "admin" };
  }
  if (parts[0] === "playlists") {
    const playlistId: string | undefined = parts[1];
    return playlistId !== undefined && playlistId !== ""
      ? { name: "playlist", playlistId: decodeSegment(playlistId) }
      : { name: "playlists" };
  }
  if (parts[0] === "tracks") {
    const trackId: string | undefined = parts[1];
    return trackId !== undefined && trackId !== ""
      ? { name: "track", trackId: decodeSegment(trackId) }
      : { name: "home" };
  }
  return { name: "home" };
}

export function navigate(path: string): void {
  const target: string = path.startsWith("#")
    ? path
    : `#${path.startsWith("/") ? path : `/${path}`}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() =>
    parseHash(window.location.hash),
  );

  useEffect(() => {
    const onHashChange: () => void = () => {
      setRoute(parseHash(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  return route;
}
