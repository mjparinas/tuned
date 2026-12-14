// TMDB for the Samsung app. The key is the build's TMDB_API_KEY (vite.config.ts); with none, details stay the
// playlist's unless Tuned's shared cache already has them. Signed-in TVs ask / contribute that cache first.
import { ACCOUNT_BASE } from "@tuned/shared/account";
import { MetadataCache } from "@tuned/shared/metadata-cache";
import { Tmdb } from "@tuned/shared/tmdb";
import { kv } from "./db.ts";
import { tvFetch } from "./net.ts";
import { language } from "./strings.ts";
import { store } from "./state.ts";
import { onTv } from "./tizen.ts";

const built = typeof __KEYS__ === "object" && "tmdb" in __KEYS__ ? __KEYS__.tmdb : "";
const mdblist = typeof __KEYS__ === "object" && "mdblist" in __KEYS__ ? __KEYS__.mdblist : "";
const tag = typeof navigator !== "undefined" && navigator.language ? navigator.language : language;

const sharedMeta = new MetadataCache({
    fetch: tvFetch,
    token: () => kv.get("account.token"),
    // Desktop browser (dev / e2e) goes through its own origin; the TV calls tunedplayer.com itself.
    base: onTv() ? ACCOUNT_BASE : typeof location !== "undefined" ? location.origin : ACCOUNT_BASE,
});

export const tmdb = new Tmdb(tvFetch, kv, built, Date.now, tag, mdblist, sharedMeta);

/** Ratings TMDB has already returned, so Top rated can use them. */
export const tmdbRatings = store<Record<string, number>>({});

export function keepRating(itemId: string, rating: number | null): void {
    if (rating === null || tmdbRatings.get()[itemId] === rating) return;
    tmdbRatings.set({ ...tmdbRatings.get(), [itemId]: rating });
}

/** Genre masks from TMDB details / shared cache, for Movies/Shows genre filters ([title-genre]). */
export const tmdbGenreMasks = store<Record<string, number>>({});

export function keepGenreMask(itemId: string, mask: number): void {
    // 0 marks a miss so genre fill doesn't ask again; positive masks are the title's genres.
    if (tmdbGenreMasks.get()[itemId] === mask) return;
    tmdbGenreMasks.set({ ...tmdbGenreMasks.get(), [itemId]: mask });
}
