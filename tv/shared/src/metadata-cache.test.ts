import assert from "node:assert/strict";
import { test } from "node:test";
import { MetadataCache, metadataCacheKey, parseRuntime, rowHasDetails, type SharedMetaRow } from "./metadata-cache.ts";
import { MemoryStore } from "./platform.ts";
import { fakeFetch } from "./test-fetch.ts";
import { detailsToSharedRow, sharedRowToDetails, Tmdb } from "./tmdb.ts";

test("metadata cache keys match Android Room", () => {
    assert.equal(metadataCacheKey("Dune (2021)", false), "movie|Dune (2021)");
    assert.equal(metadataCacheKey("Lost", true), "tv|Lost");
});

test("parseRuntime reverses runtimeText shapes", () => {
    assert.equal(parseRuntime("1h 52m"), 112);
    assert.equal(parseRuntime("48m"), 48);
    assert.equal(parseRuntime("2h"), 120);
    assert.equal(parseRuntime(null), null);
    assert.equal(parseRuntime("nope"), null);
});

test("rowHasDetails needs cast", () => {
    assert.equal(rowHasDetails({ key: "movie|X", found: true, fetchedAt: 1, cast: [{ name: "Ada" }] }), true);
    assert.equal(rowHasDetails({ key: "movie|X", found: true, fetchedAt: 1, cast: [] }), false);
    assert.equal(rowHasDetails({ key: "movie|X", found: false, fetchedAt: 1 }), false);
});

test("MetadataCache lookup and contribute use the account token", async () => {
    const fetch = fakeFetch((url, init) => {
        if (url.pathname === "/api/metadata/lookup") {
            assert.equal(init?.headers?.Authorization, "Bearer tok");
            const body = JSON.parse(String(init?.body ?? "{}")) as { keys: string[] };
            assert.deepEqual(body.keys, ["movie|Paper Boats"]);
            return {
                body: {
                    status: "ok",
                    rows: [
                        {
                            key: "movie|Paper Boats",
                            found: true,
                            fetchedAt: 1000,
                            tmdbId: 9,
                            title: "Paper Boats",
                            year: "2025",
                            overview: "Two friends.",
                            rating: 7.8,
                            genres: ["Drama"],
                            cast: [{ name: "Ada Lake", character: "June", photo: null, id: 1 }],
                            runtime: "1h 52m",
                            tomatoMeter: 91,
                            popcornMeter: 88,
                            imdbRating: 7.9,
                            imdbVotes: 12000,
                        },
                    ],
                },
            };
        }
        if (url.pathname === "/api/metadata/contribute") {
            assert.equal(init?.headers?.Authorization, "Bearer tok");
            return { body: { status: "ok", saved: 1 } };
        }
        return undefined;
    });
    const cache = new MetadataCache({
        fetch,
        token: async () => "tok",
        base: "https://www.tunedplayer.com",
    });
    const looked = await cache.lookup(["movie|Paper Boats"]);
    assert.equal(looked.ok, true);
    if (!looked.ok) return;
    assert.equal(looked.rows[0]?.title, "Paper Boats");
    assert.equal(rowHasDetails(looked.rows[0]!), true);

    await cache.contribute([{ key: "movie|X", found: false, fetchedAt: 1 }]);
    assert.equal(fetch.calls.filter((c) => c.url.includes("/contribute")).length, 1);

    const signedOut = new MetadataCache({ fetch, token: async () => null, base: "https://www.tunedplayer.com" });
    assert.deepEqual(await signedOut.lookup(["movie|X"]), { ok: true, rows: [] });
});

test("MetadataCache reports off and rate-limited", async () => {
    const off = fakeFetch(() => ({ status: 404, body: { status: "off" } }));
    assert.deepEqual(await new MetadataCache({ fetch: off, token: async () => "t" }).lookup(["movie|X"]), {
        ok: false,
        off: true,
    });
    const limited = fakeFetch(() => ({ status: 429, body: { status: "too many" } }));
    assert.deepEqual(await new MetadataCache({ fetch: limited, token: async () => "t" }).lookup(["movie|X"]), {
        ok: false,
        rateLimited: true,
    });
});

test("Tmdb details prefer the shared cache before TMDB", async () => {
    const row: SharedMetaRow = {
        key: "movie|EN | Paper Boats (2025) 4K",
        found: true,
        fetchedAt: 1000,
        tmdbId: 9,
        title: "Paper Boats",
        year: "2025",
        overview: "Two friends.",
        rating: 7.8,
        genres: ["Drama"],
        cast: [{ id: 1, name: "Ada Lake", character: "June", photo: "https://image.tmdb.org/t/p/w185/a.jpg" }],
        runtime: "1h 52m",
        poster: "https://image.tmdb.org/t/p/w500/p.jpg",
        backdrop: "https://image.tmdb.org/t/p/w1280/b.jpg",
        trailer: "dQw4w9WgXcQ",
        logo: null,
        certification: "14A",
        tomatoMeter: 91,
        popcornMeter: null,
        imdbRating: 7.9,
        imdbVotes: 1000,
    };
    const fetch = fakeFetch((url) => {
        if (url.pathname === "/api/metadata/lookup") return { body: { status: "ok", rows: [row] } };
        return { body: { results: [{ id: 99 }] } };
    });
    const shared = new MetadataCache({ fetch, token: async () => "tok", base: "https://www.tunedplayer.com" });
    const movie = await new Tmdb(fetch, new MemoryStore(), "k3y", () => 1000, "en-CA", "", shared).details(
        "movie",
        "EN | Paper Boats (2025) 4K",
    );
    assert.equal(movie?.tmdbId, 9);
    assert.equal(movie?.runtime, 112);
    assert.equal(movie?.tomatoMeter, 91);
    assert.equal(
        fetch.calls.some((c) => c.url.includes("api.themoviedb.org")),
        false,
        "shared hit skips TMDB",
    );
});

test("Tmdb contributes after a provider fetch and skips TMDB on a shared miss", async () => {
    const fetch = fakeFetch((url) => {
        if (url.pathname === "/api/metadata/lookup") {
            return { body: { status: "ok", rows: [{ key: "movie|Nothing Like It", found: false, fetchedAt: 1 }] } };
        }
        if (url.pathname === "/api/metadata/contribute") return { body: { status: "ok", saved: 1 } };
        return { body: { results: [{ id: 1 }] } };
    });
    const shared = new MetadataCache({ fetch, token: async () => "tok" });
    assert.equal(
        await new Tmdb(fetch, new MemoryStore(), "k3y", () => 1000, "en-CA", "", shared).details("movie", "Nothing Like It"),
        null,
    );
    assert.equal(
        fetch.calls.some((c) => c.url.includes("api.themoviedb.org")),
        false,
    );

    const provider = fakeFetch((url) => {
        if (url.pathname === "/api/metadata/lookup") return { body: { status: "ok", rows: [] } };
        if (url.pathname === "/api/metadata/contribute") return { body: { status: "ok", saved: 1 } };
        if (url.pathname === "/3/search/movie") return { body: { results: [{ id: 9 }] } };
        if (url.pathname === "/3/movie/9") {
            return {
                body: {
                    id: 9,
                    title: "Paper Boats",
                    overview: "Two friends.",
                    release_date: "2025-01-01",
                    vote_average: 7.8,
                    runtime: 112,
                    genres: [{ name: "Drama" }],
                    poster_path: "/p.jpg",
                    backdrop_path: "/b.jpg",
                    credits: { cast: [{ id: 1, name: "Ada Lake", character: "June", profile_path: "/a.jpg" }] },
                    videos: { results: [{ site: "YouTube", type: "Trailer", key: "dQw4w9WgXcQ", official: true }] },
                    images: { logos: [] },
                    release_dates: { results: [{ iso_3166_1: "CA", release_dates: [{ certification: "14A", type: 3 }] }] },
                },
            };
        }
        return undefined;
    });
    const cache = new MetadataCache({ fetch: provider, token: async () => "tok" });
    const movie = await new Tmdb(provider, new MemoryStore(), "k3y", () => 2000, "en-CA", "", cache).details("movie", "Paper Boats");
    assert.equal(movie?.title, "Paper Boats");
    await new Promise((r) => setTimeout(r, 10));
    const contribute = provider.calls.find((c) => c.url.includes("/contribute"));
    assert.ok(contribute);
    const body = JSON.parse(String(contribute!.init?.body ?? "{}")) as { rows: SharedMetaRow[] };
    assert.equal(body.rows[0]?.key, "movie|Paper Boats");
    assert.equal(body.rows[0]?.found, true);
    assert.equal(body.rows[0]?.cast?.[0]?.name, "Ada Lake");
});

test("sharedRowToDetails and detailsToSharedRow round-trip the fields a page needs", () => {
    const details = sharedRowToDetails({
        key: "movie|X",
        found: true,
        fetchedAt: 1,
        tmdbId: 9,
        title: "Paper Boats",
        year: "2025",
        overview: "Two friends.",
        rating: 7.8,
        genres: ["Drama"],
        cast: [{ id: 1, name: "Ada", character: "June", photo: null }],
        runtime: "1h 52m",
        tomatoMeter: 90,
    });
    assert.equal(details.runtime, 112);
    const row = detailsToSharedRow("movie|X", details, 50);
    assert.equal(row.runtime, "1h 52m");
    assert.equal(row.tomatoMeter, 90);
    assert.equal(row.scoresFetchedAt, 50);
});
