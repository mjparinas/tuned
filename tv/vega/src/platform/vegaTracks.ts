// Audio and caption tracks from Amazon's VideoPlayer (docs/decisions/vega.md#captions). In URL mode its W3C
// `audioTracks`, `textTracks` and cues are marked @hidden in react-native-w3cmedia 2.3.5: they exist, but Amazon
// doesn't promise what they list, so each read is guarded and an empty list is the expected answer. A track in use is
// kept "hidden", not "showing", so the stick's own caption renderer stays off and Tuned draws the line in its style.
import type { VideoPlayer } from "@amazon-devices/react-native-w3cmedia";
import type { OfferedTrack } from "@tuned/shared/playbackTracks";
import { log } from "../core/log";
import { cueTextAt, type Cue, type PlayerTracks } from "../core/tracks";

interface ListLike<T> {
    readonly length: number;
    readonly [index: number]: T;
}

interface AudioLike {
    language?: string;
    label?: string;
    kind?: string;
    enabled?: boolean;
}

interface TextLike {
    language?: string;
    label?: string;
    kind?: string;
    mode?: string;
    cues?: ListLike<Cue> | null;
}

const CAPTION_KINDS = new Set(["captions", "subtitles", "forced"]);

function items<T>(list: ListLike<T> | null | undefined): T[] {
    const out: T[] = [];
    const length = Number(list?.length ?? 0);
    for (let i = 0; i < length; i++) {
        const item = list?.[i];
        if (item) out.push(item);
    }
    return out;
}

export class VegaTracks implements PlayerTracks {
    constructor(private readonly video: () => VideoPlayer | null) {}

    private read<T>(what: string, get: (video: VideoPlayer) => T, fallback: T): T {
        const video = this.video();
        if (!video) return fallback;
        try {
            return get(video);
        } catch (error) {
            log.warn("VegaTracks", what, error);
            return fallback;
        }
    }

    private audioList(): AudioLike[] {
        return this.read("audio", (v) => items(v.audioTracks as unknown as ListLike<AudioLike>), []);
    }

    private textList(): TextLike[] {
        return this.read(
            "text",
            (v) => items(v.textTracks as unknown as ListLike<TextLike>).filter((t) => !t.kind || CAPTION_KINDS.has(t.kind)),
            [],
        );
    }

    audio(): OfferedTrack[] {
        return this.audioList().map((t, index) => ({ index, language: t.language || null, label: t.label || null, selected: !!t.enabled }));
    }

    text(): OfferedTrack[] {
        return this.textList().map((t, index) => ({
            index,
            language: t.language || null,
            label: t.label || null,
            forced: t.kind === "forced",
            selected: t.mode === "hidden" || t.mode === "showing",
        }));
    }

    textIndex(): number {
        return this.textList().findIndex((t) => t.mode === "hidden" || t.mode === "showing");
    }

    selectAudio(index: number): void {
        const list = this.audioList();
        if (!list[index]) return;
        this.read("select audio", () => list.forEach((t, i) => (t.enabled = i === index)), undefined);
    }

    selectText(index: number): void {
        const list = this.textList();
        this.read("select text", () => list.forEach((t, i) => (t.mode = i === index ? "hidden" : "disabled")), undefined);
    }

    cueAt(offsetMs: number): string {
        const track = this.textList().find((t) => t.mode === "hidden" || t.mode === "showing");
        if (!track) return "";
        return this.read("cues", (v) => cueTextAt(items(track.cues), Number(v.currentTime) || 0, offsetMs), "");
    }
}
