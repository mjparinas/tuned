// Shared TMDB / MDBList one-pass fill (lib/tmdb-upstream.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { enrichIncomplete, fetchForKey, keysToFill, MAX_FILL_PER_LOOKUP } from "./tmdb-upstream.mjs";

test("keysToFill takes misses first then incomplete rows", () => {
    const known = new Map([
        ["movie|A", { key: "movie|A", found: true, tmdbId: 1, cast: [], scoresFetchedAt: null }],
        ["movie|B", { key: "movie|B", found: true, tmdbId: 2, cast: [{ name: "X" }], tomatoMeter: 90, scoresFetchedAt: 1 }],
    ]);
    const todo = keysToFill(["movie|Miss", "movie|A", "movie|B", "movie|Other"], known, {
        limit: 2,
        fillIncomplete: true,
        fillScores: true,
    });
    assert.deepEqual(
        todo.map((t) => [t.key, t.kind]),
        [
            ["movie|Miss", "miss"],
            ["movie|A", "incomplete"],
        ],
    );
    assert.equal(MAX_FILL_PER_LOOKUP, 6);
});

test("summary fill asks TMDB search once", async () => {
    let calls = 0;
    const row = await fetchForKey(
        "movie|Dune (2021)",
        { tmdb: "tmdb-key", mdblist: "mdb-key" },
        {
            full: false,
            now: () => 1_700,
            fetcher: async (url) => {
                calls += 1;
                assert.match(url, /\/search\//);
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        results: [
                            {
                                id: 438_631,
                                title: "Dune",
                                release_date: "2021-10-22",
                                overview: "A desert.",
                                vote_average: 8.1,
                                vote_count: 100,
                                poster_path: "/x.jpg",
                                genre_ids: [12, 878],
                            },
                        ],
                    }),
                };
            },
        },
    );
    assert.equal(calls, 1);
    assert.equal(row.payload.tmdbId, 438_631);
    assert.deepEqual(row.payload.genreIds, [12, 878]);
    assert.equal(row.payload.cast.length, 0);
    assert.equal(row.payload.scoresFetchedAt, null);
});

test("full fill asks search then details and mdblist in parallel", async () => {
    const calls = [];
    const row = await fetchForKey(
        "movie|Dune (2021)",
        { tmdb: "tmdb-key", mdblist: "mdb-key" },
        {
            full: true,
            now: () => 1_700,
            fetcher: async (url) => {
                calls.push(url);
                if (url.includes("/search/")) {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            results: [
                                {
                                    id: 438_631,
                                    title: "Dune",
                                    release_date: "2021-10-22",
                                    overview: "A desert.",
                                    vote_average: 8.1,
                                    vote_count: 100,
                                    poster_path: "/x.jpg",
                                    backdrop_path: "/y.jpg",
                                    genre_ids: [12, 878],
                                },
                            ],
                        }),
                    };
                }
                if (url.includes("api.themoviedb.org") && url.includes("/movie/")) {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            runtime: 155,
                            genres: [
                                { id: 12, name: "Adventure" },
                                { id: 878, name: "Science Fiction" },
                            ],
                            credits: {
                                cast: [{ id: 1190668, name: "Timothée Chalamet", character: "Paul Atreides", profile_path: "/t.jpg" }],
                            },
                            videos: { results: [{ site: "YouTube", type: "Trailer", key: "abc", official: true }] },
                            images: { logos: [{ file_path: "/logo.png", iso_639_1: "en", aspect_ratio: 2.5, vote_average: 1 }] },
                            release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification: "PG-13", type: 3 }] }] },
                        }),
                    };
                }
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        ratings: [
                            { source: "tomatoes", value: 83 },
                            { source: "popcorn", value: 90 },
                            { source: "imdb", value: 8.0, votes: 700_000 },
                        ],
                    }),
                };
            },
        },
    );
    assert.equal(calls.length, 3);
    assert.equal(row.payload.cast[0].name, "Timothée Chalamet");
    assert.equal(row.payload.runtime, "2h 35m");
    assert.equal(row.payload.trailer, "abc");
    assert.equal(row.payload.certification, "PG-13");
    assert.equal(row.payload.tomatoMeter, 83);
    assert.match(row.payload.logo, /logo\.png$/);
});

test("enrichIncomplete loads details and scores together when both missing", async () => {
    const calls = [];
    const row = await enrichIncomplete(
        {
            key: "movie|Dune",
            found: true,
            fetchedAt: 100,
            tmdbId: 438_631,
            title: "Dune",
            cast: [],
            scoresFetchedAt: null,
        },
        { tmdb: "tmdb-key", mdblist: "mdb-key" },
        {
            now: () => 300,
            fetcher: async (url) => {
                calls.push(url);
                if (url.includes("api.themoviedb.org")) {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            genres: [{ id: 12, name: "Adventure" }],
                            credits: { cast: [{ id: 1, name: "Timothée Chalamet", character: "Paul", profile_path: "/t.jpg" }] },
                        }),
                    };
                }
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ ratings: [{ source: "imdb", value: 8.3, votes: 500 }] }),
                };
            },
        },
    );
    assert.equal(calls.length, 2);
    assert.equal(row.payload.cast[0].name, "Timothée Chalamet");
    assert.equal(row.payload.imdbRating, 8.3);
});
