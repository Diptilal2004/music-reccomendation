import {
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useState, type JSX } from "react";

import { fetchRecommendations } from "../api/recommendations";
import type {
  Mood,
  RecommendationMethod,
  RecommendationsResponse,
  User,
} from "../api/types";
import { TrackCard } from "../components/TrackCard";
import {
  EmptyState,
  ErrorState,
  SkeletonList,
} from "../components/StateViews";
import { navigate } from "../lib/router";

type MoodFilter = Mood | "all";

const MOOD_OPTIONS: Array<{ value: MoodFilter; label: string }> = [
  { value: "all", label: "All moods" },
  { value: "happy", label: "😊 Happy" },
  { value: "sad", label: "😢 Sad" },
  { value: "energetic", label: "⚡ Energetic" },
  { value: "chill", label: "🌙 Chill" },
];

const METHOD_OPTIONS: Array<{ value: RecommendationMethod; label: string }> = [
  { value: "hybrid", label: "Hybrid" },
  { value: "content", label: "Content" },
  { value: "cf", label: "Collaborative" },
  { value: "popular", label: "Popular" },
];

export function HomePage({ user }: { user: User }): JSX.Element {
  const [mood, setMood] = useState<MoodFilter>("all");
  const [method, setMethod] = useState<RecommendationMethod>("hybrid");

  const recommendationsQuery: UseQueryResult<RecommendationsResponse> =
    useQuery<RecommendationsResponse>({
      queryKey: ["recommendations", method, mood],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchRecommendations(
          {
            method,
            limit: 20,
            ...(mood !== "all" ? { mood } : {}),
          },
          signal,
        ),
    });

  const items = recommendationsQuery.data?.recommendations ?? [];

  return (
    <div>
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">
          Your feed{user.name ? `, ${user.name.split(" ")[0]}` : ""}
        </h1>
        <p className="mt-1 text-sm text-neutral-400">
          {method === "hybrid" &&
            "A blend of your taste profile, listeners like you, and what's popular."}
          {method === "content" &&
            "Tracks matching the audio profile built from your likes and plays."}
          {method === "cf" &&
            "Tracks liked by people who liked the same songs as you."}
          {method === "popular" &&
            "The most popular tracks you haven't heard yet."}
        </p>
      </header>

      <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Recommendation method">
        {METHOD_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={method === option.value}
            onClick={() => setMethod(option.value)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              method === option.value
                ? "bg-white text-neutral-950"
                : "border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Mood filter">
        {MOOD_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={mood === option.value}
            onClick={() => setMood(option.value)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              mood === option.value
                ? "bg-emerald-500 text-neutral-950"
                : "border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {recommendationsQuery.isPending && <SkeletonList count={3} />}

        {recommendationsQuery.isError && (
          <ErrorState
            message={recommendationsQuery.error.message}
            onRetry={() => {
              void recommendationsQuery.refetch();
            }}
          />
        )}

        {recommendationsQuery.isSuccess && items.length === 0 && (
          <EmptyState
            title="No recommendations yet"
            message={
              method === "cf"
                ? "Collaborative recommendations need listening history from you and other listeners. Like or play some songs first, then check back."
                : "Nothing matches this mood right now. Try another mood, or like a few songs to sharpen your profile."
            }
            actionLabel="Browse the catalogue"
            onAction={() => navigate("/search")}
          />
        )}

        {recommendationsQuery.isSuccess && items.length > 0 && (
          <div className="space-y-4">
            {items.map((item) => (
              <TrackCard
                key={item.track.id}
                track={item.track}
                reason={item.reason}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
