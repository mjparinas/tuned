// Fills shared metadata from TMDB + MDBList when Tuned's cache misses (docs/decisions/player.md).
// Keys and summary fields match what devices contribute; genres and scores ride along so every account benefits.
import { hasScores, mdblistScores } from "./mdblist-scores.mjs";
import { backdropUrl, isToken, mdblistUrl, parseKey, posterUrl, query, searchUrl } from "./tmdb-query.mjs";

/** Most upstream fills one lookup may start (matches the app's six-at-a-time Top rated scrape). */
export const MAX_FILL_PER_LOOKUP = 6;
/** Shared TMDB/MDBList asks per hour across every account (Redis). */
export const UPSTREAM_PER_HOUR = 3_000;
const MIN_VOTES = 50;

/**
 * @param {object} [env]
 * @returns {{ tmdb: string, mdblist: string }}
 */
export function upstreamKeys(env = process.env) {
    return {
        tmdb: String(env.TMDB_API_KEY ?? "").trim(),
        mdblist: String(env.MDBLIST_API_KEY ?? "").trim(),
    };
}

/** Headers for a TMDB ask (v4 bearer when the key is a JWT). */
export function tmdbHeaders(key) {
    const k = String(key ?? "").trim();
    const headers = { Accept: "application/json" };
    if (isToken(k)) headers.Authorization = `Bearer ${k}`;
    return headers;
}

/**
 * Searches TMDB for one cache key and optionally loads MDBList scores. Returns a contribute-shaped row or null
 * when the key is bad or the upstream key is missing.
 *
 * @param {string} key
 * @param {{ tmdb: string, mdblist: string }} keys
 * @param {typeof fetch} [fetcher]
 * @param {() => number} [now]
 */
export async function fetchForKey(key, keys, fetcher = fetch, now = Date.now) {
    const parsed = parseKey(key);
    if (!parsed || !keys.tmdb) return null;
    const q = query(parsed.name);
    const url = searchUrl(q, parsed.tv, keys.tmdb);
    const res = await fetcher(url, { headers: tmdbHeaders(keys.tmdb) });
    if (res.status === 429) {
        const err = new Error("TMDB rate limited");
        err.status = 429;
        throw err;
    }
    if (!res.ok) {
        const err = new Error(`TMDB search ${res.status}`);
        err.status = res.status;
        throw err;
    }
    const body = await res.json();
    const hit = Array.isArray(body?.results) ? body.results[0] : null;
    const fetchedAt = Math.floor(now());
    if (!hit || !hit.id) {
        return { key, found: false, fetchedAt, payload: { found: false } };
    }
    const title = (parsed.tv ? hit.name : hit.title) || hit.name || hit.title || q.title;
    const date = parsed.tv ? hit.first_air_date : hit.release_date;
    const year = typeof date === "string" && /^\d{4}/.test(date) ? date.slice(0, 4) : null;
    const votes = typeof hit.vote_count === "number" ? hit.vote_count : 0;
    const rating = typeof hit.vote_average === "number" && hit.vote_average > 0 && votes >= MIN_VOTES ? hit.vote_average : null;
    const genreIds = Array.isArray(hit.genre_ids)
        ? hit.genre_ids.filter((id) => typeof id === "number" && id > 0).map((id) => Math.floor(id))
        : [];
    const genres = []; // Search has ids only; names come from contribute / a later details fill.
    const scores = keys.mdblist ? await fetchScores(hit.id, parsed.tv, keys.mdblist, fetcher) : emptyScores();
    const payload = {
        found: true,
        tmdbId: Math.floor(hit.id),
        title: String(title),
        year,
        overview: typeof hit.overview === "string" && hit.overview.trim() ? hit.overview.trim() : null,
        rating,
        poster: posterUrl(hit.poster_path),
        backdrop: backdropUrl(hit.backdrop_path),
        genres,
        genreIds,
        tomatoMeter: scores.tomatoMeter,
        popcornMeter: scores.popcornMeter,
        imdbRating: scores.imdbRating,
        imdbVotes: scores.imdbVotes,
        scoresFetchedAt: keys.mdblist ? fetchedAt : null,
    };
    return { key, found: true, fetchedAt, payload };
}

/**
 * Adds MDBList scores to an existing found payload when Tuned has a key and the row lacks them.
 * Returns a new row to upsert, or null when nothing to do.
 */
export async function enrichScores(row, keys, fetcher = fetch, now = Date.now) {
    if (!row?.found || !keys.mdblist) return null;
    const payload = row.payload ?? row;
    const tmdbId = payload.tmdbId;
    if (!tmdbId || tmdbId <= 0) return null;
    if (hasScores(payload) && payload.scoresFetchedAt) return null;
    const parsed = parseKey(row.key);
    if (!parsed) return null;
    const scores = await fetchScores(tmdbId, parsed.tv, keys.mdblist, fetcher);
    const fetchedAt = Math.floor(now());
    return {
        key: row.key,
        found: true,
        fetchedAt: Math.max(row.fetchedAt ?? fetchedAt, fetchedAt),
        payload: {
            ...payload,
            found: true,
            tomatoMeter: scores.tomatoMeter,
            popcornMeter: scores.popcornMeter,
            imdbRating: scores.imdbRating,
            imdbVotes: scores.imdbVotes,
            scoresFetchedAt: fetchedAt,
        },
    };
}

async function fetchScores(tmdbId, tv, key, fetcher) {
    try {
        const res = await fetcher(mdblistUrl(tmdbId, tv, key), { headers: { Accept: "application/json" } });
        if (!res.ok) return emptyScores();
        const body = await res.json();
        return mdblistScores(body?.ratings ?? []);
    } catch {
        return emptyScores();
    }
}

function emptyScores() {
    return { tomatoMeter: null, popcornMeter: null, imdbRating: null, imdbVotes: null };
}

/**
 * Picks which missing / incomplete keys to fill this request (bounded).
 * @param {string[]} requested
 * @param {Map<string, object>} known by key
 * @param {{ fillScores?: boolean, limit?: number }} [opts]
 */
export function keysToFill(requested, known, opts = {}) {
    const limit = opts.limit ?? MAX_FILL_PER_LOOKUP;
    const fillScores = opts.fillScores === true;
    const out = [];
    for (const key of requested) {
        if (out.length >= limit) break;
        const row = known.get(key);
        if (!row) {
            out.push({ key, kind: "miss" });
            continue;
        }
        if (fillScores && row.found && row.tmdbId > 0 && !hasScores(row) && row.scoresFetchedAt == null) {
            out.push({ key, kind: "scores", row });
        }
    }
    return out;
}
