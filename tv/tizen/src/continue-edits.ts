// Continue watching › Edit and Clear all for the Samsung app (tv-parity.md), as Android's ContinueEdits: forgets where
// each unfinished movie or episode was left (finished ones keep their check) and takes their rows out of the account's
// history, so the phone and other TVs drop them too. Only the Edit dialog loads this, so it stays out of first paint.
import type { Watched, WatchProgress } from "@tuned/shared/progress";
import { accountProfile, kindItems } from "./app.ts";
import { progressBox, pushAccount } from "./watching.ts";

/** Takes a movie or show out of the row and the account. Null when the account has it, or why it didn't stick. */
export function removeFromContinue(titleId: string): Promise<string | null> {
    return dropFromContinue((progress) => progress.clearContinue((id) => id === titleId));
}

/** Clear all for the Movies or Shows tab, as Android's Clear all does for its tab. */
export async function clearContinue(kind: "movie" | "series"): Promise<string | null> {
    // Only movies and episodes keep progress, so whatever isn't a film is a show's.
    const movies = new Set((await kindItems("movie")).map((item) => item.id));
    const movie = kind === "movie";
    return dropFromContinue((progress) => progress.clearContinue((titleId) => movies.has(titleId) === movie));
}

async function dropFromContinue(drop: (progress: WatchProgress) => Promise<Watched[]>): Promise<string | null> {
    const box = progressBox();
    if (!box) return null;
    const gone = await drop(box);
    const profile = accountProfile();
    if (!gone.length || !profile) return null;
    const androidIds = new Map<string, string>();
    for (const item of [...(await kindItems("movie")), ...(await kindItems("series"))]) {
        if (item.androidId) androidIds.set(item.id, item.androidId);
    }
    const itemIds = gone.flatMap((w) => androidIds.get(w.id) ?? []);
    if (!itemIds.length) return null;
    return pushAccount({ op: "continue_remove", profileId: profile.id, itemIds });
}
