// Movies/Shows cinema helpers (public/account/channels/catalog.mjs, docs/decisions/web.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    filterTitles,
    fromCatalogCopy,
    groupsOf,
    noCatalogText,
    parseSeriesInfo,
    sortTitles,
    titleMatches,
    xtreamEpisodeUrl,
    xtreamSeriesInfoUrl,
} from "../public/account/channels/catalog.mjs";

const login = { username: "sam", password: "s3cret" };

test("fromCatalogCopy fills movie logins, skips adult, keeps show series and whole ids", () => {
    const big = "-9007199254740993123";
    const copy = {
        v: 1,
        savedAt: 1000,
        movies: [
            ["Dune", "Sci-Fi", "http://l", "http://p/movie/{login}/1.mp4", "US", 0, 10, 2021, 5, 8],
            ["Adult", "X", "", "http://p/movie/{login}/2.mp4", "", 1, 11, 0, 0, 0],
        ],
        shows: [
            ["Lost", "Drama", "http://c", "US", 0, big, 2004, 2, 7.5, 121, "xtream-series:42"],
            ["Hidden", "X", "", "", 1, 99, 0, 0, 0, 0, ""],
        ],
    };
    const got = fromCatalogCopy(copy, login);
    assert.equal(got.movies.length, 1);
    assert.equal(got.movies[0].url, "http://p/movie/sam/s3cret/1.mp4");
    assert.equal(got.movies[0].year, 2021);
    assert.equal(got.shows.length, 1);
    assert.equal(got.shows[0].id, big);
    assert.equal(got.shows[0].series, "xtream-series:42");
    assert.equal(got.shows[0].episodeHint, 121);
    assert.equal(got.savedAt, 1000);
});

test("fromCatalogCopy drops movies that need a login the page doesn't have", () => {
    const copy = {
        v: 1,
        movies: [["Dune", "Sci-Fi", "", "http://p/movie/{login}/1.mp4", "", 0, 1]],
        shows: [["Lost", "Drama", ""]],
    };
    assert.equal(fromCatalogCopy(copy, null).movies.length, 0);
    assert.equal(fromCatalogCopy(copy, null).shows.length, 1);
});

test("titleMatches needs every typed word to start a word in the name", () => {
    assert.equal(titleMatches("", "The Wire"), true);
    assert.equal(titleMatches("wir", "The Wire"), true);
    assert.equal(titleMatches("the wir", "The Wire"), true);
    assert.equal(titleMatches("wirex", "The Wire"), false);
    assert.equal(titleMatches("lost", "The Wire"), false);
});

test("titleMatches finds provider titles with tags, articles, apostrophes and joined words", () => {
    assert.equal(titleMatches("The Santa Clause", "EN - The Santa Clause 1 (1994)"), true);
    assert.equal(titleMatches("The Santa Clause", "Santa Clause"), true);
    assert.equal(titleMatches("Oceans Eleven", "Ocean's Eleven"), true);
    assert.equal(titleMatches("spiderman", "Spider-Man"), true);
    assert.equal(titleMatches("Spider Man", "SpiderMan"), true);
    assert.equal(titleMatches("Law and Order", "Law & Order"), true);
});

test("sortTitles orders az, year, rating and newest with unknowns last", () => {
    const list = [
        { name: "B", year: 2020, rating: 0, added: 1 },
        { name: "A", year: 0, rating: 9, added: 3 },
        { name: "C", year: 2022, rating: 7, added: 2 },
    ];
    assert.deepEqual(
        sortTitles(list, "az").map((t) => t.name),
        ["A", "B", "C"],
    );
    assert.deepEqual(
        sortTitles(list, "year").map((t) => t.name),
        ["C", "B", "A"],
    );
    assert.deepEqual(
        sortTitles(list, "rating").map((t) => t.name),
        ["A", "C", "B"],
    );
    assert.deepEqual(
        sortTitles(list, "newest").map((t) => t.name),
        ["A", "C", "B"],
    );
});

test("filterTitles and groupsOf narrow and count categories", () => {
    const list = [
        { name: "Dune", group: "Sci-Fi", favourite: true },
        { name: "Lost", group: "Drama", favourite: false },
        { name: "Arrival", group: "Sci-Fi", favourite: false },
    ];
    assert.equal(filterTitles(list, { group: "Sci-Fi" }).length, 2);
    assert.equal(filterTitles(list, { query: "lo" }).length, 1);
    assert.equal(filterTitles(list, { favourites: true }).length, 1);
    assert.deepEqual(groupsOf(list), [
        { name: "Sci-Fi", count: 2 },
        { name: "Drama", count: 1 },
    ]);
});

test("noCatalogText names each missing reason", () => {
    assert.match(noCatalogText("none").title, /No movies or shows backed up/);
    assert.match(noCatalogText("empty").why, /no movies or shows/);
    assert.match(noCatalogText("too many").fix, /later/i);
    assert.match(noCatalogText("error").why, /server/);
});

test("xtream series info and episode urls, and parseSeriesInfo seasons", () => {
    assert.equal(
        xtreamSeriesInfoUrl("http://tv.example:8080/", "u", "p", "42"),
        "http://tv.example:8080/player_api.php?username=u&password=p&action=get_series_info&series_id=42",
    );
    assert.equal(xtreamEpisodeUrl("http://tv.example", "u", "p", "301", "mkv"), "http://tv.example/series/u/p/301.mkv");
    const seasons = parseSeriesInfo(
        {
            episodes: {
                1: [{ id: "301", title: "The Target", season: 1, episode_num: 1, container_extension: "mp4" }],
                2: [{ id: "302", season: 2, episode_num: 1, container_extension: "mkv" }],
            },
        },
        (id, ext) => xtreamEpisodeUrl("http://tv.example", "u", "p", id, ext),
    );
    assert.equal(seasons.length, 2);
    assert.equal(seasons[0].episodes[0].url, "http://tv.example/series/u/p/301.mp4");
    assert.equal(seasons[1].episodes[0].title, "Episode 1");
    assert.equal(seasons[1].episodes[0].url, "http://tv.example/series/u/p/302.mkv");
    const specials = parseSeriesInfo(
        {
            episodes: {
                0: [{ id: "1", title: "Special", episode_num: 1 }],
                2: [{ id: "2", title: "Third", episode_num: "3.0" }],
            },
        },
        (id, ext) => xtreamEpisodeUrl("http://tv.example", "u", "p", id, ext),
    );
    assert.deepEqual(
        specials.map((s) => [s.season, s.episodes[0].number]),
        [
            [0, 1],
            [2, 3],
        ],
    );
});
