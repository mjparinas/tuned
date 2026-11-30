// Postgres store for the shared TMDB metadata cache (lib/tmdb-cache.mjs, docs/decisions/player.md).
import { query, time, transaction } from "./db.mjs";

let ready = null;
function ensure() {
    ready ??= query(
        `CREATE TABLE IF NOT EXISTS tmdb_cache (
            cache_key text PRIMARY KEY,
            found boolean NOT NULL,
            payload jsonb NOT NULL,
            fetched_at timestamptz NOT NULL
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
        `SELECT cache_key, found, payload, fetched_at FROM tmdb_cache WHERE cache_key = ANY($1::text[])`,
        [keys],
    );
    return rows.map((r) => {
        const payload = typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload;
        const base = { key: r.cache_key, found: r.found, fetchedAt: time(r.fetched_at) };
        if (!r.found) return base;
        return {
            ...base,
            tmdbId: payload.tmdbId,
            title: payload.title,
            year: payload.year ?? null,
            overview: payload.overview ?? null,
            rating: payload.rating ?? null,
            poster: payload.poster ?? null,
            backdrop: payload.backdrop ?? null,
        };
    });
}

/**
 * Upserts [rows] from readContribute: only writes when missing or the new fetchedAt is newer.
 * Returns how many rows were written.
 */
export async function contributeRows(rows) {
    if (!rows.length) return 0;
    await ensure();
    // One statement per row keeps Neon HTTP simple; batches stay under MAX_CONTRIBUTE_ROWS.
    const statements = rows.map((row) => [
        `INSERT INTO tmdb_cache (cache_key, found, payload, fetched_at)
         VALUES ($1, $2, $3::jsonb, to_timestamp($4 / 1000.0))
         ON CONFLICT (cache_key) DO UPDATE
         SET found = EXCLUDED.found, payload = EXCLUDED.payload, fetched_at = EXCLUDED.fetched_at
         WHERE tmdb_cache.fetched_at < EXCLUDED.fetched_at`,
        [row.key, row.found, JSON.stringify(row.payload), row.fetchedAt],
    ]);
    await transaction(statements);
    return rows.length;
}
