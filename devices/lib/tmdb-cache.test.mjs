// Shared TMDB metadata cache (lib/tmdb-cache.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_CONTRIBUTE_ROWS, MAX_LOOKUP_KEYS, readContribute, readLookup, readRow } from "./tmdb-cache.mjs";

test("a lookup lists its keys once", () => {
    assert.deepEqual(readLookup({ keys: ["movie|Dune", "tv|Lost", "movie|Dune"] }), {
        keys: ["movie|Dune", "tv|Lost"],
    });
});

test("a lookup turns malformed bodies and empty lists away", () => {
    assert.equal(readLookup(null).error, "bad request");
    assert.equal(readLookup({ keys: [] }).error, "bad request");
    assert.equal(readLookup({ keys: ["movie|Dune", 7] }).error, "bad request");
    assert.equal(readLookup({ keys: Array.from({ length: MAX_LOOKUP_KEYS + 1 }, (_, i) => `movie|${i}`) }).error, "too many");
});

test("a lookup leaves out keys it can't hold and answers the rest", () => {
    // One odd provider title used to turn a whole batch of 200 away (crash report, 2026-12-14).
    assert.deepEqual(
        readLookup({
            keys: [
                "film|Dune",
                "movie|",
                "movie|Line\nbreak",
                `tv|${"x".repeat(501)}`,
                "tv|EN - Steel Ball Run: JoJo's Bizarre Adventure (2026) (JP)",
            ],
        }),
        { keys: ["tv|EN - Steel Ball Run: JoJo's Bizarre Adventure (2026) (JP)"] },
    );
    assert.deepEqual(readLookup({ keys: ["movie|"] }), { keys: [] });
});

test("a found contribute row keeps its summary fields", () => {
    const row = readRow({
        key: "movie|Dune (2021)",
        found: true,
        fetchedAt: 1_700_000_000_000,
        tmdbId: 438_631,
        title: "Dune",
        year: "2021",
        overview: "A desert.",
        rating: 8.1,
        poster: "https://image.tmdb.org/t/p/w500/x.jpg",
        backdrop: "https://image.tmdb.org/t/p/w1280/y.jpg",
        genres: ["Adventure", "Science Fiction"],
        genreIds: [12, 878],
        tomatoMeter: 83,
        popcornMeter: 90,
        imdbRating: 8.0,
        imdbVotes: 700_000,
        scoresFetchedAt: 1_700_000_000_000,
        cast: [
            {
                name: "Timothée Chalamet",
                character: "Paul Atreides",
                photo: "https://image.tmdb.org/t/p/w185/t.jpg",
                id: 1190668,
            },
        ],
    });
    assert.equal(row.key, "movie|Dune (2021)");
    assert.equal(row.found, true);
    assert.equal(row.payload.tmdbId, 438_631);
    assert.equal(row.payload.rating, 8.1);
    assert.equal(row.payload.poster, "https://image.tmdb.org/t/p/w500/x.jpg");
    assert.deepEqual(row.payload.genres, ["Adventure", "Science Fiction"]);
    assert.deepEqual(row.payload.genreIds, [12, 878]);
    assert.equal(row.payload.tomatoMeter, 83);
    assert.equal(row.payload.popcornMeter, 90);
    assert.equal(row.payload.imdbRating, 8.0);
    assert.equal(row.payload.imdbVotes, 700_000);
    assert.equal(row.payload.cast[0].name, "Timothée Chalamet");
    assert.equal(row.payload.cast[0].id, 1_190_668);
});

test("a miss is stored without a tmdb id", () => {
    const row = readRow({ key: "tv|No Such Show", found: false, fetchedAt: 1 });
    assert.deepEqual(row.payload, { found: false });
});

test("a miss from the app up to 2.49 has no found and is still a miss", () => {
    // kotlinx.serialization left `found: false` out because it matched the default (crash report, 2026-12-14).
    const read = readContribute({ rows: [{ key: "tv|EN - Clerks 4K (2000) JAY AND SILENT BOB", fetchedAt: 1_797_219_196_132 }] });
    assert.deepEqual(read.rows, [
        { key: "tv|EN - Clerks 4K (2000) JAY AND SILENT BOB", found: false, fetchedAt: 1_797_219_196_132, payload: { found: false } },
    ]);
    assert.equal(readRow({ key: "movie|X", found: "no", fetchedAt: 1 }), null);
});

test("contribute keeps the good rows when one is bad", () => {
    const good = { key: "movie|Dune", found: false, fetchedAt: 1 };
    assert.deepEqual(readContribute({ rows: [{ key: "movie|X", found: true, fetchedAt: 1 }, good] }).rows, [readRow(good)]);
    assert.deepEqual(readContribute({ rows: [{ key: "movie|", found: false, fetchedAt: 1 }] }).rows, []);
});

test("contribute turns bad bodies and rows away", () => {
    assert.equal(readContribute(null).error, "bad request");
    assert.equal(readContribute({ rows: [] }).error, "bad request");
    assert.equal(readRow({ key: "movie|X", found: true, fetchedAt: 1, tmdbId: 0, title: "X" }), null);
    assert.equal(
        readRow({ key: "movie|X", found: true, fetchedAt: 1, tmdbId: 1, title: "X", poster: "http://insecure" }).payload.poster,
        null,
    );
    assert.equal(
        readContribute({
            rows: Array.from({ length: MAX_CONTRIBUTE_ROWS + 1 }, (_, i) => ({ key: `movie|${i}`, found: false, fetchedAt: 1 })),
        }).error,
        "too many",
    );
});

test("contribute keeps the first of a repeated key", () => {
    const a = { key: "movie|A", found: false, fetchedAt: 1 };
    const b = { key: "movie|A", found: false, fetchedAt: 2 };
    assert.deepEqual(readContribute({ rows: [a, b] }).rows, [readRow(a)]);
});
