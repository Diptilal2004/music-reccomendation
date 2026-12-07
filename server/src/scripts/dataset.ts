import { z } from "zod";

/**
 * Pure CSV -> Track-import transformation for the Spotify dataset.
 *
 * No database, filesystem, or network access in this module: the CLI
 * entrypoint (`importDataset.ts`) reads the file and upserts the
 * tracks produced here. Keeping the transform pure is what makes the
 * merge / dedup rules unit-testable with in-memory fixtures.
 */

export interface TrackImport {
  /** Spotify track_id — becomes Track.id in the database. */
  id: string;
  name: string;
  artists: string[];
  album: string;
  genres: string[];
  popularity: number;
  explicit: boolean;
  durationMs: number;
  danceability: number;
  energy: number;
  loudness: number;
  speechiness: number;
  acousticness: number;
  instrumentalness: number;
  liveness: number;
  valence: number;
  tempo: number;
}

export interface ImportSummary {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  /** Invalid-row counts keyed by the first failing field. */
  invalidReasons: Record<string, number>;
  /** Extra rows absorbed when merging rows that share a track_id. */
  mergedRows: number;
  /** Tracks dropped by the (name, first artist) dedup rule. */
  duplicateTracksRemoved: number;
  tracksToImport: number;
}

export interface BuildResult {
  tracks: TrackImport[];
  summary: ImportSummary;
}

const trackImportSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  artists: z.array(z.string().trim().min(1)).min(1),
  album: z.string().trim().min(1),
  genres: z.array(z.string().trim().min(1)),
  popularity: z.number().int().min(0).max(100),
  explicit: z.boolean(),
  durationMs: z.number().int().positive(),
  danceability: z.number().min(0).max(1),
  energy: z.number().min(0).max(1),
  loudness: z.number().min(-100).max(10),
  speechiness: z.number().min(0).max(1),
  acousticness: z.number().min(0).max(1),
  instrumentalness: z.number().min(0).max(1),
  liveness: z.number().min(0).max(1),
  valence: z.number().min(0).max(1),
  tempo: z.number().positive().max(300),
});

/** Logical field -> accepted CSV header names (compared lower-cased). */
const COLUMN_ALIASES = {
  id: ["track_id", "id", "trackid", "spotify_id"],
  name: ["track_name", "name", "trackname"],
  artists: ["artists", "artist", "artists_name"],
  album: ["album_name", "album", "albumname"],
  genres: ["track_genre", "genre", "genres"],
  popularity: ["popularity"],
  explicit: ["explicit"],
  durationMs: ["duration_ms", "durationms", "duration"],
  danceability: ["danceability"],
  energy: ["energy"],
  loudness: ["loudness"],
  speechiness: ["speechiness"],
  acousticness: ["acousticness"],
  instrumentalness: ["instrumentalness"],
  liveness: ["liveness"],
  valence: ["valence"],
  tempo: ["tempo"],
} as const;

type LogicalField = keyof typeof COLUMN_ALIASES;

/**
 * Minimal RFC 4180-style CSV parser: quoted fields, "" escapes,
 * commas/newlines inside quotes, and CRLF line endings.
 * Returns one record per data row, keyed by the trimmed header row.
 */
export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const endField = (): void => {
    row.push(field);
    field = "";
  };
  const endRow = (): void => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char: string = text[i] as string;

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === ",") {
      endField();
    } else if (char === "\r") {
      if (text[i + 1] === "\n") {
        i += 1;
      }
      endRow();
    } else if (char === "\n") {
      endRow();
    } else {
      field += char;
    }
  }

  if (inQuotes || field.length > 0 || row.length > 0) {
    endRow();
  }

  // Drop blank lines (a single empty field).
  const nonEmptyRows: string[][] = rows.filter(
    (cells: string[]) => !(cells.length === 1 && cells[0] === ""),
  );
  if (nonEmptyRows.length === 0) {
    return [];
  }

  const headerRow: string[] = nonEmptyRows[0] as string[];
  const headers: string[] = headerRow.map((header: string, index: number) =>
    index === 0 ? header.replace(/^\uFEFF/, "").trim() : header.trim(),
  );

  return nonEmptyRows.slice(1).map((cells: string[]) => {
    const record: Record<string, string> = {};
    headers.forEach((header: string, index: number) => {
      record[header] = cells[index] ?? "";
    });
    return record;
  });
}

/**
 * Parses a list-typed CSV field. Handles the Spotify dataset's
 * Python-list representation (`"['Artist A', 'Artist B']"`), a
 * semicolon/pipe separated list, and a plain comma separated list.
 */
export function parseListField(value: string): string[] {
  const trimmed: string = value.trim();
  const inner: string =
    trimmed.startsWith("[") && trimmed.endsWith("]")
      ? trimmed.slice(1, -1)
      : trimmed;

  const quotedItems: string[] = Array.from(
    inner.matchAll(/'([^']*)'|"([^"]*)"/g),
    (match: RegExpMatchArray) => (match[1] ?? match[2] ?? "").trim(),
  );
  const items: string[] =
    quotedItems.length > 0
      ? quotedItems
      : inner
          .split(/[;,|]/)
          .map((item: string) => item.trim().replace(/^["']|["']$/g, ""));

  return items.filter((item: string) => item.length > 0);
}

function parseNumberField(value: string | undefined): number {
  if (value === undefined || value.trim() === "") {
    return Number.NaN;
  }
  return Number(value);
}

function parseBooleanField(value: string | undefined): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  const normalized: string = value.trim().toLowerCase();
  if (["true", "1", "yes"].includes(normalized)) {
    return true;
  }
  if (["false", "0", "no"].includes(normalized)) {
    return false;
  }
  return undefined;
}

function getField(
  normalizedRow: Record<string, string>,
  field: LogicalField,
): string | undefined {
  for (const alias of COLUMN_ALIASES[field]) {
    const value: string | undefined = normalizedRow[alias];
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

function assertRequiredColumns(
  normalizedHeaders: ReadonlySet<string>,
): void {
  const missing: string[] = (Object.keys(COLUMN_ALIASES) as LogicalField[])
    .filter(
      (field: LogicalField) =>
        !COLUMN_ALIASES[field].some((alias: string) =>
          normalizedHeaders.has(alias),
        ),
    )
    .map((field: LogicalField) => `${field} (${COLUMN_ALIASES[field].join("|")})`);

  if (missing.length > 0) {
    throw new Error(
      `Dataset is missing required column(s): ${missing.join("; ")}`,
    );
  }
}

function toTrackImport(
  normalizedRow: Record<string, string>,
): TrackImport {
  const candidate: unknown = {
    id: getField(normalizedRow, "id") ?? "",
    name: getField(normalizedRow, "name") ?? "",
    artists: parseListField(getField(normalizedRow, "artists") ?? ""),
    album: getField(normalizedRow, "album") ?? "",
    genres: parseListField(getField(normalizedRow, "genres") ?? ""),
    popularity: parseNumberField(getField(normalizedRow, "popularity")),
    explicit: parseBooleanField(getField(normalizedRow, "explicit")),
    durationMs: parseNumberField(getField(normalizedRow, "durationMs")),
    danceability: parseNumberField(getField(normalizedRow, "danceability")),
    energy: parseNumberField(getField(normalizedRow, "energy")),
    loudness: parseNumberField(getField(normalizedRow, "loudness")),
    speechiness: parseNumberField(getField(normalizedRow, "speechiness")),
    acousticness: parseNumberField(getField(normalizedRow, "acousticness")),
    instrumentalness: parseNumberField(
      getField(normalizedRow, "instrumentalness"),
    ),
    liveness: parseNumberField(getField(normalizedRow, "liveness")),
    valence: parseNumberField(getField(normalizedRow, "valence")),
    tempo: parseNumberField(getField(normalizedRow, "tempo")),
  };

  // Throws ZodError on any invalid field; callers count and skip.
  return trackImportSchema.parse(candidate);
}

function normalizeKeyPart(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function mergeGenres(
  existing: string[],
  incoming: string[],
): string[] {
  const merged: string[] = [...existing];
  const seen: Set<string> = new Set(
    existing.map((genre: string) => genre.toLowerCase()),
  );
  for (const genre of incoming) {
    const key: string = genre.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(genre);
    }
  }
  return merged;
}

/**
 * Validates rows, merges rows sharing a Spotify track_id into one
 * track carrying the union of their genres, then drops tracks that
 * share the same (name, first artist) key — keeping the most
 * popular one (earliest in the file wins a popularity tie).
 */
export function buildTrackImports(
  rows: readonly Record<string, string>[],
): BuildResult {
  const invalidReasons: Record<string, number> = {};
  let invalidRows = 0;

  if (rows.length > 0) {
    const normalizedHeaders: Set<string> = new Set(
      Object.keys(rows[0] as Record<string, string>).map((header: string) =>
        header.trim().toLowerCase(),
      ),
    );
    assertRequiredColumns(normalizedHeaders);
  }

  const validTracks: TrackImport[] = [];
  for (const row of rows) {
    const normalizedRow: Record<string, string> = {};
    for (const [header, value] of Object.entries(row)) {
      normalizedRow[header.trim().toLowerCase()] = value;
    }

    try {
      validTracks.push(toTrackImport(normalizedRow));
    } catch (error: unknown) {
      invalidRows += 1;
      const reason: string =
        error instanceof z.ZodError
          ? ((error.issues[0]?.path[0] as string | undefined) ?? "row")
          : "row";
      invalidReasons[reason] = (invalidReasons[reason] ?? 0) + 1;
    }
  }

  // 1) Merge rows with the same track_id, unioning their genres.
  const byId: Map<string, TrackImport> = new Map();
  for (const track of validTracks) {
    const existing: TrackImport | undefined = byId.get(track.id);
    if (existing) {
      byId.set(track.id, {
        ...existing,
        genres: mergeGenres(existing.genres, track.genres),
      });
    } else {
      byId.set(track.id, { ...track, artists: [...track.artists], genres: [...track.genres] });
    }
  }

  // 2) Drop (name, first artist) duplicates, keeping the most popular.
  const byNameAndArtist: Map<string, TrackImport> = new Map();
  for (const track of byId.values()) {
    const firstArtist: string = track.artists[0] as string;
    const key: string = `${normalizeKeyPart(track.name)}|${normalizeKeyPart(firstArtist)}`;
    const existing: TrackImport | undefined = byNameAndArtist.get(key);
    if (!existing || track.popularity > existing.popularity) {
      byNameAndArtist.set(key, track);
    }
  }

  const tracks: TrackImport[] = [...byNameAndArtist.values()];

  return {
    tracks,
    summary: {
      totalRows: rows.length,
      validRows: validTracks.length,
      invalidRows,
      invalidReasons,
      mergedRows: validTracks.length - byId.size,
      duplicateTracksRemoved: byId.size - tracks.length,
      tracksToImport: tracks.length,
    },
  };
}
