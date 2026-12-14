// For you on the TVs: Open on, popular, the hero's sources, and Trakt's watchlist and TMDB's trending list matched
// into the playlist against stand-in servers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FOR_YOU_WORDS } from "./for-you-strings.ts";
import {
    FOR_YOU_SHELF,
    becauseExcludeKeys,
    heroFor,
    heroStep,
    interleave,
    mergeBecauseWanted,
    moreWithExcludeKeys,
    moreWithWanted,
    networkShelves,
    newForYouShows,
    nextStartTab,
    openingTab,
    pickBecauseSeeds,
    pickMoreWithPeople,
    pickTimeOfDayChannels,
    popularTitles,
    readRecommendations,
    readTrending,
    readWatchlist,
    timeOfDayBucket,
    wantsNetwork,
    watchlistPath,
} from "./for-you.ts";
import { LANGUAGES } from "./i18n.ts";
import { MemoryStore } from "./platform.ts";
import type { SeenEpisode } from "./seen.ts";
import { fakeFetch } from "./test-fetch.ts";
import { Tmdb, type Credit } from "./tmdb.ts";
import { Trakt } from "./trakt.ts";

interface T {
    id: string;
    name: string;
    year: number | null;
    art?: boolean;
    rating?: number | null;
}
const title = (id: string, name: string, extra: Partial<T> = {}): T => ({ id, name, year: null, art: true, ...extra });

test("Open on reads Android's StartTab: For you by default, Where I left off falls back to For you", () => {
    assert.equal(openingTab(undefined, null), "forYou");
    assert.equal(openingTab("HOME", "live"), "forYou");
    assert.equal(openingTab("LIVE", null), "live");
    assert.equal(openingTab("FAVOURITES", null), "live");
    assert.equal(openingTab("MOVIES", null), "movies");
    assert.equal(openingTab("SHOWS", null), "shows");
    assert.equal(openingTab("LAST", "shows"), "shows");
    assert.equal(openingTab("LAST", null), "forYou");
});

test("popular is the highest ratings on the device, unrated left out, ties in playlist order", () => {
    const items = [
        title("a", "A", { rating: 7 }),
        title("b", "B", { rating: null }),
        title("c", "C", { rating: 9 }),
        title("d", "D", { rating: 7 }),
    ];
    assert.deepEqual(
        popularTitles(items, (x) => x.rating).map((x) => x.id),
        ["c", "a", "d"],
    );
    const many = Array.from({ length: 30 }, (_, i) => title(`x${i}`, `X${i}`, { rating: i + 1 }));
    assert.equal(popularTitles(many, (x) => x.rating).length, FOR_YOU_SHELF);
});

test("the hero takes turns: watching, favourites (movies and shows alternating), then popular", () => {
    assert.deepEqual(interleave([1, 3], [2, 4, 6]), [1, 2, 3, 4, 6]);
    const hero = heroFor(
        {
            watching: [title("w1", "W1"), title("w2", "W2")],
            favouriteMovies: [title("fm", "FM")],
            favouriteShows: [title("fs", "FS")],
            popularMovies: [title("pm", "PM"), title("w1", "W1")],
            popularShows: [title("ps", "PS")],
        },
        (x) => x.id,
        (x) => x.art !== false,
    );
    assert.deepEqual(
        hero.map((p) => `${p.badge}:${p.item.id}`),
        ["continue:w1", "favourite:fm", "popular:pm", "continue:w2", "favourite:fs", "popular:ps"],
    );
    assert.equal(heroStep(0, -1, 4), 3);
    assert.equal(heroStep(3, 1, 4), 0);
    assert.equal(heroStep(0, 1, 0), 0);
});

test("For you's words are in every TV language", () => {
    for (const lang of LANGUAGES) {
        const w = FOR_YOU_WORDS[lang];
        assert.ok(w, lang);
        for (const [key, value] of Object.entries(FOR_YOU_WORDS.en)) {
            const got = (w as unknown as Record<string, unknown>)[key];
            assert.equal(typeof got, typeof value, `${lang}.${key}`);
            if (typeof got === "string") assert.ok(got.trim(), `${lang}.${key}`);
        }
        assert.match(w.heroPage(2, 6), /2/);
        assert.match(w.becauseYouWatched("Harbour Town"), /Harbour Town/);
        assert.match(w.moreWith("Ada"), /Ada/);
        assert.ok(w.onNowEvening.trim());
    }
});

test("time-of-day channels prefer favourites then recent and skip off-air", () => {
    assert.equal(timeOfDayBucket(5), "morning");
    assert.equal(timeOfDayBucket(12), "afternoon");
    assert.equal(timeOfDayBucket(18), "evening");
    assert.equal(timeOfDayBucket(23), "late");
    const rows = pickTimeOfDayChannels(
        [
            { id: 1, on: true },
            { id: 2, on: false },
            { id: 3, on: true },
        ],
        [
            { id: 3, on: true },
            { id: 4, on: true },
        ],
        [
            { id: 4, on: true },
            { id: 5, on: true },
            { id: 1, on: true },
        ],
        (c) => c.id,
        (c) => c.on,
        4,
    );
    assert.deepEqual(
        rows.map((c) => c.id),
        [1, 3, 4, 5],
    );
});

test("Trakt's watchlist is read newest first as titles to match", async () => {
    assert.equal(watchlistPath(true), "/sync/watchlist/shows/added/desc?page=1&limit=60");
    assert.deepEqual(readWatchlist(JSON.stringify([{ movie: { title: "Heat", year: 1995 } }, { movie: {} }]), false), [
        { title: "Heat", year: 1995 },
    ]);
    assert.equal(readWatchlist("nope", true), null);
    const store = new MemoryStore();
    await store.set("trakt.token", JSON.stringify({ access: "a", refresh: "r", expiresAt: Date.now() + 30 * 86_400_000, username: "u" }));
    const fetch = fakeFetch((url, init) => {
        assert.equal(init.headers?.Authorization, "Bearer a");
        if (url.pathname === "/sync/watchlist/movies/added/desc") return { body: [{ movie: { title: "Arrival", year: 2016 } }] };
        if (url.pathname === "/sync/watchlist/shows/added/desc") return { status: 500, body: "" };
        return undefined;
    });
    const trakt = new Trakt({ fetch, store, clientId: "cid" });
    assert.deepEqual(readWatchlist(await trakt.read(watchlistPath(false)), false), [{ title: "Arrival", year: 2016 }]);
    assert.equal(await trakt.read(watchlistPath(true)), null);
    assert.equal(readWatchlist(null, true), null);
    assert.equal(await new Trakt({ fetch, store: new MemoryStore(), clientId: "cid" }).read(watchlistPath(false)), null);
});

test("Because you watched seeds and merges drop known titles", () => {
    type Row = { name: string; tv: boolean; tmdbId: number | null };
    const seeds = pickBecauseSeeds(
        [
            { name: "Continue A", tv: false, tmdbId: 1 },
            { name: "No id", tv: true, tmdbId: null },
            { name: "Continue B", tv: true, tmdbId: 2 },
        ] satisfies Row[],
        [{ name: "Fav Film", tv: false, tmdbId: 3 }] satisfies Row[],
        [{ name: "Fav Show", tv: true, tmdbId: 4 }] satisfies Row[],
        (r) => r.name,
        (r) => r.tv,
        (r) => r.tmdbId,
        3,
    );
    assert.deepEqual(seeds, [
        { title: "Continue A", tv: false, tmdbId: 1 },
        { title: "Continue B", tv: true, tmdbId: 2 },
        { title: "Fav Film", tv: false, tmdbId: 3 },
    ]);
    const merged = mergeBecauseWanted(
        [
            [
                { title: "Continue A", year: 2010 },
                { title: "From A", year: 2020 },
            ],
            [{ title: "From B", year: 2019 }],
        ],
        seeds,
        becauseExcludeKeys(["EN | From A (2020) 4K"]),
        2,
    );
    assert.deepEqual(merged, [{ title: "From B", year: 2019 }]);
    assert.deepEqual(
        readRecommendations({ results: [{ title: "Heat", release_date: "1995-01-01" }] }, false),
        readTrending({ results: [{ title: "Heat", release_date: "1995-01-01" }] }, false),
    );
});

test("More with people and credits drop known titles", () => {
    type Row = { cast: { name: string; personId: number }[] };
    const people = pickMoreWithPeople(
        [
            {
                cast: [
                    { name: "Alice", personId: 1 },
                    { name: "Bob", personId: 2 },
                ],
            },
            { cast: [{ name: "No id", personId: 0 }] },
        ] satisfies Row[],
        [
            {
                cast: [
                    { name: "Alice", personId: 1 },
                    { name: "Cara", personId: 3 },
                ],
            },
        ] satisfies Row[],
        [{ cast: [{ name: "Dan", personId: 4 }] }] satisfies Row[],
        (r) => r.cast,
        3,
    );
    assert.deepEqual(people, [
        { name: "Alice", personId: 1 },
        { name: "Bob", personId: 2 },
        { name: "Cara", personId: 3 },
    ]);
    const credits: Credit[] = [
        { tmdbId: 1, tv: false, title: "Old Film", date: "1990-01-01", character: null, poster: null, episodes: null, genreIds: [] },
        { tmdbId: 2, tv: false, title: "New Film", date: "2020-06-01", character: null, poster: null, episodes: null, genreIds: [] },
        { tmdbId: 3, tv: true, title: "Continue Row", date: "2015-01-01", character: null, poster: null, episodes: null, genreIds: [] },
        { tmdbId: 4, tv: false, title: "Undated", date: null, character: null, poster: null, episodes: null, genreIds: [] },
        { tmdbId: 5, tv: false, title: "Talk", date: "2018-01-01", character: null, poster: null, episodes: null, genreIds: [10767] },
    ];
    assert.deepEqual(moreWithWanted(credits, moreWithExcludeKeys(["Continue Row", "EN | New Film (2020) 4K"]), 2), [
        { title: "Old Film", year: 1990 },
        { title: "Undated", year: null },
    ]);
});

test("TMDB's trending week is read as titles and kept a day", async () => {
    assert.deepEqual(
        readTrending(
            {
                results: [{ name: "Severance", first_air_date: "2022-02-18" }, { title: "Dune: Part Two", release_date: "2024-02-27" }, {}],
            },
            true,
        ),
        [
            { title: "Severance", year: 2022 },
            // A show list reads first_air_date only, as Android does.
            { title: "Dune: Part Two", year: null },
        ],
    );
    let now = 1_000_000;
    const fetch = fakeFetch((url) =>
        url.pathname === "/3/trending/movie/week"
            ? { body: { results: [{ title: "Dune: Part Two", release_date: "2024-02-27" }] } }
            : undefined,
    );
    const tmdb = new Tmdb(fetch, new MemoryStore(), "k3y", () => now);
    const films = (p: unknown) => readTrending(p, false);
    assert.deepEqual(await tmdb.trending(false, films), [{ title: "Dune: Part Two", year: 2024 }]);
    await tmdb.trending(false, films);
    assert.equal(fetch.calls.length, 1);
    now += 25 * 3600_000;
    await tmdb.trending(false, films);
    assert.equal(fetch.calls.length, 2);
    assert.deepEqual(await new Tmdb(fetch, new MemoryStore(), "").trending(true, films), []);
});

test("network shelves keep only titles the playlist has, each once, in the listed order", async () => {
    const movies = [title("m1", "EN | Dune: Part Two (2024) 4K"), title("m2", "Heat (1995)"), title("m3", "Arrival")];
    const shows = [title("s1", "Severance"), title("s2", "The Office (US)")];
    const net = {
        trakt: {
            available: true,
            state: async () => ({ signedIn: true }),
            read: async (path: string) =>
                JSON.stringify(
                    path.includes("/shows/")
                        ? [{ show: { title: "Severance", year: 2022 } }]
                        : [{ movie: { title: "Arrival", year: 2016 } }, { movie: { title: "Missing" } }],
                ),
        },
        tmdb: {
            enabled: true,
            trending: async <W>(tv: boolean, read: (page: unknown) => W[]) =>
                read({
                    results: tv
                        ? [{ name: "Nope Show" }]
                        : [
                              { title: "Dune: Part Two", release_date: "2024-03-01" },
                              { title: "Heat", release_date: "1995-12-15" },
                              { title: "Heat" },
                          ],
                }),
        },
    };
    assert.equal(await wantsNetwork(net), true);
    assert.equal(await wantsNetwork({}), false);
    assert.equal(await wantsNetwork({ trakt: { ...net.trakt, state: async () => ({ signedIn: false }) } }), false);
    const got = await networkShelves(net, { movies, shows, id: (x) => x.id, name: (x) => x.name, year: (x) => x.year });
    assert.deepEqual(
        got.watchlist.map((x) => x.id),
        ["m3", "s1"],
    );
    assert.deepEqual(
        got.trendingMovies.map((x) => x.id),
        ["m1", "m2"],
    );
    assert.deepEqual(got.trendingShows, []);
    assert.deepEqual(got.becauseYouWatched, []);
    assert.equal(got.becauseYouSeed, null);
    const signedOut = await networkShelves(
        { trakt: { ...net.trakt, state: async () => ({ signedIn: false }) } },
        {
            movies,
            shows,
            id: (x) => x.id,
            name: (x) => x.name,
            year: (x) => x.year,
        },
    );
    assert.deepEqual(signedOut, {
        watchlist: [],
        trendingMovies: [],
        trendingShows: [],
        becauseYouWatched: [],
        becauseYouSeed: null,
    });
});

test("New for you keeps opened shows with new episodes, most new first", () => {
    const shows = [title("a", "Show A"), title("b", "Show B"), title("c", "Show C")];
    const episodes: Record<string, string[]> = { a: ["a1", "a2"], b: ["b1"], c: ["c1", "c2", "c3"] };
    const seen: SeenEpisode[] = [
        { showKey: "show a", itemId: "a1" },
        { showKey: "show b", itemId: "b1" },
        { showKey: "show c", itemId: "c1" },
    ];
    const got = newForYouShows(
        shows,
        (s) => episodes[s.id] ?? [],
        (s) => s.name.toLowerCase(),
        seen,
        20,
    );
    assert.deepEqual(
        got.map((x) => x.id),
        ["c", "a"],
    );
});
