// Skip intro rules, the TypeScript twin of Android's `core/IntroSkip` (docs/decisions/player.md › Skip intro).
// IPTV servers don't mark intros, so Tuned offers a button near the start that jumps by Settings' length, and learns
// each show's real intro from a skip forward by hand near the start. Used by the Samsung and Vega players.
// Learned offsets sync through the Tuned account backup as Android's `IntroStore` map (`copy.intros`).
import type { KeyValueStore } from "./platform.ts";

export const LEARN_BEFORE_MS = 4 * 60_000;
export const LEARN_UNTIL_MS = 6 * 60_000;
export const MIN_JUMP_MS = 10_000;
/** The longest intro Tuned believes; longer is fast-forwarding. */
export const MAX_LENGTH_MS = 2 * 60_000;
/** The button shows from a little before a learned intro starts. */
export const EARLY_MS = 15_000;
/** And hides just before the intro ends, when skipping would barely move. */
export const LATE_MS = 3_000;
/**
 * How long Skip intro stays on a bare picture before it hides. Netflix mobile keeps it for six seconds, then only
 * with the player controls while the intro is still playing.
 */
export const AUTO_HIDE_MS = 6_000;
/** Skip-forward taps a few seconds apart count as one intro. */
export const CHAIN_MS = 5_000;

/** Settings › Skip intro button choices (ms), matching Android. 0 is Off. */
export const SKIP_INTRO_MS = [0, 30_000, 60_000, 85_000, 90_000, 120_000] as const;
export const DEFAULT_SKIP_INTRO_MS = 85_000;

export type Intro = { readonly startMs: number; readonly endMs: number };

/**
 * The intro to offer: the show's learned one, otherwise the first `defaultLengthMs` (0 turns the button off). A
 * learned intro longer than MAX_LENGTH_MS is ignored.
 */
export function intro(learned: Intro | null | undefined, defaultLengthMs: number): Intro | null {
    if (defaultLengthMs <= 0) return null;
    if (learned != null && learned.endMs - learned.startMs <= MAX_LENGTH_MS) return learned;
    return { startMs: 0, endMs: defaultLengthMs };
}

export function showButton(positionMs: number, offer: Intro | null | undefined): boolean {
    return !!offer && positionMs >= offer.startMs - EARLY_MS && positionMs < offer.endMs - LATE_MS;
}

/**
 * Whether to draw Skip intro now. The playhead must still be in the intro window (`showButton`); on a bare picture the
 * button stays for AUTO_HIDE_MS from when that window opened, then only while the player controls are up.
 */
export function showOffer(positionMs: number, offer: Intro | null | undefined, shownForMs: number, controlsVisible: boolean): boolean {
    if (!showButton(positionMs, offer)) return false;
    if (controlsVisible) return true;
    return shownForMs < AUTO_HIDE_MS;
}

/**
 * Auto-hide clock for the intro offer (Android `IntroSkip.offerSinceElapsed`). Keeps `previous` across a brief stop
 * while still in the window; only clears when the window is left. Starts once `wantPlay` is true.
 */
export function offerSinceElapsed(inWindow: boolean, wantPlay: boolean, previous: number | null, nowElapsed: number): number | null {
    if (!inWindow) return null;
    if (previous != null) return previous;
    return wantPlay ? nowElapsed : null;
}

/**
 * A seek by hand from `fromMs` to `toMs`, read as the intro it skipped, or null when it doesn't look like one. A seek
 * that starts where `previous` ended extends it, so three taps of +30 s read as one 90 s intro.
 */
export function learn(fromMs: number, toMs: number, previous: Intro | null = null): Intro | null {
    if (toMs > LEARN_UNTIL_MS || toMs - fromMs < MIN_JUMP_MS) return null;
    let next: Intro;
    if (previous != null && Math.abs(fromMs - previous.endMs) <= CHAIN_MS) {
        next = { startMs: previous.startMs, endMs: toMs };
    } else if (fromMs > LEARN_BEFORE_MS) {
        return null;
    } else {
        next = { startMs: Math.max(0, fromMs), endMs: toMs };
    }
    return next.endMs - next.startMs <= MAX_LENGTH_MS ? next : null;
}

/**
 * One episode's skips by hand. The first one near the start ends the button for this episode, and what it teaches is
 * for the show's next episodes. Skips in a row that run past what an intro could be are fast-forwarding.
 */
export class Lesson {
    intro: Intro | null = null;
    spoiled = false;

    /** True once the person skipped forward by hand near the start, so the button stays away. */
    get skipped(): boolean {
        return this.intro != null || this.spoiled;
    }

    /** A seek by hand; true when what this episode teaches changed. */
    seek(fromMs: number, toMs: number): boolean {
        if (this.spoiled) return false;
        const previous = this.intro;
        const chained = previous != null && Math.abs(fromMs - previous.endMs) <= CHAIN_MS && toMs > fromMs;
        const next = learn(fromMs, toMs, previous);
        if (next != null) {
            this.intro = next;
            return true;
        }
        if (!chained) return false;
        this.intro = null;
        this.spoiled = true;
        return true;
    }
}

export function encodeIntro(offer: Intro): string {
    return `${offer.startMs}:${offer.endMs}`;
}

export function decodeIntro(text: string | null | undefined): Intro | null {
    if (!text) return null;
    const parts = text.split(":");
    if (parts.length !== 2) return null;
    const startMs = Number(parts[0]);
    const endMs = Number(parts[1]);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
    return { startMs, endMs };
}

export function isSkipIntroMs(value: unknown): value is (typeof SKIP_INTRO_MS)[number] {
    return typeof value === "number" && (SKIP_INTRO_MS as readonly number[]).includes(value);
}

/** Android's sync-copy key for every learned intro (`SyncCopyRepository` / `IntroStore.all`). */
export const INTROS_KEY = "intros";

/** Older per-show key (`intro.<showKey>`); promoted into [INTROS_KEY] when read. */
export const introLegacyKey = (showKey: string): string => `intro.${showKey}`;

/** Show key → encoded `startMs:endMs`, matching Android's backup map. */
export type IntroMap = Record<string, string>;

function asIntroMap(raw: string | null): IntroMap {
    if (!raw) return {};
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
        const out: IntroMap = {};
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof value === "string" && decodeIntro(value)) out[key] = value;
        }
        return out;
    } catch {
        return {};
    }
}

/** Every learned intro on this device, for the Tuned account backup. */
export async function loadIntros(store: KeyValueStore): Promise<IntroMap> {
    return asIntroMap(await store.get(INTROS_KEY));
}

/** Puts another device's intros in place of this one's (Android `IntroStore.replaceAll`). */
export async function replaceIntros(store: KeyValueStore, intros: IntroMap): Promise<void> {
    const cleaned: IntroMap = {};
    for (const [key, value] of Object.entries(intros)) {
        if (decodeIntro(value)) cleaned[key] = value;
    }
    if (Object.keys(cleaned).length) await store.set(INTROS_KEY, JSON.stringify(cleaned));
    else await store.remove(INTROS_KEY);
}

/** One show's learned intro, by Android/core showKey. */
export async function getLearnedIntro(store: KeyValueStore, showKey: string): Promise<Intro | null> {
    if (!showKey) return null;
    const map = await loadIntros(store);
    const fromMap = decodeIntro(map[showKey]);
    if (fromMap) return fromMap;
    // Promote a legacy per-show row written before intros joined the backup map.
    const legacy = decodeIntro(await store.get(introLegacyKey(showKey)));
    if (!legacy) return null;
    map[showKey] = encodeIntro(legacy);
    await store.set(INTROS_KEY, JSON.stringify(map));
    await store.remove(introLegacyKey(showKey)).catch(() => undefined);
    return legacy;
}

/** Saves or forgets one show's learned intro. */
export async function setLearnedIntro(store: KeyValueStore, showKey: string, offer: Intro | null): Promise<void> {
    if (!showKey) return;
    const map = await loadIntros(store);
    if (offer) map[showKey] = encodeIntro(offer);
    else delete map[showKey];
    await replaceIntros(store, map);
    await store.remove(introLegacyKey(showKey)).catch(() => undefined);
}
