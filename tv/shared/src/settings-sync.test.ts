import assert from "node:assert/strict";
import { test } from "node:test";
import {
    DEFAULT_TV_SETTINGS,
    encodeTvSettings,
    joinTvSettings,
    mergeSettingsIntoCopy,
    refreshRequestedAt,
    tvSettingsFromBackup,
} from "./settings-sync.ts";

test("reads TV settings from Android's wire form", () => {
    assert.deepEqual(
        tvSettingsFromBackup({
            hide_247: { b: true },
            movie_sort: { s: "RATING" },
            show_sort: { s: "TITLE" },
            live_grid: { b: true },
            channel_numbers: { b: false },
            tune_timeout_ms: { i: 12_000 },
            pinned_groups: { s: "g:0:UK Sports\ng:1:Action" },
            hidden_groups: { set: ["g:0:Adult", "g:2:24/7"] },
            theme: { s: "DARK" },
        }),
        {
            hide247: true,
            sortMovies: "rating",
            sortShows: "title",
            liveGrid: true,
            channelNumbers: false,
            tuneWaitS: 12,
            pinnedGroups: "g:0:UK Sports\ng:1:Action",
            hiddenGroups: ["g:0:Adult", "g:2:24/7"],
        },
    );
});

test("ignores missing and unreadable keys so the device's own stay", () => {
    assert.deepEqual(tvSettingsFromBackup({ movie_sort: { s: "NOPE" }, hide_247: { s: "x" } }), {});
    assert.deepEqual(tvSettingsFromBackup(null), {});
});

test("encodes TV settings back with stable Android key names", () => {
    assert.deepEqual(
        encodeTvSettings({
            ...DEFAULT_TV_SETTINGS,
            hide247: true,
            sortMovies: "year",
            tuneWaitS: 5,
            pinnedGroups: "g:0:News",
            hiddenGroups: ["g:0:XXX"],
        }),
        {
            hide_247: { b: true },
            movie_sort: { s: "YEAR" },
            show_sort: { s: "PROVIDER" },
            live_grid: { b: false },
            channel_numbers: { b: true },
            tune_timeout_ms: { i: 5000 },
            pinned_groups: { s: "g:0:News" },
            hidden_groups: { set: ["g:0:XXX"] },
        },
    );
});

test("joining keeps keys changed during a sync run", () => {
    const local = { ...DEFAULT_TV_SETTINGS, sortMovies: "title" as const, hide247: false };
    const fromBackup = { sortMovies: "rating" as const, hide247: true, liveGrid: true };
    assert.deepEqual(joinTvSettings(local, fromBackup, new Set(["movie_sort"])), {
        ...DEFAULT_TV_SETTINGS,
        sortMovies: "title",
        hide247: true,
        liveGrid: true,
    });
});

test("merging into a copy keeps phone-only settings", () => {
    const merged = mergeSettingsIntoCopy({ theme: { s: "DARK" }, hide_247: { b: false } }, { ...DEFAULT_TV_SETTINGS, hide247: true });
    assert.equal((merged.theme as { s: string }).s, "DARK");
    assert.equal((merged.hide_247 as { b: boolean }).b, true);
});

test("refresh_requested_at is read for Refresh on my devices", () => {
    assert.equal(refreshRequestedAt({ refresh_requested_at: { l: 1_700_000_000_000 } }), 1_700_000_000_000);
    assert.equal(refreshRequestedAt({}), 0);
});
