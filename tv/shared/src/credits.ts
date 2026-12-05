// Skip credits rules, the TypeScript twin of Android's `core/CreditsSkip` (docs/decisions/player.md › Skip credits).
// IPTV servers don't mark credits, so Tuned offers a button for the last part of an episode that has a next one,
// which starts the next episode. It shows for Settings' length, and learns each show's real one from going to the
// next episode by hand near the end. Used by the Samsung and Vega players.
// A learned length is kept beside the learned intros (`copy.intros`), under `credits|<showKey>` as `0:<lengthMs>`,
// so it syncs through the Tuned account backup and older devices carry it along untouched.
import { decodeIntro, encodeIntro, loadIntros, replaceIntros } from "./intro.ts";
import type { KeyValueStore } from "./platform.ts";

/** With less than this left, skipping would barely move and a press of Next says nothing about the credits. */
export const MIN_LENGTH_MS = 10_000;
/** The longest credits Tuned believes; leaving earlier is giving up on the episode. */
export const MAX_LENGTH_MS = 5 * 60_000;
/** The button hides just before the end, when the next episode is about to start anyway. */
export const LATE_MS = 3_000;
/** Credits never count as more than a quarter of an episode. */
const MAX_SHARE = 4;

export const CREDITS_KEY_PREFIX = "credits|";

/** Settings › Skip credits button choices (ms), matching Android. 0 is Off. */
export const SKIP_CREDITS_MS = [0, 15_000, 30_000, 45_000, 60_000, 90_000, 120_000] as const;
export const DEFAULT_SKIP_CREDITS_MS = 30_000;

export function isSkipCreditsMs(value: unknown): value is (typeof SKIP_CREDITS_MS)[number] {
    return typeof value === "number" && (SKIP_CREDITS_MS as readonly number[]).includes(value);
}

export const creditsKey = (showKey: string): string => CREDITS_KEY_PREFIX + showKey;

/**
 * How long before the end the button shows: the show's learned length, otherwise `defaultMs` (0 turns the button
 * off), and never more than a quarter of the episode. Null when there is nothing to offer.
 */
export function creditsLength(learnedMs: number | null | undefined, defaultMs: number, durationMs: number): number | null {
    if (defaultMs <= 0 || durationMs <= 0) return null;
    const length = learnedMs != null && learnedMs >= MIN_LENGTH_MS && learnedMs <= MAX_LENGTH_MS ? learnedMs : defaultMs;
    return Math.min(length, Math.floor(durationMs / MAX_SHARE));
}

export function showCreditsButton(positionMs: number, durationMs: number, lengthMs: number | null | undefined): boolean {
    if (lengthMs == null || durationMs <= 0) return false;
    const left = durationMs - positionMs;
    return left <= lengthMs && left > LATE_MS;
}

/** Going to the next episode by hand at `positionMs`, read as how long the credits are, or null. */
export function learnCredits(positionMs: number, durationMs: number): number | null {
    if (durationMs <= 0) return null;
    const left = durationMs - positionMs;
    return left >= MIN_LENGTH_MS && left <= Math.min(MAX_LENGTH_MS, Math.floor(durationMs / MAX_SHARE)) ? left : null;
}

export function encodeCredits(lengthMs: number): string {
    return encodeIntro({ startMs: 0, endMs: lengthMs });
}

export function decodeCredits(text: string | null | undefined): number | null {
    const row = decodeIntro(text);
    return row && row.startMs === 0 ? row.endMs : null;
}

/** One show's learned credits length, by Android/core showKey. */
export async function getLearnedCredits(store: KeyValueStore, showKey: string): Promise<number | null> {
    if (!showKey) return null;
    return decodeCredits((await loadIntros(store))[creditsKey(showKey)]);
}

/** Saves one show's learned credits length into the map the backup carries. */
export async function setLearnedCredits(store: KeyValueStore, showKey: string, lengthMs: number): Promise<void> {
    if (!showKey) return;
    const map = await loadIntros(store);
    map[creditsKey(showKey)] = encodeCredits(Math.round(lengthMs));
    await replaceIntros(store, map);
}
