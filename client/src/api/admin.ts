import { requestJson } from "./client";
import type { AdminEvaluation } from "./types";

export function fetchAdminEvaluation(
  signal?: AbortSignal,
): Promise<AdminEvaluation | null> {
  return requestJson<{ evaluation: AdminEvaluation | null }>(
    "/api/admin/evaluation",
    { ...(signal !== undefined ? { signal } : {}) },
  ).then(
    (data: { evaluation: AdminEvaluation | null }) => data.evaluation,
  );
}
