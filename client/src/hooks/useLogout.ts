import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";

import { logout } from "../api/auth";
import { navigate } from "../lib/router";

/**
 * Logs out without touching the mutation cache: `queryClient.clear()`
 * inside a mutation callback destroys the in-flight mutation and
 * every mounted observer at once (the old crash). Instead we cancel
 * in-flight queries, surgically remove cached queries, then leave
 * the authenticated area — the `["me"]` observer refetches, gets a
 * 401, and App renders the auth page.
 */
export function useLogout(): UseMutationResult<void, Error, void> {
  const queryClient: ReturnType<typeof useQueryClient> = useQueryClient();

  return useMutation<void, Error, void>({
    mutationFn: () => logout(),
    onSettled: async () => {
      await queryClient.cancelQueries();
      queryClient.removeQueries();
      navigate("/");
    },
  });
}
