// Shared TMDB / MDBList fill-on-miss (lib/tmdb-upstream.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { enrichCast, enrichScores, fetchForKey, keysToFill, MAX_FILL_PER_LOOKUP } from "./tmdb-upstream.mjs";

test("keysToFill takes misses first then cast then score gaps, up to the limit", () => {
    const known = new Map([
        ["movie|A", { key: "movie|A", found: true, tmdbId: 1, cast: [], scoresFetchedAt: null }],
        ["movie|B", { key: "movie|B", found: true, tmdbId: 2, cast: [{ name: "X" }], tomatoMeter: 90, scoresFetchedAt: 1 }],
    ]);
    const todo = keysToFill(["movie|Miss", "movie|A", "movie|B", "movie|Other"], known, {
        limit: 2,
        fillScores: true,
        fillCast: true,
    });
    assert.deepEqual(
        todo.map((t) => [t.key, t.kind]),
        [
            ["movie|Miss", "miss"],
            ["movie|A", "cast"],
        ],
    );
    assert.equal(MAX_FILL_PER_LOOKUP, 6);
});

test("fetchForKey stores a miss and a hit with cast, genres and scores", async () => {
    const calls = [];
    const fetcher = async (url) => {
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
                    genres: [
                        { id: 12, name: "Adventure" },
                        { id: 878, name: "Science Fiction" },
                    ],
                    credits: {
                        cast: [
                            { id: 1190668, name: "Timothée Chalamet", character: "Paul Atreides", profile_path: "/t.jpg" },
                            { id: 2, name: "Zendaya", character: "Chani", profile_path: "/z.jpg" },
                        ],
                    },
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
    };
    const row = await fetchForKey("movie|Dune (2021)", { tmdb: "tmdb-key", mdblist: "mdb-key" }, fetcher, () => 1_700);
    assert.equal(row.found, true);
    assert.equal(row.payload.tmdbId, 438_631);
    assert.deepEqual(row.payload.genreIds, [12, 878]);
    assert.deepEqual(row.payload.genres, ["Adventure", "Science Fiction"]);
    assert.equal(row.payload.cast[0].name, "Timothée Chalamet");
    assert.equal(row.payload.cast[0].photo, "https://image.tmdb.org/t/p/w185/t.jpg");
    assert.equal(row.payload.tomatoMeter, 83);
    assert.equal(row.payload.popcornMeter, 90);
    assert.equal(row.payload.imdbRating, 8);
    assert.equal(row.payload.imdbVotes, 700_000);
    assert.equal(row.payload.poster, "https://image.tmdb.org/t/p/w500/x.jpg");
    assert.equal(calls.length, 3);

    const miss = await fetchForKey(
        "movie|No Such",
        { tmdb: "tmdb-key", mdblist: "" },
        async () => ({ ok: true, status: 200, json: async () => ({ results: [] }) }),
        () => 2,
    );
    assert.deepEqual(miss.payload, { found: false });
});

test("enrichScores adds MDBList fields to an existing row", async () => {
    const row = await enrichScores(
        {
            key: "tv|Lost",
            found: true,
            fetchedAt: 100,
            tmdbId: 4607,
            title: "Lost",
            scoresFetchedAt: null,
        },
        { tmdb: "t", mdblist: "m" },
        async () => ({
            ok: true,
            status: 200,
            json: async () => ({ ratings: [{ source: "imdb", value: 8.3, votes: 500 }] }),
        }),
        () => 200,
    );
    assert.equal(row.payload.imdbRating, 8.3);
    assert.equal(row.payload.scoresFetchedAt, 200);
    assert.equal(row.fetchedAt, 200);
});

test("enrichCast adds cast from TMDB details", async () => {
    const row = await enrichCast(
        {
            key: "movie|Dune",
            found: true,
            fetchedAt: 100,
            tmdbId: 438_631,
            title: "Dune",
            cast: [],
        },
        { tmdb: "tmdb-key", mdblist: "" },
        async () => ({
            ok: true,
            status: 200,
            json: async () => ({
                genres: [{ id: 12, name: "Adventure" }],
                credits: { cast: [{ id: 1, name: "Timothée Chalamet", character: "Paul", profile_path: "/t.jpg" }] },
            }),
        }),
        () => 300,
    );
    assert.equal(row.payload.cast[0].name, "Timothée Chalamet");
    assert.deepEqual(row.payload.genres, ["Adventure"]);
});
