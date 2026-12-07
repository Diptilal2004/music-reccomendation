import { requestJson } from "./client";
import type {
  GenresResponse,
  SimilarTracksResponse,
  Track,
  TrackListResponse,
} from "./types";

export interface TrackSearchParams {
  search: string;
  genre?: string;
  page: number;
  limit: number;
}

export function searchTracks(
  params: TrackSearchParams,
  signal?: AbortSignal,
): Promise<TrackListResponse> {
  const query: URLSearchParams = new URLSearchParams({
    page: String(params.page),
    limit: String(params.limit),
  });
  if (params.search.trim() !== "") {
    query.set("search", params.search.trim());
  }
  if (params.genre !== undefined && params.genre !== "") {
    query.set("genre", params.genre);
  }
  return requestJson<TrackListResponse>(`/api/tracks?${query.toString()}`, {
    ...(signal !== undefined ? { signal } : {}),
  });
}

export function fetchTrack(
  trackId: string,
  signal?: AbortSignal,
): Promise<Track> {
  return requestJson<{ track: Track }>(`/api/tracks/${encodeURIComponent(trackId)}`, {
    ...(signal !== undefined ? { signal } : {}),
  }).then((data: { track: Track }) => data.track);
}

export function fetchSimilarTracks(
  trackId: string,
  limit: number,
  signal?: AbortSignal,
): Promise<SimilarTracksResponse> {
  return requestJson<SimilarTracksResponse>(
    `/api/tracks/${encodeURIComponent(trackId)}/similar?limit=${String(limit)}`,
    { ...(signal !== undefined ? { signal } : {}) },
  );
}

export function fetchGenres(signal?: AbortSignal): Promise<GenresResponse> {
  return requestJson<GenresResponse>("/api/genres", {
    ...(signal !== undefined ? { signal } : {}),
  });
}
