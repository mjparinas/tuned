// D1 store for the shared TMDB metadata cache (lib/tmdb-cache.mjs, docs/decisions/player.md).
import { query, time, transaction } from "./db.mjs";
import { publicRow } from "./tmdb-cache.mjs";

let ready = null;
function ensure() {
    ready ??= query(
        `CREATE TABLE IF NOT EXISTS tmdb_cache (
            cache_key TEXT PRIMARY KEY,
            found INTEGER NOT NULL,
            payload TEXT NOT NULL,
            fetched_at TEXT NOT NULL
        )`,
    ).catch((e) => {
        ready = null;
        throw e;
    });
    return ready;
}

/**
 * Looks up [keys] in the shared cache. Returns one object per known key:
 * `{ key, found, fetchedAt, ...payload fields for found rows }`.
 */
export async function lookupRows(keys) {
    if (!keys.length) return [];
    await ensure();
    const rows = await query(
        `SELECT cache_key, found, payload, fetched_at FROM tmdb_cache WHERE cache_key IN (SELECT value FROM json_each($1))`,
        [keys],
    );
    return rows.map((r) => {
        const payload = typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload;
        return publicRow(r.cache_key, Boolean(r.found), time(r.fetched_at), payload);
    });
}

/**
 * Upserts [rows] from readContribute / upstream fill: only writes when missing or the new fetchedAt is newer.
 * A newer summary that omits genres or MDBList scores keeps whatever the cache already had.
 * Returns how many rows were written.
 */
export async function contributeRows(rows) {
    if (!rows.length) return 0;
    await ensure();
    const known = await lookupRows(rows.map((r) => r.key));
    const byKey = new Map(known.map((r) => [r.key, r]));
    const merged = rows.map((row) => mergePreserved(row, byKey.get(row.key)));
    const statements = merged.map((row) => [
        `INSERT INTO tmdb_cache (cache_key, found, payload, fetched_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (cache_key) DO UPDATE
         SET found = excluded.found, payload = excluded.payload, fetched_at = excluded.fetched_at
         WHERE tmdb_cache.fetched_at < excluded.fetched_at
            OR (
                tmdb_cache.found AND excluded.found
                AND COALESCE(json_extract(tmdb_cache.payload, '$.scoresFetchedAt'), 0)
                  < COALESCE(json_extract(excluded.payload, '$.scoresFetchedAt'), 0)
            )`,
        [row.key, row.found, JSON.stringify(row.payload), new Date(row.fetchedAt).toISOString()],
    ]);
    for (let i = 0; i < statements.length; i += 50) await transaction(statements.slice(i, i + 50));
    return rows.length;
}

/** Keeps genres / cast / scores from [old] when [row]'s payload left them empty. */
function mergePreserved(row, old) {
    if (!row.found || !old?.found) return row;
    const payload = { ...row.payload };
    if ((!payload.genreIds || payload.genreIds.length === 0) && old.genreIds?.length) {
        payload.genreIds = old.genreIds;
    }
    if ((!payload.genres || payload.genres.length === 0) && old.genres?.length) {
        payload.genres = old.genres;
    }
    if ((!payload.cast || payload.cast.length === 0) && old.cast?.length) {
        payload.cast = old.cast;
    }
    if (!payload.runtime && old.runtime) payload.runtime = old.runtime;
    if (!payload.trailer && old.trailer) payload.trailer = old.trailer;
    if (!payload.logo && old.logo) payload.logo = old.logo;
    if (!payload.certification && old.certification) payload.certification = old.certification;
    if (payload.scoresFetchedAt == null && old.scoresFetchedAt != null) {
        payload.tomatoMeter = old.tomatoMeter ?? null;
        payload.popcornMeter = old.popcornMeter ?? null;
        payload.imdbRating = old.imdbRating ?? null;
        payload.imdbVotes = old.imdbVotes ?? null;
        payload.scoresFetchedAt = old.scoresFetchedAt;
    }
    return { ...row, payload };
}
