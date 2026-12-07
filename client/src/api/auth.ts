import { requestJson } from "./client";
import type { User } from "./types";

interface AuthResponse {
  user: User;
}

export interface RegisterInput {
  email: string;
  name: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export function register(input: RegisterInput): Promise<User> {
  return requestJson<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: input,
  }).then((data: AuthResponse) => data.user);
}

export function login(input: LoginInput): Promise<User> {
  return requestJson<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: input,
  }).then((data: AuthResponse) => data.user);
}

export function logout(): Promise<void> {
  return requestJson<unknown>("/api/auth/logout", { method: "POST" }).then(
    () => undefined,
  );
}

export function fetchMe(signal?: AbortSignal): Promise<User> {
  return requestJson<AuthResponse>("/api/auth/me", {
    ...(signal !== undefined ? { signal } : {}),
  }).then((data: AuthResponse) => data.user);
}

export function updateFavouriteGenres(genres: string[]): Promise<User> {
  return requestJson<AuthResponse>("/api/me/genres", {
    method: "PUT",
    body: { genres },
  }).then((data: AuthResponse) => data.user);
}
