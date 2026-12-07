import {
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { JSX } from "react";

import { fetchLikedSongs } from "../api/interactions";
import type { LikedEntry, LikesResponse } from "../api/types";
import { TrackCard } from "../components/TrackCard";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/StateViews";
import { formatDate } from "../lib/format";
import { navigate } from "../lib/router";

export function LikedSongsPage(): JSX.Element {
  const likesQuery: UseQueryResult<LikesResponse> =
    useQuery<LikesResponse>({
      queryKey: ["liked"],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchLikedSongs(signal),
    });

  const likes: LikedEntry[] = likesQuery.data?.likes ?? [];

  return (
    <div>
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Liked songs</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Songs whose latest interaction from you is a like.
        </p>
      </header>

      <div className="mt-6">
        {likesQuery.isPending && (
          <LoadingState message="Loading your liked songs…" />
        )}

        {likesQuery.isError && (
          <ErrorState
            message={likesQuery.error.message}
            onRetry={() => {
              void likesQuery.refetch();
            }}
          />
        )}

        {likesQuery.isSuccess && likes.length === 0 && (
          <EmptyState
            title="No liked songs yet"
            message="Tap ♥ Like on any song in your feed or search results and it will show up here."
            actionLabel="Go to your feed"
            onAction={() => navigate("/")}
          />
        )}

        {likesQuery.isSuccess && likes.length > 0 && (
          <div className="space-y-4">
            {likes.map((like: LikedEntry) => (
              <TrackCard
                key={like.track.id}
                track={like.track}
                footer={
                  <span className="text-xs text-neutral-400">
                    Liked {formatDate(like.likedAt)}
                  </span>
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
