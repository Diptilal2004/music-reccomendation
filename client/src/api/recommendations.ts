import { requestJson } from "./client";
import type {
  Mood,
  RecommendationMethod,
  RecommendationsResponse,
} from "./types";

export interface RecommendationsParams {
  method: RecommendationMethod;
  mood?: Mood;
  limit: number;
}

export function fetchRecommendations(
  params: RecommendationsParams,
  signal?: AbortSignal,
): Promise<RecommendationsResponse> {
  const query: URLSearchParams = new URLSearchParams({
    method: params.method,
    limit: String(params.limit),
  });
  if (params.mood !== undefined) {
    query.set("mood", params.mood);
  }
  return requestJson<RecommendationsResponse>(
    `/api/recommendations?${query.toString()}`,
    { ...(signal !== undefined ? { signal } : {}) },
  );
}
