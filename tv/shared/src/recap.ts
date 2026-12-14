// Skip recap rules, the TypeScript twin of Android's `core/RecapSkip` (docs/decisions/player.md › Skip recap).
// IPTV servers don't mark "previously on" segments, so Tuned offers a button after the intro that jumps by Settings'
// length, and learns each show's real recap from a skip forward by hand in the mid-open. Used by the Samsung and Vega
// players. A learned window is kept beside the learned intros (`copy.intros`), under `recap|<showKey>` as
// `startMs:endMs`, so it syncs through the Tuned account backup and older devices carry it along untouched.
import {
    decodeIntro,
    encodeIntro,
    EARLY_MS as INTRO_EARLY_MS,
    LATE_MS as INTRO_LATE_MS,
    loadIntros,
    MAX_LENGTH_MS as INTRO_MAX_LENGTH_MS,
    replaceIntros,
    type Intro,
} from "./intro.ts";
import type { KeyValueStore } from "./platform.ts";

/** Gap after the intro ends before the button can show, so Skip intro and Skip recap never overlap. */
export const AFTER_INTRO_MS = 15_000;
/** A seek that starts later than this isn't mid-open any more. */
export const LEARN_BEFORE_MS = 8 * 60_000;
/** Landing later than this isn't a recap. */
export const LEARN_UNTIL_MS = 10 * 60_000;
export const MIN_JUMP_MS = 10_000;
/** The longest recap Tuned believes; longer is fast-forwarding. */
export const MAX_LENGTH_MS = 3 * 60_000;
export const EARLY_MS = INTRO_EARLY_MS;
export const LATE_MS = INTRO_LATE_MS;
export const CHAIN_MS = 5_000;

export const RECAP_KEY_PREFIX = "recap|";

/** Settings › Skip recap button choices (ms), matching Android. 0 is Off. */
export const SKIP_RECAP_MS = [0, 30_000, 45_000, 60_000, 75_000, 90_000, 120_000] as const;
export const DEFAULT_SKIP_RECAP_MS = 75_000;

export function isSkipRecapMs(value: unknown): value is (typeof SKIP_RECAP_MS)[number] {
    return typeof value === "number" && (SKIP_RECAP_MS as readonly number[]).includes(value);
}

export const recapKey = (showKey: string): string => RECAP_KEY_PREFIX + showKey;

/** Where the intro ends for placing the default recap window. */
export function introEndMs(learnedIntro: Intro | null | undefined, skipIntroMs: number): number {
    if (learnedIntro != null && learnedIntro.endMs - learnedIntro.startMs <= INTRO_MAX_LENGTH_MS) return learnedIntro.endMs;
    if (skipIntroMs > 0) return skipIntroMs;
    return 0;
}

/**
 * The recap to offer: the show's learned one, otherwise from `introEnd` + AFTER_INTRO_MS for `defaultLengthMs`
 * (0 turns the button off). A learned recap longer than MAX_LENGTH_MS is ignored.
 */
export function recap(learned: Intro | null | undefined, defaultLengthMs: number, introEnd: number): Intro | null {
    if (defaultLengthMs <= 0) return null;
    if (learned != null && learned.endMs - learned.startMs <= MAX_LENGTH_MS) return learned;
    const startMs = introEnd + AFTER_INTRO_MS;
    return { startMs, endMs: startMs + defaultLengthMs };
}

export function showRecapButton(positionMs: number, offer: Intro | null | undefined): boolean {
    return !!offer && positionMs >= offer.startMs - EARLY_MS && positionMs < offer.endMs - LATE_MS;
}

/**
 * A seek by hand from `fromMs` to `toMs` after the intro, read as the recap it skipped, or null when it doesn't look
 * like one. A seek that starts where `previous` ended extends it.
 */
export function learnRecap(fromMs: number, toMs: number, introEnd: number, previous: Intro | null = null): Intro | null {
    if (toMs > LEARN_UNTIL_MS || toMs - fromMs < MIN_JUMP_MS) return null;
    let next: Intro;
    if (previous != null && Math.abs(fromMs - previous.endMs) <= CHAIN_MS) {
        next = { startMs: previous.startMs, endMs: toMs };
    } else if (fromMs < introEnd || fromMs > LEARN_BEFORE_MS) {
        return null;
    } else {
        next = { startMs: Math.max(introEnd, fromMs), endMs: toMs };
    }
    return next.endMs - next.startMs <= MAX_LENGTH_MS ? next : null;
}

/**
 * One episode's mid-open skips by hand. The first one after the intro ends the button for this episode, and what it
 * teaches is for the show's next episodes. Skips in a row that run past what a recap could be are fast-forwarding.
 */
export class RecapLesson {
    recap: Intro | null = null;
    spoiled = false;

    get skipped(): boolean {
        return this.recap != null || this.spoiled;
    }

    seek(fromMs: number, toMs: number, introEnd: number): boolean {
        if (this.spoiled) return false;
        const previous = this.recap;
        const chained = previous != null && Math.abs(fromMs - previous.endMs) <= CHAIN_MS && toMs > fromMs;
        const next = learnRecap(fromMs, toMs, introEnd, previous);
        if (next != null) {
            this.recap = next;
            return true;
        }
        if (!chained) return false;
        this.recap = null;
        this.spoiled = true;
        return true;
    }
}

export function encodeRecap(offer: Intro): string {
    return encodeIntro(offer);
}

export function decodeRecap(text: string | null | undefined): Intro | null {
    return decodeIntro(text);
}

/** One show's learned recap, by Android/core showKey. */
export async function getLearnedRecap(store: KeyValueStore, showKey: string): Promise<Intro | null> {
    if (!showKey) return null;
    return decodeRecap((await loadIntros(store))[recapKey(showKey)]);
}

/** Saves or forgets one show's learned recap into the map the backup carries. */
export async function setLearnedRecap(store: KeyValueStore, showKey: string, offer: Intro | null): Promise<void> {
    if (!showKey) return;
    const map = await loadIntros(store);
    if (offer) map[recapKey(showKey)] = encodeRecap(offer);
    else delete map[recapKey(showKey)];
    await replaceIntros(store, map);
}
