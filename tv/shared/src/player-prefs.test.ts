import assert from "node:assert/strict";
import { test } from "node:test";
import {
    CONTROLS_TIMEOUT_CHOICES,
    DEFAULT_PLAYER_PREFS,
    PLAYER_PREF_KEYS,
    SEEK_BACK_CHOICES,
    changedPlayerPrefKeys,
    drawnFit,
    encodePlayerPrefs,
    joinPlayerPrefs,
    nextOf,
    playerPrefs,
    playerPrefsFromBackup,
    resumeFrom,
} from "./player-prefs.ts";
import { DEFAULT_TV_SETTINGS, TV_SETTING_KEYS, encodeTvSettings, joinTvSettings, tvSettingsFromBackup } from "./settings-sync.ts";

test("the defaults are Android's", () => {
    assert.deepEqual(DEFAULT_PLAYER_PREFS, {
        seekBackMs: 10_000,
        seekForwardMs: 30_000,
        controlsTimeoutMs: 3_000,
        videoFit: "FIT",
        resumePlayback: true,
    });
});

test("reads the five keys from Android's wire form, Longs as text included", () => {
    const read = playerPrefsFromBackup({
        seek_back_ms: { l: "30000" },
        seek_forward_ms: { l: 60_000 },
        controls_timeout_ms: { i: 8_000 },
        video_fit: { s: "STRETCH" },
        resume_playback: { b: false },
        theme: { s: "DARK" },
    });
    assert.deepEqual(read, {
        seekBackMs: 30_000,
        seekForwardMs: 60_000,
        controlsTimeoutMs: 8_000,
        videoFit: "STRETCH",
        resumePlayback: false,
    });
});

test("a missing, unreadable or unoffered value leaves the device's own", () => {
    assert.deepEqual(playerPrefsFromBackup(null), {});
    assert.deepEqual(playerPrefsFromBackup({ seek_back_ms: { l: 7 }, video_fit: { s: "CROP" }, resume_playback: { s: "no" } }), {});
    assert.deepEqual(playerPrefsFromBackup({ controls_timeout_ms: "soon", seek_forward_ms: { l: Number.NaN } }), {});
});

test("writes them back under Android's key names and types", () => {
    assert.deepEqual(encodePlayerPrefs({ ...DEFAULT_PLAYER_PREFS, videoFit: "ZOOM", resumePlayback: false }), {
        seek_back_ms: { l: 10_000 },
        seek_forward_ms: { l: 30_000 },
        controls_timeout_ms: { i: 3_000 },
        video_fit: { s: "ZOOM" },
        resume_playback: { b: false },
    });
    assert.deepEqual(Object.keys(encodePlayerPrefs(DEFAULT_PLAYER_PREFS)), [...PLAYER_PREF_KEYS]);
});

test("what the device kept is put right when it is unreadable", () => {
    assert.deepEqual(playerPrefs(null), DEFAULT_PLAYER_PREFS);
    assert.deepEqual(playerPrefs({ seekBackMs: 5_000, controlsTimeoutMs: 1, videoFit: "nope", resumePlayback: "yes" }), {
        ...DEFAULT_PLAYER_PREFS,
        seekBackMs: 5_000,
    });
});

test("joining takes the account's values, but keeps one changed on the TV while the sync ran", () => {
    const local = { ...DEFAULT_PLAYER_PREFS, seekBackMs: 5_000 };
    const backup = { seekBackMs: 30_000, resumePlayback: false };
    assert.deepEqual(joinPlayerPrefs(local, backup), { ...DEFAULT_PLAYER_PREFS, seekBackMs: 30_000, resumePlayback: false });
    assert.deepEqual(joinPlayerPrefs(local, backup, new Set(["seek_back_ms"])), {
        ...DEFAULT_PLAYER_PREFS,
        seekBackMs: 5_000,
        resumePlayback: false,
    });
});

test("a settings change names its backup keys", () => {
    assert.deepEqual(changedPlayerPrefKeys({ videoFit: "ZOOM", hide247: true }), ["video_fit"]);
    assert.deepEqual(changedPlayerPrefKeys({ seekBackMs: 1, seekForwardMs: 1, controlsTimeoutMs: 1, resumePlayback: true }), [
        "seek_back_ms",
        "seek_forward_ms",
        "controls_timeout_ms",
        "resume_playback",
    ]);
});

test("a row's next choice wraps round, and an unknown value starts at the first", () => {
    assert.equal(nextOf(SEEK_BACK_CHOICES, 10_000), 15_000);
    assert.equal(nextOf(SEEK_BACK_CHOICES, 30_000), 5_000);
    assert.equal(nextOf<number>(CONTROLS_TIMEOUT_CHOICES, 4_000), 2_000);
});

test("resume off starts a film at the beginning", () => {
    assert.equal(resumeFrom({ resumePlayback: true }, 754_000), 754_000);
    assert.equal(resumeFrom({ resumePlayback: false }, 754_000), 0);
    assert.equal(resumeFrom({ resumePlayback: true }, undefined), 0);
});

test("a fit this player can't draw plays as the whole picture", () => {
    assert.equal(drawnFit("ZOOM", ["FIT", "STRETCH"]), "FIT");
    assert.equal(drawnFit("STRETCH", ["FIT", "STRETCH"]), "STRETCH");
});

test("the TV settings sync carries the five keys both ways", () => {
    for (const key of PLAYER_PREF_KEYS) assert.ok((TV_SETTING_KEYS as readonly string[]).includes(key), key);
    const fromPhone = tvSettingsFromBackup({ seek_forward_ms: { l: 15_000 }, video_fit: { s: "ZOOM" }, hide_247: { b: true } });
    assert.equal(fromPhone.seekForwardMs, 15_000);
    assert.equal(fromPhone.videoFit, "ZOOM");
    assert.equal(fromPhone.hide247, true);
    const joined = joinTvSettings(DEFAULT_TV_SETTINGS, fromPhone, new Set(["video_fit"]));
    assert.equal(joined.seekForwardMs, 15_000);
    assert.equal(joined.videoFit, "FIT");
    const wire = encodeTvSettings({ ...DEFAULT_TV_SETTINGS, controlsTimeoutMs: 5_000 });
    assert.deepEqual(wire.controls_timeout_ms, { i: 5_000 });
    assert.deepEqual(wire.resume_playback, { b: true });
});
