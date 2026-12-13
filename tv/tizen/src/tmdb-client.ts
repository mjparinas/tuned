// TMDB for the Samsung app. The key is the build's TMDB_API_KEY (vite.config.ts); with none, details stay the playlist's.
import { Tmdb } from "@tuned/shared/tmdb";
import { kv } from "./db.ts";
import { tvFetch } from "./net.ts";
import { language } from "./strings.ts";
import { store } from "./state.ts";

const built = typeof __KEYS__ === "object" && "tmdb" in __KEYS__ ? __KEYS__.tmdb : "";
const mdblist = typeof __KEYS__ === "object" && "mdblist" in __KEYS__ ? __KEYS__.mdblist : "";
const tag = typeof navigator !== "undefined" && navigator.language ? navigator.language : language;

export const tmdb = new Tmdb(tvFetch, kv, built, Date.now, tag, mdblist);

/** Ratings TMDB has already returned, so Top rated can use them. */
export const tmdbRatings = store<Record<string, number>>({});

export function keepRating(itemId: string, rating: number | null): void {
    if (rating === null || tmdbRatings.get()[itemId] === rating) return;
    tmdbRatings.set({ ...tmdbRatings.get(), [itemId]: rating });
}
