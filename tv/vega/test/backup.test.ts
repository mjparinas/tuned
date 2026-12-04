import { DEFAULT_CAPTION_PREFS } from "@tuned/shared/captions";
import { encodeTvSettings, tvSettingsFromBackup } from "@tuned/shared/settings-sync";
import { applyTvCaptions, applyTvSettings, prefsToTvSettings } from "../src/app/backup";
import { captionsFromBackup } from "../src/app/captions";
import { DEFAULT_PREFS } from "../src/app/model";

describe("Vega general settings sync wiring", () => {
    it("round-trips channel health, refresh interval and captions while keeping overscan device-local", () => {
        const localPrefs = {
            ...DEFAULT_PREFS,
            tvOffsetX: 5,
            tvOffsetY: -3,
            tvZoom: 0.95,
        };
        const backup = {
            playlist_refresh_hours: { i: 24 },
            hide_dead_channels: { b: false },
            hide_failed_on_play: { b: false },
            hide_placeholders: { b: false },
            audio_language: { s: "es" },
            cc_enabled: { b: true },
            cc_language: { s: "fr" },
            cc_scale: { f: 1.5 },
            cc_text: { i: -256 },
            tv_offset_x: { i: 18 },
            video_fit: { s: "STRETCH" },
        };

        const fromBackup = tvSettingsFromBackup(backup);
        const prefs = applyTvSettings(localPrefs, fromBackup, new Set(["hide_placeholders"]));
        const captions = applyTvCaptions(DEFAULT_CAPTION_PREFS, fromBackup, new Set(["cc_scale"]));

        expect(prefs.playlistRefreshHours).toBe(24);
        expect(prefs.hideDeadChannels).toBe(false);
        expect(prefs.hideFailedOnPlay).toBe(false);
        expect(prefs.hidePlaceholders).toBe(true); // protected by changedSince
        expect(prefs.captionLanguage).toBe("fr");
        // Overscan stays device-local.
        expect(prefs.tvOffsetX).toBe(5);
        expect(prefs.tvOffsetY).toBe(-3);
        expect(prefs.tvZoom).toBe(0.95);

        expect(captions.audioLanguage).toBe("es");
        expect(captions.captions.enabled).toBe(true);
        expect(captions.captions.language).toBe("fr");
        expect(captions.captions.textScale).toBe(1); // protected by changedSince
        expect(captions.captions.textColor).toBe(0xffffff00);

        const wire = encodeTvSettings(prefsToTvSettings(prefs, captions));
        expect(wire.playlist_refresh_hours).toEqual({ i: 24 });
        expect(wire.hide_dead_channels).toEqual({ b: false });
        expect(wire.audio_language).toEqual({ s: "es" });
        expect(wire.cc_enabled).toEqual({ b: true });
        expect(wire.cc_text).toEqual({ i: -256 });
        expect("tv_offset_x" in wire).toBe(false);
        expect(wire.video_fit).toEqual({ s: "STRETCH" });
    });

    it("captionsFromBackup reads Android wire-encoded backup envelopes as well as flat fixtures", () => {
        const envelope = JSON.stringify({
            fingerprint: "phone",
            changedAt: 100,
            copy: {
                version: 2,
                settings: {
                    audio_language: { s: "de" },
                    cc_enabled: { b: true },
                    cc_replay: { b: true },
                    cc_text: { i: -256 },
                },
            },
        });
        expect(captionsFromBackup(envelope)).toMatchObject({
            audioLanguage: "de",
            captions: { enabled: true, replay: true, textColor: 0xffffff00 },
        });
    });
});
