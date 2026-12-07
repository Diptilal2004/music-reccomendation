import {
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useEffect, useState, type JSX } from "react";

import { fetchGenres, searchTracks } from "../api/tracks";
import type {
  GenresResponse,
  Track,
  TrackListResponse,
} from "../api/types";
import { TrackCard } from "../components/TrackCard";
import {
  EmptyState,
  ErrorState,
  SkeletonList,
} from "../components/StateViews";

const PAGE_SIZE = 20;

export function SearchPage(): JSX.Element {
  const [input, setInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [genre, setGenre] = useState<string>("all");

  useEffect(() => {
    const handle: ReturnType<typeof setTimeout> = setTimeout(() => {
      setDebouncedSearch(input.trim());
    }, 250);
    return () => {
      clearTimeout(handle);
    };
  }, [input]);

  const genresQuery: UseQueryResult<GenresResponse> = useQuery<GenresResponse>({
    queryKey: ["genres"],
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchGenres(signal),
  });

  const searchQuery: UseInfiniteQueryResult<
    InfiniteData<TrackListResponse>,
    Error
  > = useInfiniteQuery<TrackListResponse, Error, InfiniteData<TrackListResponse>, [string, string, string], number>({
    queryKey: ["track-search", debouncedSearch, genre],
    queryFn: ({ pageParam, signal }: { pageParam: number; signal: AbortSignal }) =>
      searchTracks(
        {
          search: debouncedSearch,
          ...(genre !== "all" ? { genre } : {}),
          page: pageParam,
          limit: PAGE_SIZE,
        },
        signal,
      ),
    initialPageParam: 1,
    getNextPageParam: (lastPage: TrackListResponse) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
  });

  const tracks: Track[] = (
    searchQuery.data?.pages ?? []
  ).flatMap((page: TrackListResponse) => page.tracks);
  const total: number = searchQuery.data?.pages[0]?.total ?? 0;

  return (
    <div>
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Search</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Search by song name or artist, and filter by genre.
        </p>
      </header>

      <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_220px]">
        <div>
          <label htmlFor="track-search" className="sr-only">
            Search tracks
          </label>
          <input
            id="track-search"
            type="search"
            value={input}
            autoFocus
            onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
              setInput(event.target.value);
            }}
            placeholder="Search songs or artists…"
            className="w-full rounded-full border border-neutral-700 bg-neutral-900 px-5 py-3 text-sm text-white placeholder-neutral-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="genre-filter" className="sr-only">
            Filter by genre
          </label>
          <select
            id="genre-filter"
            value={genre}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) => {
              setGenre(event.target.value);
            }}
            className="w-full rounded-full border border-neutral-700 bg-neutral-900 px-4 py-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All genres</option>
            {(genresQuery.data?.genres ?? []).map((entry) => (
              <option key={entry.genre} value={entry.genre}>
                {entry.genre} ({entry.count})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-6">
        {searchQuery.isPending && <SkeletonList count={3} />}

        {searchQuery.isError && (
          <ErrorState
            message={searchQuery.error.message}
            onRetry={() => {
              void searchQuery.refetch();
            }}
          />
        )}

        {searchQuery.isSuccess && tracks.length === 0 && (
          <EmptyState
            title="No tracks found"
            message={
              debouncedSearch !== "" || genre !== "all"
                ? "Try a different search term or genre."
                : "The catalogue is empty. Import the dataset to start searching."
            }
          />
        )}

        {searchQuery.isSuccess && tracks.length > 0 && (
          <>
            <p className="mb-4 text-sm text-neutral-400" role="status">
              {total} result{total === 1 ? "" : "s"}
              {debouncedSearch !== "" ? ` for “${debouncedSearch}”` : ""}
              {genre !== "all" ? ` in ${genre}` : ""}
            </p>
            <div className="space-y-4">
              {tracks.map((track: Track) => (
                <TrackCard key={track.id} track={track} />
              ))}
            </div>

            {searchQuery.hasNextPage && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  disabled={searchQuery.isFetchingNextPage}
                  onClick={() => {
                    void searchQuery.fetchNextPage();
                  }}
                  className="rounded-full border border-neutral-700 px-6 py-2.5 text-sm font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-50"
                >
                  {searchQuery.isFetchingNextPage
                    ? "Loading more…"
                    : "Load more"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
