import {
    applyAudioSelection,
    applyTextSelection,
    hasAudioChoice,
    hasTextChoice,
    nextAudioIndex,
    nextTextIndex,
    readAudioTracks,
    readTextTracks,
    selectedAudioIndex,
    selectedTextIndex,
    trackDisplayName,
    type AudioTrackLike,
    type TextTrackLike,
} from "../src/platform/playbackTracks";
import {
    PLAYBACK_TRACKS_STORE,
    TRACK_TYPE_AUDIO,
    TRACK_TYPE_TEXT,
    rememberedTrackKey,
    rememberedTracks,
} from "../src/platform/rememberedTracks";

describe("playbackTracks", () => {
    it("reads audio and text lists, including empty URL-mode lists", () => {
        expect(readAudioTracks(undefined)).toEqual([]);
        expect(readTextTracks({ length: 0 })).toEqual([]);
        const audio = {
            length: 2,
            0: { id: "a0", label: "English", language: "en", enabled: true },
            1: { id: "a1", label: "", language: "fr", enabled: false },
        };
        expect(readAudioTracks(audio)).toEqual([
            { id: "a0", kind: "audio", language: "en", label: "English", selected: true },
            { id: "a1", kind: "audio", language: "fr", label: "", selected: false },
        ]);
        const text = {
            length: 1,
            0: { id: "t0", label: "CC", language: "en", mode: "showing" },
        };
        expect(readTextTracks(text)).toEqual([{ id: "t0", kind: "text", language: "en", label: "CC", selected: true }]);
    });

    it("greys Audio without two tracks and CC without any text track", () => {
        expect(hasAudioChoice([])).toBe(false);
        expect(hasAudioChoice([{ id: "1", kind: "audio", language: "en", label: "", selected: true }])).toBe(false);
        expect(
            hasAudioChoice([
                { id: "1", kind: "audio", language: "en", label: "", selected: true },
                { id: "2", kind: "audio", language: "fr", label: "", selected: false },
            ]),
        ).toBe(true);
        expect(hasTextChoice([])).toBe(false);
        expect(hasTextChoice([{ id: "1", kind: "text", language: "en", label: "", selected: false }])).toBe(true);
    });

    it("cycles audio and captions Off → tracks → Off on the same lists", () => {
        const audio = [
            { id: "1", kind: "audio" as const, language: "en", label: "English", selected: true },
            { id: "2", kind: "audio" as const, language: "fr", label: "Français", selected: false },
        ];
        expect(selectedAudioIndex(audio)).toBe(0);
        expect(nextAudioIndex(audio, 0)).toBe(1);
        expect(nextAudioIndex(audio, 1)).toBe(0);

        const text = [
            { id: "t0", kind: "text" as const, language: "en", label: "English", selected: false },
            { id: "t1", kind: "text" as const, language: "es", label: "Español", selected: true },
        ];
        expect(selectedTextIndex(text)).toBe(1);
        expect(nextTextIndex(text, -1)).toBe(0);
        expect(nextTextIndex(text, 0)).toBe(1);
        expect(nextTextIndex(text, 1)).toBe(-1);
        expect(nextTextIndex([], 0)).toBe(-1);
    });

    it("applies selection by flipping enabled / mode without opening another stream", () => {
        const a0: AudioTrackLike = { enabled: true };
        const a1: AudioTrackLike = { enabled: false };
        const audio = { length: 2, 0: a0, 1: a1 };
        applyAudioSelection(audio, 1);
        expect(a0.enabled).toBe(false);
        expect(a1.enabled).toBe(true);

        const t0: TextTrackLike = { mode: "showing" };
        const t1: TextTrackLike = { mode: "disabled" };
        const text = { length: 2, 0: t0, 1: t1 };
        applyTextSelection(text, -1);
        expect(t0.mode).toBe("disabled");
        expect(t1.mode).toBe("disabled");
        applyTextSelection(text, 1);
        expect(t0.mode).toBe("disabled");
        expect(t1.mode).toBe("showing");
    });

    it("names a track from its label, language, or Track N", () => {
        const word = (i: number) => `Track ${i + 1}`;
        expect(trackDisplayName({ id: "1", kind: "audio", language: "fr", label: "Français", selected: true }, 0, word)).toBe("Français");
        expect(trackDisplayName({ id: "1", kind: "audio", language: "fr", label: "", selected: true }, 0, word)).toBe("fr");
        expect(trackDisplayName({ id: "1", kind: "audio", language: "", label: "  ", selected: true }, 2, word)).toBe("Track 3");
    });
});

describe("rememberedTracks hook", () => {
    it("uses Android's ${trackType}|${profileId}|${showKey} key and the playback_tracks store name", () => {
        expect(PLAYBACK_TRACKS_STORE).toBe("playback_tracks");
        expect(rememberedTrackKey(TRACK_TYPE_AUDIO, "p1", "show:abc")).toBe("1|p1|show:abc");
        expect(rememberedTrackKey(TRACK_TYPE_TEXT, "p1", "show:abc")).toBe("3|p1|show:abc");
    });

    it("leaves load/save as no-ops for the caption-styling thread's shared helpers", async () => {
        await expect(rememberedTracks.load(TRACK_TYPE_AUDIO, "p1", "s")).resolves.toBeNull();
        await expect(rememberedTracks.save(TRACK_TYPE_TEXT, "p1", "s", { off: true })).resolves.toBeUndefined();
    });
});
