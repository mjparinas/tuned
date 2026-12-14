import assert from "node:assert/strict";
import test from "node:test";
import { AppLogger, scrubLog } from "./log.ts";
import { BadPlaylistFile, readPlaylistFile, removePlaylistFile, storePlaylistFile } from "./file-playlist.ts";
import { MemoryStore } from "./platform.ts";

test("scrubLog strips Xtream paths, userinfo, secret params, Bearer tokens and known secrets", () => {
    assert.equal(scrubLog("http://tv.example.com/live/alice/s3cr3t/1234.ts"), "http://tv.example.com/live/•••/•••/1234.ts");
    assert.equal(scrubLog("http://alice:s3cr3t@tv.example.com/playlist.m3u"), "http://•••@tv.example.com/playlist.m3u");
    assert.equal(
        scrubLog("https://tv.example.com/get.php?username=alice&password=p@ss&token=tok123&mac=00:1A:79:11:22:33"),
        "https://tv.example.com/get.php?username=•••&password=•••&token=•••&mac=•••",
    );
    assert.equal(scrubLog("Authorization: Bearer abc.def_123"), "Authorization: Bearer •••");
    assert.equal(scrubLog("failed for mySecretPass", ["mySecretPass"]), "failed for •••");
});

test("AppLogger keeps a bounded ring buffer and scrubs registered secrets", () => {
    const seen: string[] = [];
    const logger = new AppLogger({
        maxLines: 3,
        formatLine: (level, tag, scrubbed) => `${level} ${tag}: ${scrubbed}`,
        onLine: (_level, line) => seen.push(line),
    });
    logger.addSecret("p@ss word");
    logger.info("Auth", "login p@ss word and p%40ss%20word");
    logger.warn("Net", "retry", new Error("boom"));
    logger.error("Net", "down");
    logger.info("Net", "recovered");
    assert.equal(logger.lines().length, 3);
    assert.equal(seen[0], "I Auth: login ••• and •••");
    assert.match(logger.lines()[0]!, /W Net: retry: Error: boom/);
    logger.clearSecrets();
    assert.equal(logger.scrub("p@ss word"), "p@ss word");
});

test("file-playlist store validates, stores, reads and removes local M3U copies", async () => {
    const store = new MemoryStore();
    await assert.rejects(() => storePlaylistFile(store, "not a playlist"), BadPlaylistFile);
    const id = await storePlaylistFile(store, "#EXTM3U\n#EXTINF:-1,News\nhttp://example.com/1.ts");
    assert.ok(id.length > 0);
    const saved = await readPlaylistFile(store, id);
    assert.match(saved, /#EXTM3U/);
    await removePlaylistFile(store, id);
    await assert.rejects(() => readPlaylistFile(store, id), /missing/);
});
