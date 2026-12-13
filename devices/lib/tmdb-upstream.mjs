// Fills shared metadata from TMDB + MDBList when Tuned's cache misses (docs/decisions/player.md).
// Each provider is asked at most once per title; payloads are extracted in one pass (lib/tmdb-extract.mjs).
import { extractPayload, hasAskedScores, hasDetails } from "./tmdb-extract.mjs";
import { detailsUrl, isToken, mdblistUrl, parseKey, query, searchUrl } from "./tmdb-query.mjs";

/** Most upstream fills one lookup may start (matches the app's six-at-a-time Top rated scrape). */
export const MAX_FILL_PER_LOOKUP = 6;
/** Shared TMDB/MDBList asks per hour across every account (Redis). */
export const UPSTREAM_PER_HOUR = 3_000;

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
 * Fills one cache key from TMDB / MDBList.
 * - `full: false` (Top rated / posters): one TMDB search only.
 * - `full: true` (details): search, then details + MDBList in parallel — each API once, extract everything once.
 *
 * @param {string} key
 * @param {{ tmdb: string, mdblist: string }} keys
 * @param {{ full?: boolean, fetcher?: typeof fetch, now?: () => number }} [opts]
 */
export async function fetchForKey(key, keys, opts = {}) {
    const fetcher = opts.fetcher ?? fetch;
    const now = opts.now ?? Date.now;
    const full = opts.full === true;
    const parsed = parseKey(key);
    if (!parsed || !keys.tmdb) return null;
    const q = query(parsed.name);
    const hit = await searchHit(q, parsed.tv, keys.tmdb, fetcher);
    const fetchedAt = Math.floor(now());
    if (!hit) {
        return { key, found: false, fetchedAt, payload: { found: false } };
    }
    if (!full) {
        return {
            key,
            found: true,
            fetchedAt,
            payload: extractPayload({ hit, details: null, ratings: null, tv: parsed.tv, fetchedAt, askedScores: false }),
        };
    }
    const [details, ratings] = await Promise.all([
        loadDetails(hit.id, parsed.tv, keys.tmdb, fetcher),
        keys.mdblist ? loadRatings(hit.id, parsed.tv, keys.mdblist, fetcher) : Promise.resolve(null),
    ]);
    return {
        key,
        found: true,
        fetchedAt,
        payload: extractPayload({
            hit,
            details,
            ratings,
            tv: parsed.tv,
            fetchedAt,
            askedScores: Boolean(keys.mdblist),
        }),
    };
}

/**
 * Completes an existing found row in one pass: details and/or MDBList only for what's still missing, in parallel.
 */
export async function enrichIncomplete(row, keys, opts = {}) {
    const fetcher = opts.fetcher ?? fetch;
    const now = opts.now ?? Date.now;
    if (!row?.found || !keys.tmdb) return null;
    const payload = row.payload ?? row;
    const tmdbId = payload.tmdbId;
    if (!tmdbId || tmdbId <= 0) return null;
    const needDetails = !hasDetails(payload);
    const needScores = Boolean(keys.mdblist) && !hasAskedScores(payload);
    if (!needDetails && !needScores) return null;
    const parsed = parseKey(row.key);
    if (!parsed) return null;
    const [details, ratings] = await Promise.all([
        needDetails ? loadDetails(tmdbId, parsed.tv, keys.tmdb, fetcher) : Promise.resolve(null),
        needScores ? loadRatings(tmdbId, parsed.tv, keys.mdblist, fetcher) : Promise.resolve(null),
    ]);
    if (needDetails && !details && !needScores) return null;
    const fetchedAt = Math.floor(now());
    const hit = {
        id: tmdbId,
        title: payload.title,
        name: payload.title,
        overview: payload.overview,
        vote_average: payload.rating,
        vote_count: payload.rating != null ? 100 : 0,
        poster_path: null,
        backdrop_path: null,
        genre_ids: payload.genreIds ?? [],
        release_date: payload.year ? `${payload.year}-01-01` : null,
        first_air_date: payload.year ? `${payload.year}-01-01` : null,
    };
    const extracted = extractPayload({
        hit,
        details: needDetails ? details : null,
        ratings: needScores ? ratings : null,
        tv: parsed.tv,
        fetchedAt,
        askedScores: needScores || hasAskedScores(payload),
    });
    return {
        key: row.key,
        found: true,
        fetchedAt: Math.max(row.fetchedAt ?? fetchedAt, fetchedAt),
        payload: {
            ...extracted,
            title: payload.title || extracted.title,
            year: payload.year ?? extracted.year,
            overview: payload.overview ?? extracted.overview,
            rating: payload.rating ?? extracted.rating,
            poster: payload.poster ?? extracted.poster,
            backdrop: payload.backdrop ?? extracted.backdrop,
            genres: needDetails && extracted.genres.length ? extracted.genres : payload.genres?.length ? payload.genres : extracted.genres,
            genreIds: extracted.genreIds?.length ? extracted.genreIds : (payload.genreIds ?? []),
            cast: needDetails && extracted.cast.length ? extracted.cast : payload.cast?.length ? payload.cast : extracted.cast,
            runtime: (needDetails ? extracted.runtime : null) ?? payload.runtime ?? extracted.runtime,
            trailer: (needDetails ? extracted.trailer : null) ?? payload.trailer ?? extracted.trailer,
            logo: (needDetails ? extracted.logo : null) ?? payload.logo ?? extracted.logo,
            certification: (needDetails ? extracted.certification : null) ?? payload.certification ?? extracted.certification,
            tomatoMeter: needScores ? extracted.tomatoMeter : (payload.tomatoMeter ?? extracted.tomatoMeter),
            popcornMeter: needScores ? extracted.popcornMeter : (payload.popcornMeter ?? extracted.popcornMeter),
            imdbRating: needScores ? extracted.imdbRating : (payload.imdbRating ?? extracted.imdbRating),
            imdbVotes: needScores ? extracted.imdbVotes : (payload.imdbVotes ?? extracted.imdbVotes),
            scoresFetchedAt: needScores ? fetchedAt : (payload.scoresFetchedAt ?? extracted.scoresFetchedAt),
        },
    };
}

async function searchHit(q, tv, key, fetcher) {
    const res = await fetcher(searchUrl(q, tv, key), { headers: tmdbHeaders(key) });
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
    return hit?.id ? hit : null;
}

async function loadDetails(tmdbId, tv, key, fetcher) {
    try {
        const res = await fetcher(detailsUrl(tmdbId, tv, key), { headers: tmdbHeaders(key) });
        if (res.status === 429) {
            const err = new Error("TMDB rate limited");
            err.status = 429;
            throw err;
        }
        if (!res.ok) return null;
        return await res.json();
    } catch (e) {
        if (e?.status === 429) throw e;
        return null;
    }
}

async function loadRatings(tmdbId, tv, key, fetcher) {
    try {
        const res = await fetcher(mdblistUrl(tmdbId, tv, key), { headers: { Accept: "application/json" } });
        if (!res.ok) return [];
        const body = await res.json();
        return body?.ratings ?? [];
    } catch {
        return [];
    }
}

/**
 * Picks which keys to fill this request (bounded).
 * - miss: not in cache
 * - incomplete: found but missing details and/or scores (only when opts say so)
 */
export function keysToFill(requested, known, opts = {}) {
    const limit = opts.limit ?? MAX_FILL_PER_LOOKUP;
    const fillIncomplete = opts.fillIncomplete === true;
    const fillScores = opts.fillScores === true;
    const out = [];
    for (const key of requested) {
        if (out.length >= limit) break;
        const row = known.get(key);
        if (!row) {
            out.push({ key, kind: "miss" });
            continue;
        }
        if (!fillIncomplete || !row.found || !(row.tmdbId > 0)) continue;
        const needDetails = !hasDetails(row);
        const needScores = fillScores && !hasAskedScores(row);
        if (needDetails || needScores) out.push({ key, kind: "incomplete", row });
    }
    return out;
}
