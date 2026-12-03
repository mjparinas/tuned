import assert from "node:assert/strict";
import { test } from "node:test";
import { watchUrl, youtubeId, youtubePayload, YOUTUBE_APP_IDS } from "./trailer.ts";

test("only accepts an 11-character YouTube id", () => {
    assert.equal(youtubeId("dQw4w9WgXcQ"), "dQw4w9WgXcQ");
    assert.equal(youtubeId("  dQw4w9WgXcQ  "), "dQw4w9WgXcQ");
    assert.equal(youtubeId("short"), null);
    assert.equal(youtubeId("https://youtu.be/dQw4w9WgXcQ"), null);
    assert.equal(youtubeId(""), null);
});

test("builds the watch URL and Cobalt payload Android/Samsung expect", () => {
    assert.equal(watchUrl("dQw4w9WgXcQ"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    assert.equal(youtubePayload("dQw4w9WgXcQ"), "#watch?v=dQw4w9WgXcQ&launch=launcher");
    assert.deepEqual(YOUTUBE_APP_IDS, ["com.samsung.tv.cobalt-yt", "9Ur5IzDKqV.TizenYouTube"]);
});
