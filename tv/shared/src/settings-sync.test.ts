import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { DEFAULT_CAPTIONS } from "./captions.ts";
import { nextStartTab } from "./for-you.ts";
import {
    applyTvCaptions,
    applyTvSettingsTo,
    captionPrefsFromTv,
    changedCaptionKeys,
    changedSettingKeys,
    DEFAULT_TV_SETTINGS,
    DEVICE_ONLY_SETTING_KEYS,
    encodeTvSettings,
    joinTvSettings,
    mergeSettingsIntoCopy,
    NOT_APPLICABLE_SETTING_KEYS,
    PASSTHROUGH_SETTING_KEYS,
    pickTvSettings,
    READ_ONLY_BACKUP_SETTING_KEYS,
    refreshRequestedAt,
    startTabFromBackup,
    TV_SETTING_KEYS,
    tvSettingsFromBackup,
    type TvSettings,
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
            ordered_groups: { s: "g:0:News\ng:0:Sports" },
            hidden_groups: { set: ["g:0:Adult", "g:2:24/7"] },
            hidden_regions: { set: ["FR", "none"] },
            seen_regions: { set: ["FR", "US", "none"] },
            hide_dead_channels: { b: false },
            hide_failed_on_play: { b: false },
            hide_placeholders: { b: false },
            start_on_last_channel: { b: true },
            auto_reconnect: { b: false },
            backup_copies: { b: false },
            auto_play_next: { b: false },
            skip_intro_ms: { l: 0 },
            skip_recap_ms: { l: 90000 },
            skip_credits_ms: { l: 60000 },
            auto_subtitles: { b: false },
            accent: { s: "TEAL" },
            pure_black: { b: true },
            guide_offset_minutes: { i: 60 },
            theme: { s: "DARK" },
            tv_offset_x: { i: 10 },
        }),
        {
            hide247: true,
            sortMovies: "rating",
            sortShows: "title",
            liveGrid: true,
            channelNumbers: false,
            tuneWaitS: 12,
            pinnedGroups: "g:0:UK Sports\ng:1:Action",
            orderedGroups: "g:0:News\ng:0:Sports",
            hiddenGroups: ["g:0:Adult", "g:2:24/7"],
            hiddenRegions: ["FR", "none"],
            hideDeadChannels: false,
            hideFailedOnPlay: false,
            hidePlaceholders: false,
            startOnLastChannel: true,
            autoReconnect: false,
            backupCopies: false,
            autoPlayNext: false,
            skipIntroMs: 0,
            skipRecapMs: 90_000,
            skipCreditsMs: 60_000,
            autoSubtitles: false,
            accent: "TEAL",
            pureBlack: true,
            guideOffsetMinutes: 60,
        },
    );
});

test("ignores missing and unreadable keys so the device's own stay", () => {
    assert.deepEqual(
        tvSettingsFromBackup({
            movie_sort: { s: "NOPE" },
            hide_247: { s: "x" },
            accent: { s: "NOPE" },
            video_fit: { s: "BOGUS" },
            playlist_refresh_hours: { i: 7 },
            guide_days: { i: 0 },
        }),
        {},
    );
    assert.deepEqual(tvSettingsFromBackup(null), {});
});

test("encodes TV settings back with stable Android key names and sorted sets", () => {
    const encoded = encodeTvSettings({
        ...DEFAULT_TV_SETTINGS,
        hide247: true,
        sortMovies: "year",
        tuneWaitS: 5,
        pinnedGroups: "g:0:News",
        orderedGroups: "g:0:Sports\ng:0:News",
        hiddenGroups: ["g:2:24/7", "g:0:XXX"],
        hiddenRegions: ["US", "UK"],
        accent: "BLUE",
    });
    assert.deepEqual(encoded, {
        accent: { s: "BLUE" },
        auto_play_next: { b: true },
        auto_reconnect: { b: true },
        auto_subtitles: { b: true },
        backup_copies: { b: true },
        channel_numbers: { b: true },
        controls_timeout_ms: { i: 3000 },
        guide_days: { i: 3 },
        guide_offset_minutes: { i: 0 },
        playlist_refresh_hours: { i: 12 },
        record_padding_minutes: { i: 2 },
        reminder_lead_minutes: { i: 5 },
        resume_playback: { b: true },
        seek_back_ms: { l: 10000 },
        seek_forward_ms: { l: 30000 },
        video_fit: { s: "FIT" },
        hidden_groups: { set: ["g:0:XXX", "g:2:24/7"] },
        hidden_regions: { set: ["UK", "US"] },
        hide_247: { b: true },
        hide_dead_channels: { b: true },
        hide_failed_on_play: { b: true },
        hide_placeholders: { b: true },
        live_grid: { b: false },
        movie_sort: { s: "YEAR" },
        ordered_groups: { s: "g:0:Sports\ng:0:News" },
        pinned_groups: { s: "g:0:News" },
        pure_black: { b: false },
        show_sort: { s: "PROVIDER" },
        skip_credits_ms: { l: DEFAULT_TV_SETTINGS.skipCreditsMs },
        channel_zap_delay_ms: { i: DEFAULT_TV_SETTINGS.channelZapDelayMs },
        skip_intro_ms: { l: DEFAULT_TV_SETTINGS.skipIntroMs },
        skip_recap_ms: { l: DEFAULT_TV_SETTINGS.skipRecapMs },
        start_on_last_channel: { b: false },
        tune_timeout_ms: { i: 5000 },
    });
    // Open on is device-local; encode must not push start_tab back into the backup.
    assert.equal("start_tab" in encoded, false);
    // Optional keys not present on the TV are omitted rather than overwriting the backup.
    assert.equal("cc_language" in encoded, false);
});

test("captions and audio_language round-trip with signed 32-bit Android ARGB ints", () => {
    const wire = {
        audio_language: { s: "fr" },
        cc_enabled: { b: true },
        cc_language: { s: "en" },
        cc_replay: { b: true },
        cc_scale: { f: 1.5 },
        cc_text: { i: -256 }, // 0xffffff00 yellow as signed 32-bit Int
        cc_background: { i: -16777216 }, // 0xff000000 black as signed 32-bit Int
        cc_background_opacity: { f: 0.75 },
        cc_window: { i: 0 },
        cc_edge: { s: "DROP_SHADOW" },
        cc_edge_color: { i: -1 }, // 0xffffffff white as signed 32-bit Int
        cc_font: { s: "SANS" },
        cc_bold: { b: true },
        cc_override: { b: false },
        cc_bottom: { f: 0.12 },
    };
    const parsed = tvSettingsFromBackup(wire);
    assert.equal(parsed.audioLanguage, "fr");
    assert.equal(parsed.ccEnabled, true);
    assert.equal(parsed.ccText, 0xffffff00);
    assert.equal(parsed.ccBackground, 0xff000000);
    assert.equal(parsed.ccEdgeColor, 0xffffffff);
    assert.equal(parsed.ccEdge, "DROP_SHADOW");
    assert.equal(parsed.ccFont, "SANS");

    const reEncoded = encodeTvSettings(parsed);
    assert.deepEqual(reEncoded, wire);

    const prefs = captionPrefsFromTv(parsed);
    assert.ok(prefs);
    assert.equal(prefs.audioLanguage, "fr");
    assert.equal(prefs.captions.textColor, 0xffffff00);
    assert.equal(prefs.captions.font, "SANS");
});

test("player, guide, refresh and recording keys flow through without extra plumbing", () => {
    const wire = {
        playlist_refresh_hours: { i: 24 },
        reminder_lead_minutes: { i: 10 },
        record_padding_minutes: { i: 5 },
        guide_days: { i: 7 },
        guide_offset_minutes: { i: -60 },
        resume_playback: { b: false },
        video_fit: { s: "ZOOM" },
        controls_timeout_ms: { i: 5000 },
        seek_back_ms: { l: 15_000 },
        seek_forward_ms: { l: 60_000 },
    };
    const parsed = tvSettingsFromBackup(wire);
    assert.deepEqual(parsed, {
        playlistRefreshHours: 24,
        reminderLeadMin: 10,
        recordPaddingMin: 5,
        guideDays: 7,
        guideOffsetMinutes: -60,
        resumePlayback: false,
        videoFit: "ZOOM",
        controlsTimeoutMs: 5000,
        seekBackMs: 15_000,
        seekForwardMs: 60_000,
    });
    assert.deepEqual(encodeTvSettings(parsed), wire);

    // Local aliases (guideGrid, reminderLeadMinutes, recordPaddingMinutes) work with canonical fields.
    const local = {
        guideGrid: false,
        reminderLeadMinutes: 5,
        recordPaddingMinutes: 2,
        guideOffsetMinutes: 0,
        videoFit: "FIT" as const,
        seekBackMs: 10_000,
    };
    const picked = pickTvSettings(local);
    assert.equal(picked.reminderLeadMin, 5);
    assert.equal(picked.recordPaddingMin, 2);
    assert.equal(picked.guideOffsetMinutes, 0);
    assert.equal(picked.videoFit, "FIT");

    const applied = applyTvSettingsTo(local, parsed, new Set(["video_fit"]));
    assert.equal(applied.videoFit, "FIT"); // protected by changedSince
    assert.equal(applied.seekBackMs, 15_000);
    assert.equal(applied.reminderLeadMinutes, 10);
    assert.equal(applied.recordPaddingMinutes, 5);
    assert.equal(applied.guideOffsetMinutes, -60);

    assert.deepEqual(changedSettingKeys({ guideGrid: true, videoFit: "STRETCH", tvOffsetX: 4, tvZoom: 1.02 }).sort(), [
        "live_grid",
        "video_fit",
    ]);
});

test("joining keeps keys changed during a sync run and never invents absent optional keys", () => {
    const local = { ...DEFAULT_TV_SETTINGS, sortMovies: "title" as const, hide247: false, startOnLastChannel: true };
    const fromBackup: Partial<TvSettings> = {
        sortMovies: "rating",
        hide247: true,
        liveGrid: true,
        startOnLastChannel: false,
        ccBold: true,
    };
    const joined = joinTvSettings(local, fromBackup, new Set(["movie_sort"]));
    assert.deepEqual(joined, {
        ...DEFAULT_TV_SETTINGS,
        sortMovies: "title",
        hide247: true,
        liveGrid: true,
        startOnLastChannel: false,
    });
    assert.equal("ccBold" in joined, false);
});

test("applyTvCaptions and changedCaptionKeys track individual caption edits", () => {
    const before = { captions: DEFAULT_CAPTIONS, audioLanguage: "" };
    const after = { captions: { ...DEFAULT_CAPTIONS, enabled: true, bold: true }, audioLanguage: "es" };
    assert.deepEqual(changedCaptionKeys(after, before).sort(), ["audio_language", "cc_bold", "cc_enabled"]);
    const applied = applyTvCaptions(after, { audioLanguage: "fr", ccEnabled: false, ccBold: false, ccFont: "MONO" }, new Set(["cc_bold"]));
    assert.equal(applied.audioLanguage, "fr");
    assert.equal(applied.captions.enabled, false);
    assert.equal(applied.captions.bold, true); // kept because in changedSince
    assert.equal(applied.captions.font, "MONO");
});

test("merging into a copy keeps phone-only, overscan, and unknown future keys untouched", () => {
    const merged = mergeSettingsIntoCopy(
        {
            theme: { s: "DARK" },
            tv_offset_x: { i: 8 },
            tv_zoom: { f: 0.96 },
            cc_bold: { b: true },
            future_long: { l: "\u00019007199254740993" },
            hide_247: { b: false },
        },
        { ...DEFAULT_TV_SETTINGS, hide247: true },
    );
    assert.equal((merged.theme as { s: string }).s, "DARK");
    assert.equal((merged.tv_offset_x as { i: number }).i, 8);
    assert.equal((merged.tv_zoom as { f: number }).f, 0.96);
    assert.equal((merged.cc_bold as { b: boolean }).b, true);
    assert.equal((merged.future_long as { l: string }).l, "\u00019007199254740993");
    assert.equal((merged.hide_247 as { b: boolean }).b, true);
    assert.ok(DEVICE_ONLY_SETTING_KEYS.includes("theme"));
    assert.ok(DEVICE_ONLY_SETTING_KEYS.includes("picture_in_picture"));
});

test("refresh_requested_at is read for Refresh on my devices", () => {
    assert.equal(refreshRequestedAt({ refresh_requested_at: { l: 1_700_000_000_000 } }), 1_700_000_000_000);
    assert.equal(refreshRequestedAt({}), 0);
});

test("countries hidden on the phone reach the TV; seen_regions stays on each device", () => {
    assert.ok(TV_SETTING_KEYS.includes("hidden_regions"));
    assert.ok(DEVICE_ONLY_SETTING_KEYS.includes("seen_regions"));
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

test("every Android SETTING_FIELDS key is classified into exactly one sync category", () => {
    const kotlinPath = resolve(import.meta.dirname, "../../../data/src/main/kotlin/com/tunedplayer/app/data/SettingFields.kt");
    const source = readFileSync(kotlinPath, "utf8");
    const androidKeys = [...source.matchAll(/\b(?:bool|int|long|float|string|stringSet|choice|languageList)\("([a-z0-9_]+)"/g)].map(
        (m) => m[1]!,
    );
    assert.ok(androidKeys.length >= 90, `expected >= 90 Android SETTING_FIELDS keys, got ${androidKeys.length}`);

    const buckets = [
        { name: "TV_SETTING_KEYS", keys: TV_SETTING_KEYS },
        { name: "READ_ONLY_BACKUP_SETTING_KEYS", keys: READ_ONLY_BACKUP_SETTING_KEYS },
        { name: "PASSTHROUGH_SETTING_KEYS", keys: PASSTHROUGH_SETTING_KEYS },
        { name: "NOT_APPLICABLE_SETTING_KEYS", keys: NOT_APPLICABLE_SETTING_KEYS },
    ];
    const seen = new Map<string, string>();
    for (const { name, keys } of buckets) {
        for (const k of keys) {
            assert.equal(seen.has(k), false, `duplicate key ${k} in ${name} and ${seen.get(k)}`);
            seen.set(k, name);
        }
    }
    const missing = androidKeys.filter((k) => !seen.has(k));
    const extra = [...seen.keys()].filter((k) => !androidKeys.includes(k));
    assert.deepEqual(missing, [], `unclassified Android SETTING_FIELDS keys: ${missing.join(", ")}`);
    assert.deepEqual(extra, [], `classified keys missing from SettingFields.kt: ${extra.join(", ")}`);
});

test("Open on (start_tab) is device-local; legacy backup seeds once via startTabFromBackup", () => {
    assert.equal(DEFAULT_TV_SETTINGS.startTab, "HOME");
    assert.equal(tvSettingsFromBackup({ start_tab: { s: "MOVIES" } }).startTab, undefined);
    assert.equal(startTabFromBackup({ start_tab: { s: "MOVIES" } }), "MOVIES");
    assert.equal(startTabFromBackup({ start_tab: { s: "FAVOURITES" } }), "FAVOURITES");
    assert.equal(startTabFromBackup({ start_tab: { s: "NOPE" } }), undefined);
    assert.equal("start_tab" in encodeTvSettings({ startTab: "LAST" }), false);
    assert.ok(NOT_APPLICABLE_SETTING_KEYS.includes("start_tab" as never));
    assert.deepEqual(changedSettingKeys({ startTab: "LIVE" }), []);
    assert.equal(nextStartTab("HOME"), "LIVE");
    assert.equal(nextStartTab("LAST"), "HOME");
    assert.equal(nextStartTab(undefined), "LIVE");
    // applyTvSettingsTo no longer overwrites a local Open on from the backup join.
    const applied = applyTvSettingsTo({ startTab: "HOME" }, { startTab: "SHOWS" });
    assert.equal(applied.startTab, "HOME");
});
