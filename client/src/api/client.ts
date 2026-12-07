export class ApiError extends Error {
  public readonly status: number;

  public constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function isApiErrorWithStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

function extractErrorMessage(data: unknown, status: number): string {
  if (typeof data === "object" && data !== null) {
    const candidate = data as Record<string, unknown>;
    const message: unknown = candidate["error"];
    if (typeof message === "string" && message !== "") {
      return message;
    }
  }
  return `Request failed (${status})`;
}

/**
 * Shared fetch wrapper for the JSON API: sends credentials (the
 * httpOnly auth cookie), parses JSON, and throws an ApiError
 * carrying the server's error message and HTTP status.
 */
export async function requestJson<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const response: Response = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
    ...(options.body !== undefined
      ? {
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(options.body),
        }
      : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  });

  const text: string = await response.text();
  let data: unknown = null;
  if (text !== "") {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      if (!response.ok) {
        throw new ApiError(response.status, `Request failed (${response.status})`);
      }
      throw new ApiError(response.status, "Unexpected non-JSON response");
    }
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      extractErrorMessage(data, response.status),
    );
  }

  return data as T;
}
