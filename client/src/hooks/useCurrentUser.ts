import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { fetchMe } from "../api/auth";
import { isApiErrorWithStatus } from "../api/client";
import type { User } from "../api/types";

export const ME_QUERY_KEY = ["me"] as const;

export function useCurrentUser(): UseQueryResult<User> {
  return useQuery<User>({
    queryKey: ME_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchMe(signal),
    retry: (failureCount: number, error: unknown) =>
      !isApiErrorWithStatus(error, 401) && failureCount < 2,
  });
}
