// Title cleaning for the shared TMDB cache (lib/tmdb-query.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isToken, mdblistUrl, parseKey, query, searchUrl } from "./tmdb-query.mjs";

test("query strips provider tags and keeps the year", () => {
    assert.deepEqual(query("EN - Dune (2021) 4K"), { title: "Dune", year: 2021 });
    assert.deepEqual(query("[US] The Office"), { title: "The Office", year: null });
    assert.deepEqual(query("Severance - 2022"), { title: "Severance", year: 2022 });
});

test("parseKey reads movie and tv cache keys", () => {
    assert.deepEqual(parseKey("movie|Dune (2021)"), { kind: "movie", name: "Dune (2021)", tv: false });
    assert.deepEqual(parseKey("tv|Lost"), { kind: "tv", name: "Lost", tv: true });
    assert.equal(parseKey("film|X"), null);
});

test("search and mdblist URLs carry the key", () => {
    const url = searchUrl({ title: "Dune", year: 2021 }, false, "abc");
    assert.match(url, /query=Dune/);
    assert.match(url, /primary_release_year=2021/);
    assert.match(url, /api_key=abc/);
    assert.equal(isToken("eyJhbGciOi"), true);
    assert.match(mdblistUrl(550, false, "k"), /\/tmdb\/movie\/550\?apikey=k/);
    assert.match(mdblistUrl(1396, true, "x+y"), /\/tmdb\/show\/1396\?apikey=x%2By/);
});
