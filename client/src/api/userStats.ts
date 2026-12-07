import { requestJson } from "./client";
import type { UserStats } from "./types";

export function fetchMyStats(signal?: AbortSignal): Promise<UserStats> {
  return requestJson<UserStats>("/api/me/stats", {
    ...(signal !== undefined ? { signal } : {}),
  });
}
