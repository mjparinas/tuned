// The shared search, favourites and TMDB details (docs/decisions/vega.md, tizen.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    Favourites,
    favouritesInOrder,
    favouritesKey,
    moveFavourite,
    showFavouriteId,
    showFavouriteIdHex,
    showFavouritesOnTv,
} from "./favourites.ts";
import { MemoryStore } from "./platform.ts";
import { matcher, search, searchText } from "./search.ts";
import { fnv64, idToHex } from "./stableid.ts";
import { fakeFetch } from "./test-fetch.ts";
import {
    creditMatches,
    episodeArt,
    episodeStill,
    findCreditInPlaylist,
    orderCredits,
    runtimeText,
    LOGOS,
    pickCertification,
    pickLogo,
    Tmdb,
    tmdbQuery,
    trailer,
    type Credit,
} from "./tmdb.ts";

const film = (id: number, title: string, date: string | null): Credit => ({
    tmdbId: id,
    tv: false,
    title,
    date,
    character: null,
    poster: null,
    episodes: null,
    genreIds: [],
});

test("search takes off accents and punctuation, and every typed word must start a word", () => {
    assert.equal(searchText("Télé-Québec HD"), "tele quebec hd");
    assert.equal(searchText("Łódź: Żurek & Ćma"), "lodz zurek cma");
    const m = matcher("tele que")!;
    assert.equal(m("Télé-Québec"), true);
    assert.equal(m("Hotel Quebec"), false);
    assert.equal(matcher("  "), null);
    assert.equal(matcher("The Santa Clause")!("EN - The Santa Clause 1 (1994)"), true);
    assert.equal(matcher("The Santa Clause")!("Santa Clause"), true);
    assert.equal(matcher("Oceans Eleven")!("Ocean's Eleven"), true);
    assert.equal(matcher("spiderman")!("Spider-Man"), true);
    assert.equal(matcher("Spider Man")!("SpiderMan"), true);
    assert.equal(matcher("gun")!("Topgun"), false);
    const items = ["Northside News", "News at Noon", "Newsroom", "Kids"];
    assert.deepEqual(
        search(items, "news", (x) => x),
        ["Northside News", "News at Noon", "Newsroom"],
    );
    assert.deepEqual(
        search(items, "new", (x) => x, 2),
        ["Northside News", "News at Noon"],
    );
});

test("favourites are kept per playlist and survive a restart", async () => {
    const store = new MemoryStore();
    const a = new Favourites(store, favouritesKey("p1"));
    const seen: number[] = [];
    a.onChange((ids) => seen.push(ids.size));
    await a.load();
    assert.equal(await a.toggle("m7"), true);
    assert.equal(await a.toggle("c1"), true);
    assert.equal(await a.toggle("c1"), false);
    assert.deepEqual(seen, [0, 1, 2, 1]);
    const again = new Favourites(store, "favourites.p1");
    assert.deepEqual([...(await again.load())], ["m7"]);
    assert.equal((await new Favourites(store, favouritesKey("p2")).load()).size, 0);
    await store.set("favourites.p3", "not json");
    assert.equal((await new Favourites(store, favouritesKey("p3")).load()).size, 0);
});

test("a whole show's favourite id matches Android's StableId.show, and maps backup ids onto this TV's shows", () => {
    // core/StableIdTest: StableId.show("breaking bad") is pinned so every device agrees.
    assert.equal(showFavouriteId("breaking bad"), "-8280274774364748610");
    assert.equal(showFavouriteId(searchText("Breaking Bad")), showFavouriteId("breaking bad"));
    assert.notEqual(showFavouriteId("breaking bad"), fnv64("breaking bad"));
    assert.equal(showFavouriteIdHex("breaking bad"), idToHex("-8280274774364748610"));
    const harbour = showFavouriteId("harbour town");
    const other = showFavouriteId("paper boats");
    assert.deepEqual(
        showFavouritesOnTv(
            [other, harbour, "999"],
            [
                { id: "s1", showKey: "harbour town" },
                { id: "s2", showKey: "coast guard" },
            ],
        ),
        ["s1"],
    );
    assert.deepEqual(showFavouritesOnTv([], [{ id: "s1", showKey: "harbour town" }]), []);
});

test("favourites keep custom order and reorder persists", async () => {
    assert.deepEqual(moveFavourite(["a", "b", "c"], 2, -1), ["a", "c", "b"]);
    assert.deepEqual(moveFavourite(["a", "b", "c"], 0, -1), ["a", "b", "c"]);
    const items = [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
        { id: "c", name: "C" },
    ];
    assert.deepEqual(
        favouritesInOrder(items, ["c", "a", "gone"]).map((i) => i.id),
        ["c", "a"],
    );
    const store = new MemoryStore();
    const favs = new Favourites(store, favouritesKey("order"));
    await favs.load();
    await favs.toggle("a");
    await favs.toggle("b");
    await favs.toggle("c");
    assert.deepEqual([...favs.ordered], ["a", "b", "c"]);
    await favs.reorder(["c", "a", "b"]);
    assert.deepEqual([...favs.ordered], ["c", "a", "b"]);
    const again = new Favourites(store, favouritesKey("order"));
    await again.load();
    assert.deepEqual([...again.ordered], ["c", "a", "b"]);
});

test("TMDB cleans the provider's name, finds the title once and keeps it", async () => {
    assert.deepEqual(tmdbQuery("EN | Paper Boats (2025) 4K"), { title: "Paper Boats", year: 2025 });
    assert.deepEqual(tmdbQuery("[FR] Le Film - 1999"), { title: "Le Film", year: 1999 });
    assert.equal(runtimeText(112), "1h 52m");
    assert.equal(runtimeText(48), "48m");
    assert.equal(runtimeText(null), null);
    assert.equal(
        trailer([
            { site: "YouTube", type: "Teaser", key: "teaser" },
            { site: "YouTube", type: "Trailer", key: "fan" },
            { site: "YouTube", type: "Trailer", key: "official", official: true },
            { site: "Vimeo", type: "Trailer", key: "vimeo" },
        ]),
        "official",
    );
    assert.equal(trailer([{ site: "YouTube", type: "Teaser", key: "teaser" }]), "teaser");
    assert.equal(trailer([]), null);

    const fetch = fakeFetch((url) => {
        if (url.pathname === "/3/search/movie")
            return { body: { results: url.searchParams.get("primary_release_year") === "2025" ? [{ id: 9 }] : [] } };
        if (url.pathname === "/3/movie/9")
            return {
                body: {
                    id: 9,
                    title: "Paper Boats",
                    overview: "Two friends.",
                    release_date: "2025-03-01",
                    vote_average: 7.84,
                    runtime: 112,
                    genres: [{ id: 18, name: "Drama" }],
                    poster_path: "/p.jpg",
                    backdrop_path: "/b.jpg",
                    credits: { cast: [{ id: 1, name: "Ada Lake", character: "June", profile_path: "/a.jpg" }] },
                    videos: {
                        results: [
                            { site: "YouTube", type: "Teaser", key: "teaser" },
                            { site: "YouTube", type: "Trailer", key: "dQw4w9WgXcQ", official: true },
                        ],
                    },
                    release_dates: {
                        results: [
                            { iso_3166_1: "US", release_dates: [{ certification: "PG-13", type: 3 }] },
                            { iso_3166_1: "CA", release_dates: [{ certification: "14A", type: 3 }] },
                        ],
                    },
                },
            };
        if (url.pathname === "/3/search/tv") return { body: { results: [{ id: 4 }] } };
        if (url.pathname === "/3/tv/4") return { body: { id: 4, name: "Harbour Street", episode_run_time: [44], number_of_seasons: 2 } };
        if (url.pathname === "/3/tv/4/season/1")
            return {
                body: {
                    episodes: [
                        { episode_number: 1, name: "A Ship Comes In" },
                        { episode_number: 2, name: "Episode 2" },
                    ],
                },
            };
        return undefined;
    });
    let now = 1000;
    const store = new MemoryStore();
    const tmdb = new Tmdb(fetch, store, "k3y", () => now);
    const movie = await tmdb.details("movie", "EN | Paper Boats (2025) 4K");
    assert.deepEqual(movie, {
        tmdbId: 9,
        title: "Paper Boats",
        overview: "Two friends.",
        year: 2025,
        rating: 7.8,
        runtime: 112,
        genres: ["Drama"],
        genreIds: [18],
        poster: "https://image.tmdb.org/t/p/w500/p.jpg",
        backdrop: "https://image.tmdb.org/t/p/w1280/b.jpg",
        cast: [{ id: 1, name: "Ada Lake", character: "June", photo: "https://image.tmdb.org/t/p/w185/a.jpg" }],
        seasons: null,
        trailer: "dQw4w9WgXcQ",
        logo: null,
        certification: "14A",
        tomatoMeter: null,
        popcornMeter: null,
        imdbRating: null,
        imdbVotes: null,
    });
    assert.match(fetch.calls[0].url, /api_key=k3y/);
    const asked = fetch.calls.length;
    await tmdb.details("movie", "EN | Paper Boats (2025) 4K");
    assert.equal(fetch.calls.length, asked, "the second look comes from the store");

    const show = await tmdb.details("show", "Harbour Street");
    assert.equal(show?.runtime, 44);
    const episodes = await tmdb.season(show!.tmdbId, 1);
    assert.deepEqual(
        episodes.map((e) => [e.episode, e.name]),
        [
            [1, "A Ship Comes In"],
            [2, null],
        ],
    );

    // No match is asked about again after a day, not on every look.
    assert.equal(await tmdb.details("movie", "Nothing Like It"), null);
    const before = fetch.calls.length;
    assert.equal(await tmdb.details("movie", "Nothing Like It"), null);
    assert.equal(fetch.calls.length, before);
    now += 25 * 3600 * 1000;
    await tmdb.details("movie", "Nothing Like It");
    assert.ok(fetch.calls.length > before);

    // A v4 token goes in a header; no key turns TMDB off.
    const tokenFetch = fakeFetch(() => ({ body: { results: [] } }));
    await new Tmdb(tokenFetch, new MemoryStore(), "eyJabc").details("movie", "X");
    assert.equal(tokenFetch.calls[0].init.headers?.Authorization, "Bearer eyJabc");
    assert.doesNotMatch(tokenFetch.calls[0].url, /api_key/);
    assert.equal(await new Tmdb(tokenFetch, new MemoryStore(), "").details("movie", "X"), null);
});

test("the title logo prefers the TV's language, then English, then neutral, and rides on the details request", async () => {
    const logos = [
        { path: "/neutral.png", language: null, aspect: 3, votes: 9 },
        { path: "/en-tall.png", language: "en", aspect: 0.6, votes: 9 },
        { path: "/en.png", language: "en", aspect: 4, votes: 5 },
        { path: "/fr.svg", language: "fr", aspect: 4, votes: 9 },
        { path: "/fr.png", language: "fr", aspect: 3.5, votes: 1 },
    ];
    assert.equal(pickLogo(logos, "fr-CA"), `${LOGOS}/fr.png`);
    assert.equal(pickLogo(logos, "de"), `${LOGOS}/en.png`, "a sensible shape beats more votes");
    assert.equal(
        pickLogo(
            logos.filter((l) => l.language !== "en"),
            "de",
        ),
        `${LOGOS}/neutral.png`,
    );
    assert.equal(pickLogo([{ path: "/a.svg", language: "en", aspect: 4 }], "en"), null, "SVG only keeps the text title");
    assert.equal(pickLogo([], null), null);

    const fetch = fakeFetch((url) => {
        if (url.pathname === "/3/search/movie") return { body: { results: [{ id: 9 }] } };
        if (url.pathname === "/3/movie/9")
            return {
                body: {
                    id: 9,
                    title: "Paper Boats",
                    images: { logos: [{ file_path: "/logo.png", iso_639_1: "fr", aspect_ratio: 3.2, vote_average: 5.3 }] },
                },
            };
        return undefined;
    });
    const store = new MemoryStore();
    const movie = await new Tmdb(fetch, store, "k3y", () => 1000, "fr-CA").details("movie", "Paper Boats");
    assert.equal(movie?.logo, `${LOGOS}/logo.png`);
    const detailsUrl = new URL(fetch.calls[1].url);
    assert.equal(detailsUrl.searchParams.get("append_to_response"), "credits,videos,images,release_dates");
    assert.equal(detailsUrl.searchParams.get("include_image_language"), "fr,en,null");
    assert.equal(fetch.calls.length, 2, "no extra request for the logo");

    assert.equal(
        pickCertification(
            [
                { country: "DE", rating: "16" },
                { country: "US", rating: "R", type: 3 },
                { country: "CA", rating: "14A" },
            ],
            "CA",
        ),
        "14A",
    );
    assert.equal(pickCertification([{ country: "US", rating: "TV-14" }], "us"), "TV-14");
    assert.equal(pickCertification([], "US"), null);

    // An answer saved before logos shows at once and is asked for again behind it.
    const old = { ...movie, logo: undefined };
    const oldStore = new MemoryStore();
    await oldStore.set("tmdb.movie.paper boats..fr-CA", JSON.stringify({ at: 1000, value: old }));
    const oldFetch = fakeFetch((url) =>
        url.pathname === "/3/search/movie" ? { body: { results: [{ id: 9 }] } } : { body: { id: 9, images: { logos: [] } } },
    );
    const shown = await new Tmdb(oldFetch, oldStore, "k3y", () => 2000, "fr-CA").details("movie", "Paper Boats");
    assert.equal(shown?.title, "Paper Boats");
    assert.equal(shown?.logo, undefined);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(oldFetch.calls.length, 2);
    const refreshed = JSON.parse((await oldStore.get("tmdb.movie.paper boats..fr-CA"))!).value;
    assert.equal(refreshed.logo, null);
});

test("filmography is oldest first, merges parts, leaves talk shows out, and matches playlist names", () => {
    assert.deepEqual(
        orderCredits([
            film(1, "Heat", "1995-12-15"),
            film(2, "Upcoming", null),
            film(3, "Mean Streets", "1973-10-02"),
            film(4, "Casino", "1995-11-22"),
        ]).map((c) => c.title),
        ["Mean Streets", "Casino", "Heat", "Upcoming"],
    );

    const parts = orderCredits([
        {
            tmdbId: 7,
            tv: true,
            title: "The Show",
            date: "2010-01-01",
            character: "Ann",
            poster: "/a.jpg",
            episodes: 10,
            genreIds: [],
        },
        {
            tmdbId: 7,
            tv: true,
            title: "The Show",
            date: "2008-05-01",
            character: "Ann (voice)",
            poster: null,
            episodes: 2,
            genreIds: [],
        },
    ]);
    assert.equal(parts.length, 1);
    assert.equal(parts[0]!.date, "2008-05-01");
    assert.equal(parts[0]!.character, "Ann / Ann (voice)");
    assert.equal(parts[0]!.episodes, 12);
    assert.equal(parts[0]!.poster, "/a.jpg");

    assert.deepEqual(
        orderCredits([
            film(1, "Heat", "1995-12-15"),
            {
                tmdbId: 9,
                tv: true,
                title: "Late Night",
                date: "2014-02-17",
                character: "Self",
                poster: null,
                episodes: 3,
                genreIds: [10767],
            },
            {
                tmdbId: 10,
                tv: true,
                title: "Evening News",
                date: "2001-01-01",
                character: "Self",
                poster: null,
                episodes: 1,
                genreIds: [10763],
            },
        ]).map((c) => c.title),
        ["Heat"],
    );

    const heat = film(1, "Heat", "1995-12-15");
    assert.equal(creditMatches("EN - Heat (1995) 4K", heat), true);
    assert.equal(creditMatches("|EN| Heat", heat), true);
    assert.equal(creditMatches("Heat (2013)", heat), false);
    assert.equal(creditMatches("Heat Wave", heat), false);
    assert.equal(creditMatches("Spider-Man: No Way Home", film(2, "Spider-Man: No Way Home", "2021-12-15")), true);

    const hit = findCreditInPlaylist(heat, [{ name: "EN - Heat (1995) 4K" }, { name: "Casino" }], (x) => x.name);
    assert.equal(hit?.name, "EN - Heat (1995) 4K");
    assert.equal(
        findCreditInPlaylist(heat, [{ name: "Heat Wave" }], (x) => x.name),
        null,
    );
});

test("episode artwork prefers TMDB's still, then the provider's image", () => {
    const list = [
        { season: 1, episode: 1, name: "Pilot", overview: null, still: "https://image.tmdb.org/t/p/w300/a.jpg", runtime: 22 },
        { season: 1, episode: 2, name: null, overview: null, still: null, runtime: null },
    ];
    assert.equal(episodeStill(list, 1), "https://image.tmdb.org/t/p/w300/a.jpg");
    assert.equal(episodeArt(list, 1, "http://provider/e1.jpg"), "https://image.tmdb.org/t/p/w300/a.jpg");
    assert.equal(episodeArt(list, 2, "http://provider/e2.jpg"), "http://provider/e2.jpg");
    assert.equal(episodeArt(list, 2, null), null);
    assert.equal(episodeArt(undefined, 1, "http://provider/e1.jpg"), "http://provider/e1.jpg");
});

test("a person's page is one request, ordered, and cached", async () => {
    const fetch = fakeFetch((url) => {
        if (url.pathname === "/3/person/42")
            return {
                body: {
                    id: 42,
                    name: "Ada Lake",
                    biography: "An actor.",
                    profile_path: "/p.jpg",
                    combined_credits: {
                        cast: [
                            {
                                id: 1,
                                media_type: "movie",
                                title: "Heat",
                                release_date: "1995-12-15",
                                character: "Val",
                                poster_path: "/h.jpg",
                                genre_ids: [],
                            },
                            {
                                id: 2,
                                media_type: "movie",
                                title: "Mean Streets",
                                release_date: "1973-10-02",
                                character: "Johnny",
                                poster_path: null,
                                genre_ids: [],
                            },
                            {
                                id: 9,
                                media_type: "tv",
                                name: "Late Night",
                                first_air_date: "2014-02-17",
                                character: "Self",
                                episode_count: 2,
                                genre_ids: [10767],
                            },
                        ],
                    },
                },
            };
        if (url.pathname === "/3/search/person") return { body: { results: [{ id: 42 }] } };
        return undefined;
    });
    const tmdb = new Tmdb(fetch, new MemoryStore(), "k3y");
    const page = await tmdb.person(42);
    assert.equal(page?.name, "Ada Lake");
    assert.equal(page?.photo, "https://image.tmdb.org/t/p/w185/p.jpg");
    assert.deepEqual(
        page?.credits.map((c) => c.title),
        ["Mean Streets", "Heat"],
    );
    const asked = fetch.calls.length;
    await tmdb.person(42);
    assert.equal(fetch.calls.length, asked);
    assert.equal(await tmdb.searchPerson("Ada Lake"), 42);
});
