import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, type JSX } from "react";

import { isApiErrorWithStatus } from "./api/client";
import { fetchGenres } from "./api/tracks";
import type { User } from "./api/types";
import { Layout } from "./components/Layout";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "./components/StateViews";
import { useCurrentUser } from "./hooks/useCurrentUser";
import { PlayerProvider } from "./player/PlayerContext";
import { useHashRoute, type Route } from "./lib/router";
import { AuthPage } from "./pages/AuthPage";
import { GenreOnboardingPage } from "./pages/GenreOnboardingPage";
import { HomePage } from "./pages/HomePage";

// Recharts is heavy and admin-only: load the charts page on demand.
const AdminPage = lazy(
  async (): Promise<{ default: typeof import("./pages/AdminPage").AdminPage }> =>
    import("./pages/AdminPage"),
);
import { LikedSongsPage } from "./pages/LikedSongsPage";
import { PlaylistDetailPage } from "./pages/PlaylistDetailPage";
import { PlaylistsPage } from "./pages/PlaylistsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SearchPage } from "./pages/SearchPage";
import { SongPage } from "./pages/SongPage";

const MIN_ONBOARDING_GENRES = 3;

function AuthedApp({ user }: { user: User }): JSX.Element {
  const route: Route = useHashRoute();

  let page: JSX.Element;
  switch (route.name) {
    case "search":
      page = <SearchPage />;
      break;
    case "track":
      page = <SongPage trackId={route.trackId} />;
      break;
    case "playlists":
      page = <PlaylistsPage />;
      break;
    case "playlist":
      page = <PlaylistDetailPage playlistId={route.playlistId} />;
      break;
    case "liked":
      page = <LikedSongsPage />;
      break;
    case "profile":
      page = <ProfilePage user={user} />;
      break;
    case "admin":
      page =
        user.role === "ADMIN" ? (
          <Suspense
            fallback={<LoadingState message="Loading evaluation charts…" />}
          >
            <AdminPage />
          </Suspense>
        ) : (
          <EmptyState
            title="Admins only"
            message="This page compares recommendation methods using offline evaluation data, but your account doesn't have the ADMIN role."
          />
        );
      break;
    case "home":
      page = <HomePage user={user} />;
      break;
  }

  return (
    <PlayerProvider>
      <Layout user={user} route={route}>
        {page}
      </Layout>
    </PlayerProvider>
  );
}

export default function App(): JSX.Element {
  const currentUser = useCurrentUser();

  // The onboarding threshold is 3 genres, capped by however many
  // genres the catalogue actually has (tiny demo catalogues).
  const favouriteCount: number =
    currentUser.data?.favouriteGenres.length ?? 0;
  const genresQuery = useQuery({
    queryKey: ["genres"],
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchGenres(signal),
    enabled:
      currentUser.data !== undefined &&
      favouriteCount < MIN_ONBOARDING_GENRES,
  });
  const onboardingThreshold: number =
    genresQuery.data !== undefined
      ? Math.min(
          MIN_ONBOARDING_GENRES,
          genresQuery.data.genres.length,
        )
      : MIN_ONBOARDING_GENRES;

  if (currentUser.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950">
        <LoadingState message="Checking your session…" />
      </div>
    );
  }

  if (currentUser.isError) {
    if (isApiErrorWithStatus(currentUser.error, 401)) {
      return <AuthPage />;
    }
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-950 px-4">
        <div className="w-full max-w-lg">
          <ErrorState
            message="Could not reach the server. Make sure it is running, then try again."
            onRetry={() => {
              void currentUser.refetch();
            }}
          />
        </div>
      </main>
    );
  }

  const user: User = currentUser.data;

  if (user.favouriteGenres.length < onboardingThreshold) {
    return <GenreOnboardingPage user={user} />;
  }

  return <AuthedApp user={user} />;
}
