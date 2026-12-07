import type { JSX, ReactNode } from "react";

import type { User } from "../api/types";
import { useLogout } from "../hooks/useLogout";
import { usePlayer } from "../player/PlayerContext";
import { navigate, type Route } from "../lib/router";
import { PlayerBar } from "./PlayerBar";

interface NavItem {
  label: string;
  path: string;
  routeName: Route["name"];
  matchNames: Route["name"][];
}

const NAV_ITEMS: NavItem[] = [
  { label: "Home", path: "/", routeName: "home", matchNames: ["home"] },
  { label: "Search", path: "/search", routeName: "search", matchNames: ["search"] },
  {
    label: "Playlists",
    path: "/playlists",
    routeName: "playlists",
    matchNames: ["playlists", "playlist"],
  },
  { label: "Liked songs", path: "/liked", routeName: "liked", matchNames: ["liked"] },
  { label: "Profile", path: "/profile", routeName: "profile", matchNames: ["profile"] },
];

const ADMIN_NAV_ITEM: NavItem = {
  label: "Admin",
  path: "/admin",
  routeName: "admin",
  matchNames: ["admin"],
};

export function Layout({
  user,
  route,
  children,
}: {
  user: User;
  route: Route;
  children: ReactNode;
}): JSX.Element {
  const logoutMutation: ReturnType<typeof useLogout> = useLogout();
  const player: ReturnType<typeof usePlayer> = usePlayer();
  const hasPlayer: boolean = player.currentTrack !== null;

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <header className="sticky top-0 z-40 border-b border-neutral-800 bg-neutral-950/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="text-lg font-bold tracking-tight text-emerald-400 hover:text-emerald-300"
          >
            ♪ MusicReco
          </button>

          <nav
            className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto"
            aria-label="Primary"
          >
            {[
              ...NAV_ITEMS,
              ...(user.role === "ADMIN" ? [ADMIN_NAV_ITEM] : []),
            ].map((item: NavItem) => {
              const isActive: boolean = item.matchNames.includes(route.name);
              return (
                <button
                  key={item.routeName}
                  type="button"
                  onClick={() => navigate(item.path)}
                  aria-current={isActive ? "page" : undefined}
                  className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-emerald-500 text-neutral-950"
                      : "text-neutral-300 hover:bg-neutral-800 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <span className="hidden max-w-44 truncate text-sm text-neutral-400 md:block">
              {user.name} · {user.email}
            </span>
            <button
              type="button"
              onClick={() => logoutMutation.mutate()}
              disabled={logoutMutation.isPending}
              className="rounded-full border border-neutral-700 px-4 py-2 text-sm text-neutral-200 hover:bg-neutral-800 disabled:opacity-50"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main
        className={`mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 ${
          player.isOpen ? "pb-80" : hasPlayer ? "pb-36" : ""
        }`}
      >
        {children}
      </main>

      <footer className="border-t border-neutral-900 py-6 text-center text-xs text-neutral-500">
        MusicReco — hybrid music recommendations · previews via Spotify
      </footer>

      <PlayerBar />
    </div>
  );
}
