import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import { useState, type FormEvent, type JSX } from "react";

import { login, register } from "../api/auth";
import type { User } from "../api/types";
import { ME_QUERY_KEY } from "../hooks/useCurrentUser";
import { ErrorMessage } from "../components/StateViews";

type AuthMode = "login" | "register";

export function AuthPage(): JSX.Element {
  const queryClient: ReturnType<typeof useQueryClient> = useQueryClient();
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");

  const authMutation: UseMutationResult<User, Error, void> = useMutation<
    User,
    Error,
    void
  >({
    mutationFn: async (): Promise<User> => {
      if (mode === "register") {
        return register({ email, name, password });
      }
      return login({ email, password });
    },
    onSuccess: (user: User) => {
      queryClient.setQueryData<User>(ME_QUERY_KEY, user);
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    authMutation.mutate();
  };

  const switchMode = (nextMode: AuthMode): void => {
    setMode(nextMode);
    authMutation.reset();
  };

  const inputClass: string =
    "w-full rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-3 text-sm text-white placeholder-neutral-500 focus:border-emerald-500 focus:outline-none";

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-950 px-4 py-10 text-neutral-100">
      <section className="w-full max-w-md">
        <div className="text-center">
          <p className="text-4xl font-bold text-emerald-400">♪ MusicReco</p>
          <p className="mt-2 text-sm text-neutral-400">
            Personalised music recommendations, tuned to your taste.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-neutral-800 bg-neutral-900 p-6 shadow-xl sm:p-8">
          <div
            className="grid grid-cols-2 gap-1 rounded-full bg-neutral-950 p-1"
            role="tablist"
            aria-label="Authentication mode"
          >
            {(["login", "register"] as AuthMode[]).map(
              (candidate: AuthMode) => (
                <button
                  key={candidate}
                  type="button"
                  role="tab"
                  aria-selected={mode === candidate}
                  onClick={() => switchMode(candidate)}
                  className={`rounded-full py-2 text-sm font-semibold capitalize transition-colors ${
                    mode === candidate
                      ? "bg-emerald-500 text-neutral-950"
                      : "text-neutral-300 hover:text-white"
                  }`}
                >
                  {candidate === "login" ? "Log in" : "Register"}
                </button>
              ),
            )}
          </div>

          <h1 className="mt-6 text-xl font-semibold">
            {mode === "login" ? "Welcome back" : "Create your account"}
          </h1>

          {authMutation.isError && (
            <div className="mt-4">
              <ErrorMessage>{authMutation.error.message}</ErrorMessage>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === "register" && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium text-neutral-300">
                  Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  className={inputClass}
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-neutral-300">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium text-neutral-300">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === "register" ? 8 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={
                  mode === "register" ? "At least 8 characters" : "Your password"
                }
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={authMutation.isPending}
              className="w-full rounded-full bg-emerald-500 py-3 text-sm font-bold text-neutral-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {authMutation.isPending
                ? mode === "login"
                  ? "Logging in…"
                  : "Creating account…"
                : mode === "login"
                  ? "Log in"
                  : "Create account"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-neutral-400">
            {mode === "login" ? (
              <>
                New to MusicReco?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  className="font-medium text-emerald-300 hover:underline"
                >
                  Register
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="font-medium text-emerald-300 hover:underline"
                >
                  Log in
                </button>
              </>
            )}
          </p>
        </div>
      </section>
    </main>
  );
}
