import { requestJson } from "./client";
import type {
  Interaction,
  InteractionType,
  LikesResponse,
} from "./types";

export function createInteraction(
  trackId: string,
  type: InteractionType,
): Promise<Interaction> {
  return requestJson<{ interaction: Interaction }>("/api/interactions", {
    method: "POST",
    body: { trackId, type },
  }).then((data: { interaction: Interaction }) => data.interaction);
}

export function fetchLikedSongs(signal?: AbortSignal): Promise<LikesResponse> {
  return requestJson<LikesResponse>("/api/me/likes", {
    ...(signal !== undefined ? { signal } : {}),
  });
}
