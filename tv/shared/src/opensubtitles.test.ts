// OpenSubtitles search and download helpers (docs/decisions/player.md), matching core/OpenSubtitlesTest.kt.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryStore } from "./platform.ts";
import { fakeFetch } from "./test-fetch.ts";
import {
    buildSearch,
    cueAt,
    DEFAULT_LANGUAGE,
    fileName,
    itemOf,
    language,
    OpenSubtitlesClient,
    parseSrt,
    rank,
    searchUrl,
    SubtitleFailed,
    subtitlesFromBackup,
    subtitlePrefsFromBackup,
    trackLanguage,
    userAgent,
    type Result,
} from "./opensubtitles.ts";

test("a film is searched by its clean title and year", () => {
    const search = buildSearch({ name: "EN - Dune (2021) 4K", captionLanguage: "" });
    assert.deepEqual(search, { title: "Dune", year: 2021, tmdbId: null, language: "en" });
    assert.equal(searchUrl(search), "https://api.opensubtitles.com/api/v1/subtitles?languages=en&query=dune&type=movie&year=2021");
});

test("a known TMDB id is used instead of the name", () => {
    const search = buildSearch({ name: "Dune (2021)", tmdbId: 438631, captionLanguage: "fr" });
    assert.equal(searchUrl(search), "https://api.opensubtitles.com/api/v1/subtitles?languages=fr&tmdb_id=438631&type=movie");
});

test("an episode is searched by its show, season and number", () => {
    const search = buildSearch({
        name: "Breaking Bad S02E05",
        showName: "EN - Breaking Bad",
        season: 2,
        episode: 5,
        captionLanguage: "en",
    });
    assert.equal(
        searchUrl(search),
        "https://api.opensubtitles.com/api/v1/subtitles?episode_number=5&languages=en&query=breaking+bad&season_number=2&type=episode",
    );
    assert.equal(
        searchUrl({ ...search, tmdbId: 1396 }),
        "https://api.opensubtitles.com/api/v1/subtitles?episode_number=5&languages=en&parent_tmdb_id=1396&season_number=2&type=episode",
    );
});

test("people beat machines then the most downloaded wins", () => {
    const search = buildSearch({ name: "Dune", captionLanguage: "en" });
    const results: Result[] = [
        {
            fileId: 1,
            release: "machine",
            language: "en",
            downloads: 9_000,
            hearingImpaired: false,
            machine: true,
            season: null,
            episode: null,
        },
        { fileId: 2, release: "few", language: "en", downloads: 10, hearingImpaired: false, machine: false, season: null, episode: null },
        {
            fileId: 3,
            release: "many",
            language: "en",
            downloads: 5_000,
            hearingImpaired: false,
            machine: false,
            season: null,
            episode: null,
        },
        { fileId: 4, release: "hi", language: "en", downloads: 8_000, hearingImpaired: true, machine: false, season: null, episode: null },
        {
            fileId: 3,
            release: "many again",
            language: "en",
            downloads: 5_000,
            hearingImpaired: false,
            machine: false,
            season: null,
            episode: null,
        },
    ];
    assert.deepEqual(
        rank(results, search).map((r) => r.fileId),
        [3, 2, 4, 1],
    );
});

test("other episodes in the answer are left out", () => {
    const search = buildSearch({ name: "Show", showName: "Show", season: 1, episode: 2, captionLanguage: "en" });
    const results: Result[] = [
        { fileId: 1, release: "e1", language: "en", downloads: 100, hearingImpaired: false, machine: false, season: 1, episode: 1 },
        { fileId: 2, release: "e2", language: "en", downloads: 50, hearingImpaired: false, machine: false, season: 1, episode: 2 },
        {
            fileId: 3,
            release: "unknown",
            language: "en",
            downloads: 10,
            hearingImpaired: false,
            machine: false,
            season: null,
            episode: null,
        },
    ];
    assert.deepEqual(
        rank(results, search).map((r) => r.fileId),
        [2, 3],
    );
});

test("languages map to OpenSubtitles codes and kept files are named by item", () => {
    assert.equal(language(""), DEFAULT_LANGUAGE);
    assert.equal(language("pt"), "pt-pt,pt-br");
    assert.equal(language("zh"), "zh-cn,zh-tw");
    assert.equal(trackLanguage("pt-pt,pt-br"), "pt");
    assert.equal(fileName(42, "pt-pt,pt-br"), "42-pt.srt");
    assert.equal(itemOf("42-pt.srt"), "42");
    assert.equal(itemOf("notes.txt"), null);
    assert.equal(userAgent("1.4.0"), "Tuned v1.4.0");
});

test("SRT cues are parsed and picked by time", () => {
    const cues = parseSrt(`1
00:00:01,000 --> 00:00:04,000
Hello <i>there</i>

2
00:00:05,500 --> 00:00:08,000
World
`);
    assert.equal(cues.length, 2);
    assert.equal(cues[0]?.text, "Hello there");
    assert.equal(cueAt(cues, 500), null);
    assert.equal(cueAt(cues, 1500), "Hello there");
    assert.equal(cueAt(cues, 6000), "World");
});

test("the client searches, downloads and keeps the file, and adopts a backup account", async () => {
    const store = new MemoryStore();
    const fetch = fakeFetch((url, init) => {
        if (url.pathname === "/api/v1/subtitles") {
            return {
                body: {
                    data: [
                        {
                            attributes: {
                                language: "en",
                                download_count: 12,
                                hearing_impaired: false,
                                machine_translated: false,
                                ai_translated: false,
                                release: "Dune.2021",
                                files: [{ file_id: 9, file_name: "dune.srt" }],
                            },
                        },
                    ],
                },
            };
        }
        if (url.pathname === "/api/v1/download" && init.method === "POST") {
            return { body: { link: "https://dl.example/file.srt" } };
        }
        if (url.hostname === "dl.example") return { body: "1\n00:00:01,000 --> 00:00:02,000\nHi\n" };
        return undefined;
    });
    const client = new OpenSubtitlesClient({ fetch, store, apiKey: "k", version: "1.0.0" });
    assert.equal(client.available, true);
    const search = buildSearch({ name: "Dune (2021)", captionLanguage: "en" });
    const results = await client.search(search);
    assert.equal(results[0]?.fileId, 9);
    const text = await client.download("m1", results[0]!, search.language);
    assert.match(text, /Hi/);
    assert.equal((await client.saved("m1"))?.text.includes("Hi"), true);

    assert.equal(await client.adopt({ username: "ada", password: "secret" }), true);
    assert.deepEqual(await client.account(), { username: "ada", password: "secret" });
    assert.equal(await client.adopt({ username: "ada", password: "secret" }), false);
});

test("a build without a key fails search as no_key", async () => {
    const client = new OpenSubtitlesClient({
        fetch: fakeFetch(() => undefined),
        store: new MemoryStore(),
        apiKey: "",
        version: "1",
    });
    assert.equal(client.available, false);
    await assert.rejects(
        () => client.search(buildSearch({ name: "Dune", captionLanguage: "en" })),
        (e: unknown) => {
            assert.ok(e instanceof SubtitleFailed);
            assert.equal(e.problem, "no_key");
            return true;
        },
    );
});

test("backup helpers read the OpenSubtitles account and caption prefs", () => {
    const copy = {
        copy: {
            subtitles: { username: "ada", password: "x" },
            settings: { cc_language: { s: "fr" }, auto_subtitles: { b: false }, cc_enabled: { b: true } },
        },
    };
    assert.deepEqual(subtitlesFromBackup(JSON.stringify(copy)), { username: "ada", password: "x" });
    assert.deepEqual(subtitlePrefsFromBackup(JSON.stringify(copy)), {
        captionLanguage: "fr",
        autoSubtitles: false,
        captionsEnabled: true,
    });
    assert.equal(subtitlesFromBackup(null), null);
});
