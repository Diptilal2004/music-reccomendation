import { requestJson } from "./client";
import type { PlaylistDetail, PlaylistSummary } from "./types";

export function fetchPlaylists(signal?: AbortSignal): Promise<PlaylistSummary[]> {
  return requestJson<{ playlists: PlaylistSummary[] }>("/api/playlists", {
    ...(signal !== undefined ? { signal } : {}),
  }).then((data: { playlists: PlaylistSummary[] }) => data.playlists);
}

export function createPlaylist(name: string): Promise<PlaylistSummary> {
  return requestJson<{ playlist: PlaylistSummary }>("/api/playlists", {
    method: "POST",
    body: { name },
  }).then((data: { playlist: PlaylistSummary }) => data.playlist);
}

export function fetchPlaylist(
  playlistId: string,
  signal?: AbortSignal,
): Promise<PlaylistDetail> {
  return requestJson<{ playlist: PlaylistDetail }>(
    `/api/playlists/${encodeURIComponent(playlistId)}`,
    { ...(signal !== undefined ? { signal } : {}) },
  ).then((data: { playlist: PlaylistDetail }) => data.playlist);
}

export function addTrackToPlaylist(
  playlistId: string,
  trackId: string,
): Promise<void> {
  return requestJson<unknown>(
    `/api/playlists/${encodeURIComponent(playlistId)}/tracks`,
    { method: "POST", body: { trackId } },
  ).then(() => undefined);
}

export function removeTrackFromPlaylist(
  playlistId: string,
  trackId: string,
): Promise<void> {
  return requestJson<unknown>(
    `/api/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(trackId)}`,
    { method: "DELETE" },
  ).then(() => undefined);
}

export function deletePlaylist(playlistId: string): Promise<void> {
  return requestJson<unknown>(
    `/api/playlists/${encodeURIComponent(playlistId)}`,
    { method: "DELETE" },
  ).then(() => undefined);
}
