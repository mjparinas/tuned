import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_CAPTION_PREFS } from "@tuned/shared/captions";
import { encodeTvSettings, tvSettingsFromBackup } from "@tuned/shared/settings-sync";
import { applyTvToSettings, settingsToTv } from "./backup.ts";
import { DEFAULT_BROWSE } from "./browse.ts";

test("Tizen settingsToTv and applyTvToSettings flow channel health, captions, guideGrid and upcoming keys", () => {
    const local = {
        ...DEFAULT_BROWSE,
        ...DEFAULT_CAPTION_PREFS,
        channelNumbers: true,
        guideGrid: false,
        startOnLastChannel: false,
        accent: "VIOLET" as const,
        pureBlack: false,
        tvOffsetX: 6,
        tvOffsetY: -4,
        tvZoom: 0.96,
    };

    const backup = {
        live_grid: { b: true },
        hide_dead_channels: { b: false },
        hide_failed_on_play: { b: false },
        hide_placeholders: { b: false },
        reminder_lead_minutes: { i: 15 },
        audio_language: { s: "fr" },
        cc_enabled: { b: true },
        cc_language: { s: "en" },
        cc_bold: { b: true },
        cc_text: { i: -256 },
        tv_offset_x: { i: 20 },
        video_fit: { s: "ZOOM" },
    };

    const applied = applyTvToSettings(local, tvSettingsFromBackup(backup), new Set(["hide_placeholders"]));
    assert.equal(applied.guideGrid, true);
    assert.equal(applied.hideDeadChannels, false);
    assert.equal(applied.hideFailedOnPlay, false);
    assert.equal(applied.hidePlaceholders, true); // protected by changedSince
    assert.equal(applied.reminderLeadMin, 15);
    assert.equal(applied.audioLanguage, "fr");
    assert.equal(applied.captions.enabled, true);
    assert.equal(applied.captions.language, "en");
    assert.equal(applied.captionLanguage, "en");
    assert.equal(applied.captions.bold, true);
    assert.equal(applied.captions.textColor, 0xffffff00);
    // Overscan stays device-local.
    assert.equal(applied.tvOffsetX, 6);
    assert.equal(applied.tvOffsetY, -4);
    assert.equal(applied.tvZoom, 0.96);

    const wire = encodeTvSettings(settingsToTv(applied));
    assert.deepEqual(wire.live_grid, { b: true });
    assert.deepEqual(wire.hide_dead_channels, { b: false });
    assert.deepEqual(wire.cc_enabled, { b: true });
    assert.deepEqual(wire.cc_text, { i: -256 });
    assert.deepEqual(wire.audio_language, { s: "fr" });
    assert.equal("tv_offset_x" in wire, false);
    assert.equal("video_fit" in wire, false);
});

test("channel and group locks come from the account and go back to it", () => {
    const local = { ...DEFAULT_BROWSE, ...DEFAULT_CAPTION_PREFS };
    const fromPhone = { locks: { set: ["g:0:Sports", "c:-6917529027641081857", "g:1:Films"] } };
    const applied = applyTvToSettings(local, tvSettingsFromBackup(fromPhone));
    assert.deepEqual(applied.locks, ["g:0:Sports", "c:-6917529027641081857"]);
    // A lock changed on the TV since the last backup isn't overwritten by the account's older copy.
    const kept = applyTvToSettings({ ...local, locks: ["c:7"] }, tvSettingsFromBackup(fromPhone), new Set(["locks"]));
    assert.deepEqual(kept.locks, ["c:7"]);
    assert.deepEqual(encodeTvSettings(settingsToTv(applied)).locks, { set: ["c:-6917529027641081857", "g:0:Sports"] });
});
