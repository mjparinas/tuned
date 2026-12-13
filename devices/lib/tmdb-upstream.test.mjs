// Shared TMDB / MDBList fill-on-miss (lib/tmdb-upstream.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { enrichScores, fetchForKey, keysToFill, MAX_FILL_PER_LOOKUP } from "./tmdb-upstream.mjs";

test("keysToFill takes misses first then score gaps, up to the limit", () => {
    const known = new Map([
        ["movie|A", { key: "movie|A", found: true, tmdbId: 1, scoresFetchedAt: null }],
        ["movie|B", { key: "movie|B", found: true, tmdbId: 2, tomatoMeter: 90, scoresFetchedAt: 1 }],
    ]);
    const todo = keysToFill(["movie|Miss", "movie|A", "movie|B", "movie|Other"], known, {
        limit: 2,
        fillScores: true,
    });
    assert.deepEqual(
        todo.map((t) => [t.key, t.kind]),
        [
            ["movie|Miss", "miss"],
            ["movie|A", "scores"],
        ],
    );
    assert.equal(MAX_FILL_PER_LOOKUP, 6);
});

test("fetchForKey stores a miss and a hit with genres and scores", async () => {
    const calls = [];
    const fetcher = async (url) => {
        calls.push(url);
        if (url.includes("api.themoviedb.org")) {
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
    assert.equal(row.payload.tomatoMeter, 83);
    assert.equal(row.payload.popcornMeter, 90);
    assert.equal(row.payload.imdbRating, 8);
    assert.equal(row.payload.imdbVotes, 700_000);
    assert.equal(row.payload.poster, "https://image.tmdb.org/t/p/w500/x.jpg");
    assert.equal(calls.length, 2);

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
