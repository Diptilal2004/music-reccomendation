import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import express, {
  type ErrorRequestHandler,
  type Express,
  type Request,
  type Response,
} from "express";

import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { healthRouter } from "./routes/health.js";
import { interactionsRouter } from "./routes/interactions.js";
import { playlistsRouter } from "./routes/playlists.js";
import { recommendationsRouter } from "./routes/recommendations.js";
import { tracksRouter } from "./routes/tracks.js";

export const app: Express = express();

// Behind a platform proxy (e.g. Vercel rewrites, Render, Railway):
// trust the first proxy hop so `request.ip` reflects the real
// client (used by the auth rate limiter) instead of the proxy.
app.set("trust proxy", 1);

app.use(express.json());
app.use("/api", healthRouter);
app.use("/api", authRouter);
app.use("/api", tracksRouter);
app.use("/api", interactionsRouter);
app.use("/api", recommendationsRouter);
app.use("/api", playlistsRouter);
app.use("/api", adminRouter);

// In production the same process serves the built React client.
// Dev still uses the Vite dev server + proxy, in which case no
// client build may exist and this block is skipped.
const clientDistPath: string =
  process.env["CLIENT_DIST_PATH"] ??
  join(dirname(fileURLToPath(import.meta.url)), "../../client/dist");
const clientIndexPath: string = join(clientDistPath, "index.html");

if (existsSync(clientIndexPath)) {
  app.use(express.static(clientDistPath));
  // SPA fallback: non-API GETs serve the client entry point so
  // hash-router deep links work when loaded directly.
  app.use((request: Request, response: Response) => {
    if (
      request.method !== "GET" ||
      request.path === "/api" ||
      request.path.startsWith("/api/")
    ) {
      response.status(404).json({ error: "Not found" });
      return;
    }
    response.sendFile(clientIndexPath);
  });
} else {
  app.use((_request: Request, response: Response) => {
    response.status(404).json({ error: "Not found" });
  });
}

const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof SyntaxError) {
    // Malformed JSON body rejected by express.json().
    response.status(400).json({ error: "Invalid JSON body" });
    return;
  }
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
};

app.use(errorHandler);
