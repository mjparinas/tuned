import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_CAPTIONS, argbCss, captionPrefsToSettings, parseCaptionPrefs, resetCaptionStyle, withOpacity } from "./captions.ts";
import { beginReplay, tickReplay } from "./replayCaptions.ts";
import {
    PlaybackTrackMemory,
    TRACK_TYPE_TEXT,
    compatibleLanguage,
    matchSavedTrack,
    pickReplayTrack,
    savedFromOffered,
    trackMemoryKey,
} from "./playbackTracks.ts";
import { BIG_STEP_MS, LIMIT_MS, SMALL_STEP_MS, TIME_UNSET, seconds, shift, step } from "./subtitleOffset.ts";
import { MemoryStore } from "./platform.ts";

test("subtitle offset steps clamp and format like Android", () => {
    assert.equal(step(1_000, SMALL_STEP_MS), 1_100);
    assert.equal(step(0, -BIG_STEP_MS), -1_000);
    assert.equal(step(29_500, BIG_STEP_MS), LIMIT_MS);
    assert.equal(step(-29_950, -SMALL_STEP_MS), -LIMIT_MS);
    assert.equal(seconds(0), "0.0");
    assert.equal(seconds(1_500), "1.5");
    assert.equal(seconds(-300), "0.3");
    assert.equal(seconds(30_000), "30.0");
    assert.equal(shift(5_000_000, 1_500, TIME_UNSET), 6_500_000);
    assert.equal(shift(5_000_000, -1_000, TIME_UNSET), 4_000_000);
    assert.equal(shift(TIME_UNSET, -200, TIME_UNSET), -200_000);
});

test("caption prefs parse Android backup keys and reset keeps switches", () => {
    const prefs = parseCaptionPrefs({
        audio_language: "fr",
        cc_enabled: true,
        cc_language: "en",
        cc_replay: true,
        cc_scale: 1.5,
        cc_text: 0xffff0000,
        cc_background: 0xff000000,
        cc_background_opacity: 0.4,
        cc_edge: "DROP_SHADOW",
        cc_font: "MONO",
        cc_bold: true,
        cc_override: false,
        cc_bottom: 0.2,
    });
    assert.equal(prefs.audioLanguage, "fr");
    assert.equal(prefs.captions.enabled, true);
    assert.equal(prefs.captions.replay, true);
    assert.equal(prefs.captions.textScale, 1.5);
    assert.equal(prefs.captions.edge, "DROP_SHADOW");
    assert.equal(prefs.captions.font, "MONO");
    assert.deepEqual(parseCaptionPrefs(null).captions, DEFAULT_CAPTIONS);
    const flat = captionPrefsToSettings(prefs);
    assert.equal(flat.cc_replay, true);
    assert.equal(flat.audio_language, "fr");
    const reset = resetCaptionStyle(prefs.captions);
    assert.equal(reset.enabled, true);
    assert.equal(reset.language, "en");
    assert.equal(reset.replay, true);
    assert.equal(reset.textScale, 1);
    assert.equal(withOpacity(0xff000000, 0.5) >>> 24, 128);
    assert.match(argbCss(0x80ff0000), /^rgba\(255, 0, 0,/);
});

test("remembered tracks match by language and role, and store per profile|show", async () => {
    assert.equal(compatibleLanguage("en-US", "en"), true);
    assert.equal(compatibleLanguage("fr", "de"), false);
    assert.equal(trackMemoryKey(TRACK_TYPE_TEXT, "p1", "show:x"), "3|p1|show:x");
    const offered = [
        { index: 0, language: "en", label: "English", forced: false, roles: 0 },
        { index: 1, language: "fr", label: "Français", forced: false, roles: 0 },
        { index: 2, language: "en", label: "Forced", forced: true, roles: 0 },
    ];
    const saved = savedFromOffered(offered[1]!);
    assert.ok(saved);
    assert.equal(matchSavedTrack(saved!, offered)?.index, 1);
    assert.equal(matchSavedTrack({ off: true }, offered), null);
    assert.equal(pickReplayTrack(offered, "en", "fr")?.index, 0);
    assert.equal(pickReplayTrack(offered, null, "fr")?.index, 1);

    const store = new MemoryStore();
    const memory = new PlaybackTrackMemory(store);
    await memory.save(TRACK_TYPE_TEXT, "p1", "show:a", { language: "fr", off: false });
    assert.deepEqual(await memory.load(TRACK_TYPE_TEXT, "p1", "show:a"), { language: "fr", off: false });
    await memory.save(TRACK_TYPE_TEXT, "p1", "show:a", null);
    assert.equal(await memory.load(TRACK_TYPE_TEXT, "p1", "show:a"), null);
    await memory.rememberSubtitleLanguage("p1", "show:b", "de-DE");
    assert.equal((await memory.load(TRACK_TYPE_TEXT, "p1", "show:b"))?.language, "de-de");
});

test("replay with captions starts on skip-back and finishes at the original spot", () => {
    const textTracks = [
        { index: 0, language: "en", forced: false },
        { index: 1, language: "es", forced: false },
    ];
    const started = beginReplay({
        allowed: true,
        active: false,
        seekable: true,
        positionMs: 60_000,
        itemId: "ep1",
        textIndex: -1,
        textTracks,
        preferredTextLanguage: "es",
        activeAudioLanguage: "en",
    });
    assert.ok(started);
    assert.equal(started!.temporaryTextIndex, 1);
    assert.equal(started!.untilMs, 60_000);
    assert.equal(tickReplay(started!, { allowed: true, itemId: "ep1", positionMs: 55_000, textIndex: 1 }).action, "keep");
    assert.deepEqual(tickReplay(started!, { allowed: true, itemId: "ep1", positionMs: 60_000, textIndex: 1 }), {
        action: "finish",
        restoreTextIndex: -1,
    });
    assert.equal(tickReplay(started!, { allowed: true, itemId: "ep1", positionMs: 50_000, textIndex: 0, manualCc: true }).action, "cancel");
    assert.equal(
        beginReplay({
            allowed: true,
            active: false,
            seekable: true,
            positionMs: 10_000,
            itemId: "ep1",
            textIndex: 0,
            textTracks,
        }),
        null,
    );
});
