import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";

import { createInteraction } from "../api/interactions";
import type {
  Interaction,
  InteractionType,
  LikesResponse,
  RecommendationsResponse,
  Track,
} from "../api/types";

export interface RecordInteractionInput {
  trackId: string;
  type: InteractionType;
  /** Full track when the caller has it, enabling optimistic cache patches. */
  track?: Track;
}

interface OptimisticContext {
  recommendationSnapshots: Array<
    [readonly unknown[], RecommendationsResponse | undefined]
  >;
  likedSnapshot: LikesResponse | undefined;
}

function withoutTrack(
  data: RecommendationsResponse,
  trackId: string,
): RecommendationsResponse {
  return {
    ...data,
    recommendations: data.recommendations.filter(
      (item) => item.track.id !== trackId,
    ),
  };
}

/**
 * Records a PLAY/LIKE/DISLIKE/SKIP interaction.
 *
 * LIKE/DISLIKE/SKIP also patch the cache optimistically: the track
 * disappears from recommendation lists immediately (and enters/
 * leaves the liked list for LIKE/DISLIKE), rolling back if the
 * request fails. Server truth is restored by invalidation on
 * settle. PLAY (opening the player) is not optimistic — it does
 * not remove anything from the current screen.
 */
export function useRecordInteraction(): UseMutationResult<
  Interaction,
  Error,
  RecordInteractionInput,
  OptimisticContext | undefined
> {
  const queryClient: ReturnType<typeof useQueryClient> = useQueryClient();

  return useMutation<
    Interaction,
    Error,
    RecordInteractionInput,
    OptimisticContext | undefined
  >({
    mutationFn: (input: RecordInteractionInput) =>
      createInteraction(input.trackId, input.type),

    onMutate: async (
      input: RecordInteractionInput,
    ): Promise<OptimisticContext | undefined> => {
      if (input.type === "PLAY") {
        return undefined;
      }

      await queryClient.cancelQueries({ queryKey: ["recommendations"] });
      await queryClient.cancelQueries({ queryKey: ["liked"] });

      const recommendationSnapshots: Array<
        [readonly unknown[], RecommendationsResponse | undefined]
      > = queryClient.getQueriesData<RecommendationsResponse>({
        queryKey: ["recommendations"],
      });
      for (const [queryKey, data] of recommendationSnapshots) {
        if (data !== undefined) {
          queryClient.setQueryData<RecommendationsResponse>(
            queryKey,
            withoutTrack(data, input.trackId),
          );
        }
      }

      const likedSnapshot: LikesResponse | undefined =
        queryClient.getQueryData<LikesResponse>(["liked"]);
      if (likedSnapshot !== undefined) {
        if (input.type === "DISLIKE") {
          queryClient.setQueryData<LikesResponse>(["liked"], {
            likes: likedSnapshot.likes.filter(
              (like) => like.track.id !== input.trackId,
            ),
          });
        } else if (input.type === "LIKE" && input.track !== undefined) {
          const alreadyLiked: boolean = likedSnapshot.likes.some(
            (like) => like.track.id === input.trackId,
          );
          if (!alreadyLiked) {
            queryClient.setQueryData<LikesResponse>(["liked"], {
              likes: [
                {
                  track: input.track,
                  likedAt: new Date().toISOString(),
                },
                ...likedSnapshot.likes,
              ],
            });
          }
        }
      }

      return { recommendationSnapshots, likedSnapshot };
    },

    onError: (
      _error: Error,
      _input: RecordInteractionInput,
      context: OptimisticContext | undefined,
    ): void => {
      if (context === undefined) {
        return;
      }
      for (const [queryKey, data] of context.recommendationSnapshots) {
        queryClient.setQueryData<RecommendationsResponse>(queryKey, data);
      }
      queryClient.setQueryData<LikesResponse>(["liked"], context.likedSnapshot);
    },

    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      void queryClient.invalidateQueries({ queryKey: ["liked"] });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}
