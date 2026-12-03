// Matching and importing watched history from Trakt/Simkl, against Android's TraktTest cases.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    importWatchedHistory,
    localEpisode,
    localFilm,
    matchEpisodes,
    matchFilms,
    type ImportMatch,
    type ImportProgress,
    type LocalEpisode,
    type LocalFilm,
} from "./history-import.ts";
import { MemoryStore } from "./platform.ts";
import { WatchProgress } from "./progress.ts";
import type { Watched as HistoryRow } from "./simkl.ts";

test("import matches films by cleaned title and year", () => {
    const local: LocalFilm[] = [
        localFilm("1", "1", "EN - Inception (2010) [4K]", 2010),
        localFilm("2", "2", "Inception", null),
        localFilm("3", "3", "Other Film (2010)", 2010),
    ];
    const watched: HistoryRow[] = [{ title: "Inception", year: 2010, watchedAt: 100 }];
    assert.deepEqual(
        matchFilms(local, watched).map((m) => [m.id, m.watchedAt]),
        [
            ["1", 100],
            ["2", 100],
        ],
    );
});

test("import skips films when years disagree", () => {
    const local = [localFilm("1", "1", "Inception", 2010)];
    const watched: HistoryRow[] = [{ title: "Inception", year: 1999, watchedAt: 1 }];
    assert.deepEqual(matchFilms(local, watched), []);
});

test("import matches episodes by show, season and number", () => {
    const local: LocalEpisode[] = [
        localEpisode("10", "show", "Breaking Bad (2008)", 2008, 2, 5),
        localEpisode("11", "show", "Breaking Bad", null, 2, 5),
        localEpisode("12", "show", "Breaking Bad", 2008, 2, 6),
    ];
    const watched: HistoryRow[] = [{ title: "Breaking Bad", year: 2008, season: 2, episode: 5, watchedAt: 50 }];
    assert.deepEqual(
        matchEpisodes(local, watched).map((m) => [m.id, m.watchedAt]),
        [
            ["10", 50],
            ["11", 50],
        ],
    );
});

test("importWatchedHistory marks matches with progress and skips a newer local finish", async () => {
    const store = new MemoryStore();
    const progress = new WatchProgress(store, "progress.test", () => 1_000);
    await progress.load();
    await progress.markFromImport([{ id: "keep", titleId: "keep", watchedAt: 5_000 }]);

    const steps: ImportProgress[] = [];
    const marked: ImportMatch[] = [];
    const films = [localFilm("a", "a", "Paper Boats", 2025), localFilm("keep", "keep", "Older", 2020)];
    const episodes = [localEpisode("e1", "show", "Harbour Street", 2024, 1, 1)];
    const history: HistoryRow[] = [
        { title: "Paper Boats", year: 2025, watchedAt: 100 },
        { title: "Older", year: 2020, watchedAt: 1 },
        { title: "Harbour Street", year: 2024, season: 1, episode: 1, watchedAt: 200 },
        { title: "Missing", year: 2019, watchedAt: 9 },
    ];

    const ended = await importWatchedHistory(
        { signedIn: true, watchedHistory: async () => history },
        {
            films: async () => films,
            episodes: async () => episodes,
            mark: async (chunk) => {
                marked.push(...chunk);
                await progress.markFromImport(chunk);
            },
            onProgress: (p) => steps.push(p),
        },
    );

    assert.equal(ended.kind, "done");
    if (ended.kind === "done") {
        assert.equal(ended.films, 2);
        assert.equal(ended.episodes, 1);
    }
    assert.deepEqual(
        steps.map((s) => s.kind),
        ["starting", "reading", "films", "shows", "marking", "marking", "done"],
    );
    assert.equal(progress.watched("a"), true);
    assert.equal(progress.watched("e1"), true);
    // Newer local finish for "keep" stays; the older import time is skipped inside markFromImport.
    assert.equal(progress.all.find((w) => w.id === "keep")?.watchedAt, 5_000);
    assert.ok(marked.some((m) => m.id === "a"));
    assert.ok(marked.some((m) => m.id === "e1"));
});

test("importWatchedHistory fails when the service returns null", async () => {
    const steps: ImportProgress[] = [];
    const ended = await importWatchedHistory(
        { signedIn: true, watchedHistory: async () => null },
        {
            films: async () => [],
            episodes: async () => [],
            mark: async () => undefined,
            onProgress: (p) => steps.push(p),
        },
    );
    assert.equal(ended.kind, "failed");
    assert.equal(steps.at(-1)?.kind, "failed");
});

test("importWatchedHistory reports nothing matched", async () => {
    const ended = await importWatchedHistory(
        {
            signedIn: true,
            watchedHistory: async () => [{ title: "Nowhere", watchedAt: 1 }],
        },
        {
            films: async () => [localFilm("1", "1", "Somewhere", 2020)],
            episodes: async () => [],
            mark: async () => undefined,
            onProgress: () => undefined,
        },
    );
    assert.deepEqual(ended, { kind: "done", films: 0, episodes: 0 });
});
