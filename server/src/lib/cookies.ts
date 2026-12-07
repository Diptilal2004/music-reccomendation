import type { Request, Response } from "express";

import { env } from "./env.js";

export const AUTH_COOKIE_NAME = "auth_token";

const AUTH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface CookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge?: number;
}

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    // HTTPS-only cookies in production; plain HTTP on localhost in dev.
    secure: env.NODE_ENV === "production",
    path: "/",
  };
}

export function setAuthCookie(response: Response, token: string): void {
  response.cookie(AUTH_COOKIE_NAME, token, {
    ...baseCookieOptions(),
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
  });
}

export function clearAuthCookie(response: Response): void {
  response.clearCookie(AUTH_COOKIE_NAME, baseCookieOptions());
}

/** Parses a `Cookie` request header into a name -> value map. */
export function parseCookies(
  cookieHeader: string | undefined,
): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) {
    return cookies;
  }

  for (const part of cookieHeader.split(";")) {
    const separatorIndex: number = part.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }
    const name: string = part.slice(0, separatorIndex).trim();
    const rawValue: string = part.slice(separatorIndex + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function getCookie(
  request: Request,
  name: string,
): string | undefined {
  const value: string | undefined = parseCookies(request.headers.cookie)[name];
  return value === undefined || value === "" ? undefined : value;
}
