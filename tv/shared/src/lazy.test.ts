import assert from "node:assert/strict";
import { test } from "node:test";
import { hiddenAtImport, isM3uEpisodeUrl, materializeShow, m3uShowKey, m3uShowUrl } from "./lazy.ts";

test("an M3U import skips adult categories and, when asked, 24/7", () => {
    const adult = { hideAdult: true, hide247: false };
    assert.equal(hiddenAtImport("XXX | Adults", "Late", adult), true);
    assert.equal(hiddenAtImport("Kids", "Adult Swim", adult), false);
    assert.equal(hiddenAtImport("News", "Late", adult, true), true);
    assert.equal(hiddenAtImport("Comedy", "24/7 Friends", adult), false);
    assert.equal(hiddenAtImport("Comedy", "24/7 Friends", { hideAdult: true, hide247: true }), true);
    assert.equal(hiddenAtImport("24/7 Shows", "Seinfeld", { hideAdult: false, hide247: true }), true);
    assert.equal(hiddenAtImport("XXX", "Late", { hideAdult: false, hide247: false }), false);
});

test("episodes stay deferred until a show stand-in is opened", () => {
    const url = m3uShowUrl("harbour street");
    assert.equal(m3uShowKey(url), "harbour street");
    assert.equal(m3uShowKey("http://tv.example/series/1.mp4"), null);
    assert.equal(isM3uEpisodeUrl("http://tv.example/series/1.mp4"), true);
    assert.equal(isM3uEpisodeUrl(url), false);
    assert.equal(isM3uEpisodeUrl("xtream-series:30"), false);
    const episodes = [
        { season: 1, episode: 2, name: "The Night Shift" },
        { season: 1, episode: 1, name: "A Ship Comes In" },
        { season: 2, episode: 1, name: "Later" },
    ];
    assert.deepEqual(
        materializeShow(url, episodes)?.map((e) => e.name),
        ["A Ship Comes In", "The Night Shift", "Later"],
    );
    assert.equal(materializeShow("http://tv.example/series/1.mp4", episodes), null);
});
