import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { test } from "node:test";
import {
    buildLocalCopy,
    compatiblePlaylists,
    forgetBackupSync,
    keepMixedPlaylists,
    restoreFromBackup,
    runBackupSync,
} from "./backup-sync.ts";
import type { BackupAccess } from "./lists.ts";
import { MemoryStore, type CryptoLike } from "./platform.ts";
import { DEFAULT_TV_SETTINGS } from "./settings-sync.ts";

const crypto = webcrypto as unknown as CryptoLike;

const xtream = {
    server: "http://a.example",
    username: "me",
    password: "one",
    playlistUrl: "",
    guideUrl: "",
    name: "A",
};
const portal = {
    server: "http://c.example",
    username: "00:1A:79:00:00:01",
    password: "",
    playlistUrl: "stalker:",
    guideUrl: "",
    name: "Portal",
};

test("compatible playlists keep Xtream, M3U and MAC portals", () => {
    const list = compatiblePlaylists({ playlists: [xtream, portal, { playlistUrl: "http://b.example/list.m3u", name: "B" }] });
    assert.equal(list.length, 3);
    assert.equal(list[0].kind, "xtream");
    assert.equal(list[1].kind, "stalker");
    assert.equal(list[2].kind, "m3u");
});

test("a mixed backup keeps remote-only playlists when the TV pushes", () => {
    const local = [{ server: "http://a.example", username: "me", password: "two", playlistUrl: "" }];
    const merged = keepMixedPlaylists(local, [xtream, portal]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].password, "two");
    assert.equal(merged[1].playlistUrl, "stalker:");
});

test("buildLocalCopy joins TV settings without dropping phone-only keys", () => {
    const copy = buildLocalCopy({
        settings: { ...DEFAULT_TV_SETTINGS, hide247: true, sortMovies: "rating" },
        playlists: [xtream],
        remoteCopy: { settings: { theme: { s: "DARK" }, hide_247: { b: false } }, playlists: [xtream, portal], profiles: [{ id: 1 }] },
    });
    assert.equal((copy.settings as { hide_247: { b: boolean } }).hide_247.b, true);
    assert.equal((copy.settings as { theme: { s: string } }).theme.s, "DARK");
    assert.equal((copy.playlists as unknown[]).length, 2);
    assert.ok(Array.isArray(copy.profiles));
});

test("buildLocalCopy prefers local learned intros and keeps the remote map when local is empty", () => {
    const withLocal = buildLocalCopy({
        settings: DEFAULT_TV_SETTINGS,
        playlists: [xtream],
        remoteCopy: { intros: { phone: "0:85000" }, playlists: [xtream] },
        intros: { tv: "10000:70000" },
    });
    assert.deepEqual(withLocal.intros, { tv: "10000:70000" });

    const fromRemote = buildLocalCopy({
        settings: DEFAULT_TV_SETTINGS,
        playlists: [xtream],
        remoteCopy: { intros: { phone: "0:85000" }, playlists: [xtream] },
        intros: {},
    });
    assert.deepEqual(fromRemote.intros, { phone: "0:85000" });
});

test("restore takes openable playlists and TV settings from the backup", async () => {
    const backup = JSON.stringify({
        fingerprint: "f",
        changedAt: 1,
        copy: {
            playlists: [xtream, portal],
            settings: { hide_247: { b: true }, movie_sort: { s: "YEAR" }, live_grid: { b: true } },
        },
    });
    const account: BackupAccess = {
        backupToChange: async () => ({ text: backup, version: 3 }),
        saveBackup: async () => "ok",
    };
    const store = new MemoryStore();
    const result = await restoreFromBackup({ account, store, crypto });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.playlists.length, 2);
    assert.equal(result.playlists[0].kind, "xtream");
    assert.equal(result.playlists[1].kind, "stalker");
    assert.equal(result.settings.hide247, true);
    assert.equal(result.settings.sortMovies, "year");
    assert.equal(result.settings.liveGrid, true);
});

test("a backup run pulls remote settings onto a fresh TV and keeps a portal in the push", async () => {
    let stored = JSON.stringify({
        fingerprint: "phone",
        changedAt: 50,
        copy: {
            version: 2,
            playlists: [xtream, portal],
            settings: { hide_247: { b: true }, theme: { s: "DARK" }, movie_sort: { s: "RATING" } },
            profiles: [{ id: 1, name: "Me", favourites: [] }],
        },
    });
    let version = 4;
    const account: BackupAccess = {
        backupToChange: async () => ({ text: stored, version }),
        saveBackup: async (text, v) => {
            if (v !== version) return "conflict";
            stored = text;
            version += 1;
            return "ok";
        },
    };
    const store = new MemoryStore();
    const result = await runBackupSync({
        account,
        store,
        crypto,
        settings: () => ({ ...DEFAULT_TV_SETTINGS, hide247: false }),
        playlists: () => [xtream],
        now: () => 100,
        random: (b) => {
            b.fill(7);
            return b;
        },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.settings.hide247, true);
    assert.equal(result.settings.sortMovies, "rating");
    // Fresh device pulls; a later local change would push with the portal still present.
    await forgetBackupSync(store);
    // Seed as if we had synced the pulled copy, then change a setting so the next run pushes.
    const pulled = await runBackupSync({
        account,
        store,
        crypto,
        settings: () => result.settings,
        playlists: () => [xtream],
        now: () => 100,
    });
    assert.equal(pulled.ok, true);

    const pushed = await runBackupSync({
        account,
        store,
        crypto,
        settings: () => ({ ...result.settings, liveGrid: true }),
        playlists: () => [xtream],
        now: () => 200,
        random: (b) => {
            b.fill(3);
            return b;
        },
    });
    assert.equal(pushed.ok, true);
    if (!pushed.ok) return;
    const body = JSON.parse(stored) as {
        copy: { playlists: { playlistUrl?: string }[]; settings: { live_grid: { b: boolean }; theme: { s: string } } };
    };
    assert.equal(body.copy.settings.live_grid.b, true);
    assert.equal(body.copy.settings.theme.s, "DARK");
    assert.ok(body.copy.playlists.some((p) => p.playlistUrl === "stalker:"));
});

test("buildLocalCopy carries through guideFixes, subtitles and 64-bit ids untouched", () => {
    const copy = buildLocalCopy({
        settings: DEFAULT_TV_SETTINGS,
        playlists: [xtream],
        remoteCopy: {
            playlists: [xtream],
            settings: {
                theme: { s: "LIGHT" },
                tv_offset_x: { i: 6 },
                guide_offset_minutes: { i: 60 },
                refresh_requested_at: { l: 1_700_000_000_000 },
            },
            guideFixes: [{ itemId: "\u00019007199254740993", offsetMinutes: 60 }],
            subtitles: { username: "u", password: "p" },
            favourites: [{ itemId: "\u00019007199254740995", addedAt: 1, position: 0 }],
        },
    });
    assert.deepEqual(copy.guideFixes, [{ itemId: "\u00019007199254740993", offsetMinutes: 60 }]);
    assert.deepEqual(copy.subtitles, { username: "u", password: "p" });
    assert.deepEqual(copy.favourites, [{ itemId: "\u00019007199254740995", addedAt: 1, position: 0 }]);
    assert.equal((copy.settings as { theme: { s: string } }).theme.s, "LIGHT");
    assert.equal((copy.settings as { tv_offset_x: { i: number } }).tv_offset_x.i, 6);
    assert.equal((copy.settings as { guide_offset_minutes: { i: number } }).guide_offset_minutes.i, 60);
});
