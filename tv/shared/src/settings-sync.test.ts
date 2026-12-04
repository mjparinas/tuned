import assert from "node:assert/strict";
import { test } from "node:test";
import {
    DEFAULT_TV_SETTINGS,
    DEVICE_ONLY_SETTING_KEYS,
    encodeTvSettings,
    joinTvSettings,
    mergeSettingsIntoCopy,
    refreshRequestedAt,
    TV_SETTING_KEYS,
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
            hidden_regions: { set: ["FR", "none"] },
            seen_regions: { set: ["FR", "US", "none"] },
            start_on_last_channel: { b: true },
            auto_reconnect: { b: false },
            backup_copies: { b: false },
            auto_play_next: { b: false },
            skip_intro_ms: { l: 0 },
            auto_subtitles: { b: false },
            accent: { s: "TEAL" },
            pure_black: { b: true },
            guide_offset_minutes: { i: 60 },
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
            hiddenRegions: ["FR", "none"],
            startOnLastChannel: true,
            autoReconnect: false,
            backupCopies: false,
            autoPlayNext: false,
            skipIntroMs: 0,
            autoSubtitles: false,
            accent: "TEAL",
            pureBlack: true,
            guideOffsetMinutes: 60,
        },
    );
});

test("ignores missing and unreadable keys so the device's own stay", () => {
    assert.deepEqual(tvSettingsFromBackup({ movie_sort: { s: "NOPE" }, hide_247: { s: "x" }, accent: { s: "NOPE" } }), {});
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
            hiddenRegions: ["UK"],
            accent: "BLUE",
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
            hidden_regions: { set: ["UK"] },
            start_on_last_channel: { b: false },
            auto_reconnect: { b: true },
            backup_copies: { b: true },
            auto_play_next: { b: true },
            skip_intro_ms: { l: DEFAULT_TV_SETTINGS.skipIntroMs },
            auto_subtitles: { b: true },
            accent: { s: "BLUE" },
            pure_black: { b: false },
            guide_offset_minutes: { i: 0 },
            seek_back_ms: { l: 10_000 },
            seek_forward_ms: { l: 30_000 },
            controls_timeout_ms: { i: 3_000 },
            video_fit: { s: "FIT" },
            resume_playback: { b: true },
            record_padding_minutes: { i: 2 },
            reminder_lead_minutes: { i: 5 },
            guide_days: { i: 3 },
            playlist_refresh_hours: { i: 12 },
        },
    );
    for (const key of TV_SETTING_KEYS) assert.ok(key in encodeTvSettings(DEFAULT_TV_SETTINGS));
});

test("joining keeps keys changed during a sync run", () => {
    const local = { ...DEFAULT_TV_SETTINGS, sortMovies: "title" as const, hide247: false, startOnLastChannel: true };
    const fromBackup = { sortMovies: "rating" as const, hide247: true, liveGrid: true, startOnLastChannel: false };
    assert.deepEqual(joinTvSettings(local, fromBackup, new Set(["movie_sort"])), {
        ...DEFAULT_TV_SETTINGS,
        sortMovies: "title",
        hide247: true,
        liveGrid: true,
        startOnLastChannel: false,
    });
});

test("merging into a copy keeps phone-only settings", () => {
    const merged = mergeSettingsIntoCopy({ theme: { s: "DARK" }, hide_247: { b: false } }, { ...DEFAULT_TV_SETTINGS, hide247: true });
    assert.equal((merged.theme as { s: string }).s, "DARK");
    assert.equal((merged.hide_247 as { b: boolean }).b, true);
    assert.ok(DEVICE_ONLY_SETTING_KEYS.includes("theme"));
    assert.ok(DEVICE_ONLY_SETTING_KEYS.includes("picture_in_picture"));
});

test("refresh_requested_at is read for Refresh on my devices", () => {
    assert.equal(refreshRequestedAt({ refresh_requested_at: { l: 1_700_000_000_000 } }), 1_700_000_000_000);
    assert.equal(refreshRequestedAt({}), 0);
});

test("countries hidden on the phone reach the TV; seen_regions stays on each device", () => {
    assert.ok((TV_SETTING_KEYS as readonly string[]).includes("hidden_regions"));
    assert.ok((DEVICE_ONLY_SETTING_KEYS as readonly string[]).includes("seen_regions"));
    const joined = joinTvSettings(DEFAULT_TV_SETTINGS, tvSettingsFromBackup({ hidden_regions: { set: ["IN", "none"] } }));
    assert.deepEqual(joined.hiddenRegions, ["IN", "none"]);
    const kept = joinTvSettings({ ...DEFAULT_TV_SETTINGS, hiddenRegions: ["FR"] }, { hiddenRegions: [] }, new Set(["hidden_regions"]));
    assert.deepEqual(kept.hiddenRegions, ["FR"]);
});

test("the smaller settings sync under Android's keys, and only a choice the TVs offer is taken", () => {
    for (const key of ["record_padding_minutes", "reminder_lead_minutes", "guide_days", "playlist_refresh_hours"]) {
        assert.ok((TV_SETTING_KEYS as readonly string[]).includes(key), key);
    }
    const phone = {
        record_padding_minutes: { i: 5 },
        reminder_lead_minutes: { i: 10 },
        guide_days: { i: 7 },
        playlist_refresh_hours: { i: 0 },
    };
    assert.deepEqual(tvSettingsFromBackup(phone), { recordPaddingMin: 5, reminderLeadMin: 10, guideDays: 7, playlistRefreshHours: 0 });
    assert.deepEqual(tvSettingsFromBackup({ reminder_lead_minutes: { i: 7 }, guide_days: { s: "3" } }), {});
    const joined = joinTvSettings(DEFAULT_TV_SETTINGS, tvSettingsFromBackup(phone), new Set(["guide_days"]));
    assert.equal(joined.recordPaddingMin, 5);
    assert.equal(joined.reminderLeadMin, 10);
    assert.equal(joined.guideDays, 3);
    assert.equal(joined.playlistRefreshHours, 0);
    const wire = encodeTvSettings({ ...DEFAULT_TV_SETTINGS, recordPaddingMin: 10, guideDays: 1 });
    assert.deepEqual(wire.record_padding_minutes, { i: 10 });
    assert.deepEqual(wire.reminder_lead_minutes, { i: 5 });
    assert.deepEqual(wire.guide_days, { i: 1 });
    assert.deepEqual(wire.playlist_refresh_hours, { i: 12 });
});
