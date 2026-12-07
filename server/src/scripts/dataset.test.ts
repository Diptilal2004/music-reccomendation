import { describe, expect, it } from "vitest";

import {
  buildTrackImports,
  parseCsv,
  parseListField,
  type BuildResult,
} from "./dataset.js";

/** A valid Kaggle-style Spotify row; override fields per test. */
function makeRow(
  overrides: Record<string, string> = {},
): Record<string, string> {
  return {
    track_id: "track-1",
    track_name: "Song One",
    artists: "['Artist A']",
    album_name: "Album One",
    track_genre: "pop",
    popularity: "80",
    explicit: "False",
    duration_ms: "200000",
    danceability: "0.5",
    energy: "0.6",
    loudness: "-5.5",
    speechiness: "0.05",
    acousticness: "0.2",
    instrumentalness: "0.0",
    liveness: "0.1",
    valence: "0.7",
    tempo: "120.5",
    ...overrides,
  };
}

describe("parseCsv", () => {
  it("parses quoted fields containing commas and escaped quotes", () => {
    const csv: string = [
      'track_id,track_name,artists',
      't1,"Song, With Comma","[\'Artist ""Q""\', \'Artist B\']"',
    ].join("\r\n");

    const rows: Array<Record<string, string>> = parseCsv(csv);

    expect(rows).toEqual([
      {
        track_id: "t1",
        track_name: "Song, With Comma",
        artists: "['Artist \"Q\"', 'Artist B']",
      },
    ]);
  });
});

describe("parseListField", () => {
  it("parses the dataset's Python-list representation", () => {
    expect(parseListField("['Artist A', 'Artist B']")).toEqual([
      "Artist A",
      "Artist B",
    ]);
    expect(parseListField('["Artist A"]')).toEqual(["Artist A"]);
  });

  it("parses plain separated lists and single values", () => {
    expect(parseListField("Artist A; Artist B")).toEqual([
      "Artist A",
      "Artist B",
    ]);
    expect(parseListField("pop")).toEqual(["pop"]);
    expect(parseListField("")).toEqual([]);
  });
});

describe("buildTrackImports", () => {
  it("merges rows sharing a track_id into one track with all genres", () => {
    const result: BuildResult = buildTrackImports([
      makeRow({ track_genre: "pop" }),
      makeRow({ track_genre: "rock" }),
      makeRow({ track_genre: "pop" }),
    ]);

    expect(result.tracks).toHaveLength(1);
    expect(result.tracks[0]?.genres).toEqual(["pop", "rock"]);
    expect(result.summary.mergedRows).toBe(2);
    expect(result.summary.tracksToImport).toBe(1);
  });

  it("drops (name, first artist) duplicates keeping the most popular", () => {
    const result: BuildResult = buildTrackImports([
      makeRow({ track_id: "low", popularity: "10" }),
      makeRow({ track_id: "high", popularity: "90" }),
      makeRow({
        track_id: "other-artist",
        artists: "['Artist B']",
        popularity: "5",
      }),
      makeRow({
        track_id: "same-name-other-case",
        track_name: "  song one ",
        popularity: "90",
      }),
    ]);

    // "high" wins over "low" and over the popularity tie (earlier row wins).
    expect(result.tracks.map((track) => track.id)).toEqual([
      "high",
      "other-artist",
    ]);
    expect(result.summary.duplicateTracksRemoved).toBe(2);
  });

  it("skips invalid rows and counts them by failing field", () => {
    const result: BuildResult = buildTrackImports([
      makeRow(),
      makeRow({ track_id: "" }),
      makeRow({ track_id: "bad-popularity", popularity: "101" }),
      makeRow({ track_id: "bad-feature", danceability: "1.5" }),
      makeRow({ track_id: "bad-artists", artists: "[]" }),
      makeRow({ track_id: "bad-explicit", explicit: "maybe" }),
    ]);

    expect(result.tracks.map((track) => track.id)).toEqual(["track-1"]);
    expect(result.summary.totalRows).toBe(6);
    expect(result.summary.validRows).toBe(1);
    expect(result.summary.invalidRows).toBe(5);
    expect(result.summary.invalidReasons).toEqual({
      id: 1,
      popularity: 1,
      danceability: 1,
      artists: 1,
      explicit: 1,
    });
  });

  it("throws a clear error when a required column is missing", () => {
    const row: Record<string, string> = makeRow();
    delete row["tempo"];

    expect(() => buildTrackImports([row])).toThrow(
      /missing required column\(s\): tempo/,
    );
  });
});
