import type { Fetch } from "@tuned/shared/platform";
import { MemoryStore } from "@tuned/shared/platform";
import { DEFAULT_CAPTION_PREFS } from "@tuned/shared/captions";
import { PlaybackTrackMemory, TRACK_TYPE_AUDIO, TRACK_TYPE_TEXT, type OfferedTrack } from "@tuned/shared/playbackTracks";
import {
    CAPTION_SCALES,
    captionsFromBackup,
    nextColour,
    nextLanguage,
    nextNear,
    rememberTrack,
    ReplayCaptions,
    restoreTracks,
    trackScope,
} from "../src/app/captions";
import { AppModel } from "../src/app/model";
import type { Http } from "../src/core/http";
import { memoryStore } from "../src/core/storage";
import { cueTextAt, type PlayerTracks } from "../src/core/tracks";

/** A player's tracks as the stick would list them, with the choices made kept in view. */
class FakeTracks implements PlayerTracks {
    audioIndex = 0;
    textAt = -1;
    constructor(
        readonly audioTracks: OfferedTrack[] = [],
        readonly textTracks: OfferedTrack[] = [],
    ) {}
    audio = () => this.audioTracks.map((t) => ({ ...t, selected: t.index === this.audioIndex }));
    text = () => this.textTracks.map((t) => ({ ...t, selected: t.index === this.textAt }));
    textIndex = () => this.textAt;
    selectAudio = (i: number) => void (this.audioIndex = i);
    selectText = (i: number) => void (this.textAt = i);
    cueAt = () => "";
}

const episode = {
    id: "e2",
    titleId: "s1",
    title: "Harbour Street",
    url: "http://x/e2.mkv",
    scrobble: { type: "episode" as const, show: "Harbour Street", season: 1, episode: 2 },
};
const movie = { id: "m1", titleId: "m1", title: "A Movie", url: "http://x/m1.mp4", scrobble: { type: "movie" as const, title: "A Movie" } };

describe("captions on the stick", () => {
    it("moves the caption line with subtitle timing and drops WebVTT tags", () => {
        const cues = [
            { startTime: 10, endTime: 12, text: "<i>First</i>" },
            { startTime: 12, endTime: 14, text: "Second" },
        ];
        expect(cueTextAt(cues, 11, 0)).toBe("First");
        // Later by 1.5 s: at 12.5 s the first line is still up.
        expect(cueTextAt(cues, 12.5, 1500)).toBe("First");
        // Earlier by 1 s: at 11.5 s the second is already up.
        expect(cueTextAt(cues, 11.5, -1000)).toBe("Second");
        expect(cueTextAt(cues, 20, 0)).toBe("");
    });

    it("steps through Settings' choices, from a value the phone set too", () => {
        expect(nextNear(CAPTION_SCALES, 1)).toBe(1.25);
        expect(nextNear(CAPTION_SCALES, 1.1)).toBe(1.25);
        expect(nextNear(CAPTION_SCALES, 2)).toBe(0.75);
        expect(nextLanguage("")).toBe("en");
        expect(nextLanguage("zh")).toBe("");
        expect(nextLanguage("ja")).toBe("");
        expect(nextColour(0xffffffff)).toBe(0xffffff00);
        expect(nextColour(0xff123456)).toBe(0xffffffff);
    });

    it("reads the phone's caption settings from the account's backup, and nothing when there are none", () => {
        expect(
            captionsFromBackup(JSON.stringify({ settings: { cc_replay: true, cc_language: "fr", audio_language: "en" } })),
        ).toMatchObject({
            audioLanguage: "en",
            captions: { replay: true, language: "fr" },
        });
        expect(captionsFromBackup(JSON.stringify({ settings: { adult_pin: { s: "x" } } }))).toBeNull();
        expect(captionsFromBackup("not json")).toBeNull();
    });

    it("keeps track choices per profile and show or film on the playlist", () => {
        expect(trackScope(null, "current", episode)).toEqual({ profile: "default", show: "current:s1" });
        expect(trackScope("p2", "p9", episode)).toEqual({ profile: "p2", show: "p9:s1" });
        expect(trackScope(null, "current", movie)).toEqual({ profile: "default", show: "current:movie:m1" });
        expect(trackScope(null, "current", { ...episode, replay: true })).toBeNull();
    });

    it("remembers a pick and puts it back on the next episode; Off is kept, audio Auto forgets", async () => {
        const memory = new PlaybackTrackMemory(new MemoryStore());
        const scope = { profile: "default", show: "current:s1" };
        const french = { index: 1, language: "fr", label: "Français" };
        await rememberTrack(memory, scope, TRACK_TYPE_AUDIO, french);
        await rememberTrack(memory, scope, TRACK_TYPE_TEXT, { index: 0, language: "en", label: "English" });

        const next = new FakeTracks(
            [
                { index: 0, language: "en", label: "English" },
                { index: 1, language: "fr-CA", label: "Français" },
            ],
            [
                { index: 0, language: "fr" },
                { index: 1, language: "en", label: "English" },
            ],
        );
        await restoreTracks(memory, scope, next, DEFAULT_CAPTION_PREFS);
        expect([next.audioIndex, next.textAt]).toEqual([1, 1]);

        await rememberTrack(memory, scope, TRACK_TYPE_TEXT, null);
        await rememberTrack(memory, scope, TRACK_TYPE_AUDIO, null);
        const after = new FakeTracks(next.audioTracks, next.textTracks);
        after.textAt = 0;
        await restoreTracks(memory, scope, after, {
            ...DEFAULT_CAPTION_PREFS,
            captions: { ...DEFAULT_CAPTION_PREFS.captions, enabled: true },
        });
        expect([after.audioIndex, after.textAt]).toEqual([0, -1]);
    });

    it("uses Settings' languages when the show has nothing remembered, and leaves captions alone when they're off", async () => {
        const memory = new PlaybackTrackMemory(new MemoryStore());
        const tracks = new FakeTracks(
            [
                { index: 0, language: "en" },
                { index: 1, language: "es" },
            ],
            [
                { index: 0, language: "en" },
                { index: 1, language: "es" },
            ],
        );
        await restoreTracks(memory, null, tracks, { audioLanguage: "es", captions: { ...DEFAULT_CAPTION_PREFS.captions, enabled: false } });
        expect([tracks.audioIndex, tracks.textAt]).toEqual([1, -1]);
        await restoreTracks(memory, null, tracks, { audioLanguage: "es", captions: { ...DEFAULT_CAPTION_PREFS.captions, enabled: true } });
        expect(tracks.textAt).toBe(1);
        // Nothing listed (live MPEG-TS in URL mode): nothing to do, and no error.
        await expect(restoreTracks(memory, null, new FakeTracks(), DEFAULT_CAPTION_PREFS)).resolves.toBeUndefined();
    });

    it("shows captions for a replay after Skip back and turns them off where it started", () => {
        const tracks = new FakeTracks([{ index: 0, language: "en" }], [{ index: 0, language: "en" }]);
        const replay = new ReplayCaptions(() => tracks);
        const at = { allowed: true, itemId: "e2", seekable: true, language: "" };
        expect(replay.skipBack({ ...at, positionMs: 60_000 })).toBe(true);
        expect(tracks.textAt).toBe(0);
        replay.tick({ allowed: true, itemId: "e2", positionMs: 52_000 });
        expect(tracks.textAt).toBe(0);
        replay.tick({ allowed: true, itemId: "e2", positionMs: 60_100 });
        expect([tracks.textAt, replay.active]).toEqual([-1, false]);

        // Off in Settings, captions already on, or a live channel: nothing happens.
        expect(replay.skipBack({ ...at, allowed: false, positionMs: 60_000 })).toBe(false);
        tracks.textAt = 0;
        expect(replay.skipBack({ ...at, positionMs: 60_000 })).toBe(false);
        tracks.textAt = -1;
        expect(replay.skipBack({ ...at, seekable: false, positionMs: 60_000 })).toBe(false);
    });

    it("is a safe no-op with no caption tracks or no player tracks, and a pick or a new video ends a replay", () => {
        expect(
            new ReplayCaptions(() => new FakeTracks()).skipBack({
                allowed: true,
                itemId: "e",
                seekable: true,
                language: "",
                positionMs: 9_000,
            }),
        ).toBe(false);
        expect(
            new ReplayCaptions(() => undefined).skipBack({ allowed: true, itemId: "e", seekable: true, language: "", positionMs: 9_000 }),
        ).toBe(false);

        const tracks = new FakeTracks([], [{ index: 0, language: "en" }]);
        const replay = new ReplayCaptions(() => tracks);
        replay.skipBack({ allowed: true, itemId: "e2", seekable: true, language: "", positionMs: 30_000 });
        replay.tick({ allowed: true, itemId: "e3", positionMs: 1_000 });
        expect([replay.active, tracks.textAt]).toEqual([false, 0]);
        replay.skipBack({ allowed: true, itemId: "e3", seekable: true, language: "", positionMs: 30_000 });
        replay.cancel();
        replay.tick({ allowed: true, itemId: "e3", positionMs: 40_000 });
        expect(tracks.textAt).toBe(0);
    });
});

describe("captions in the app", () => {
    const offline: Http = {
        getJson: async () => Promise.reject(new Error("offline")),
        postJson: async () => Promise.reject(new Error("offline")),
        text: async () => Promise.reject(new Error("offline")),
    };
    const fetchNone: Fetch = async () => Promise.reject(new Error("offline"));
    const make = (store = memoryStore(), tracks = new FakeTracks()) =>
        new AppModel({
            store,
            http: offline,
            fetch: fetchNone,
            random: (n: number) => new Uint8Array(n).fill(7),
            player: { open: async () => {}, close: async () => {}, position: () => ({ at: 300, length: 2400 }), tracks },
            deviceName: "Test stick",
            site: "https://tuned.example",
        });

    it("keeps Settings › Captions across restarts and forgets them, and the remembered tracks, on sign-out", async () => {
        const store = memoryStore();
        const model = make(store);
        await model.boot();
        expect(model.state.captions).toEqual(DEFAULT_CAPTION_PREFS);
        const chosen = {
            audioLanguage: "fr",
            captions: { ...DEFAULT_CAPTION_PREFS.captions, replay: true, textScale: 1.5, edge: "RAISED" as const },
        };
        await model.setCaptions(chosen);

        const again = make(store);
        await again.boot();
        expect(again.state.captions).toEqual(chosen);

        await again.trackMemory.save(TRACK_TYPE_TEXT, "default", "current:s1", { language: "en" });
        await again.signOut();
        expect(again.state.captions).toEqual(DEFAULT_CAPTION_PREFS);
        expect(await again.trackMemory.load(TRACK_TYPE_TEXT, "default", "current:s1")).toBeNull();
    });

    it("remembers a caption pick in an episode, restores it in the next, and replays with captions on Skip back", async () => {
        const tracks = new FakeTracks(
            [],
            [
                { index: 0, language: "en" },
                { index: 1, language: "fr" },
            ],
        );
        const model = make(memoryStore(), tracks);
        await model.boot();
        await model.playVod(episode);
        await model.rememberTrack("text", { index: 1, language: "fr" });

        tracks.textAt = -1;
        await model.playVod({ ...episode, id: "e3" });
        await model.restoreTracks();
        expect(tracks.textAt).toBe(1);

        // Replay is off by default; on, Skip back turns captions on only while they were off.
        expect(model.skipBackCaptions(300, 2400)).toBe(false);
        await model.setCaptions({ ...model.state.captions, captions: { ...model.state.captions.captions, replay: true } });
        expect(model.skipBackCaptions(300, 2400)).toBe(false);
        tracks.textAt = -1;
        expect(model.skipBackCaptions(300, 2400)).toBe(true);
        expect(tracks.textAt).toBe(0);
        model.tickCaptions(301);
        expect(tracks.textAt).toBe(-1);

        // A movie keeps nothing.
        await model.playVod(movie);
        await model.rememberTrack("text", { index: 0, language: "en" });
        expect(await model.trackMemory.load(TRACK_TYPE_TEXT, "default", "current:m1")).toBeNull();
    });
});
