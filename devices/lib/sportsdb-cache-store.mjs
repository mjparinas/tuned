// Postgres store for the shared sports schedules, scores and badges cache.
import { query, time, transaction } from "./db.mjs";
import { publicRow } from "./sportsdb-cache.mjs";

let ready = null;
function ensure() {
    ready ??= query(
        `CREATE TABLE IF NOT EXISTS sportsdb_cache (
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
 * Looks up [keys] in the shared cache. Returns one object per known key.
 */
export async function lookupRows(keys) {
    if (!keys.length) return [];
    await ensure();
    const rows = await query(`SELECT cache_key, found, payload, fetched_at FROM sportsdb_cache WHERE cache_key = ANY($1::text[])`, [keys]);
    return rows.map((r) => {
        const payload = typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload;
        return publicRow(r.cache_key, r.found, time(r.fetched_at), payload);
    });
}

/**
 * Upserts [rows]: only writes when missing or the new fetchedAt is newer.
 * Returns how many rows were written.
 */
export async function contributeRows(rows) {
    if (!rows.length) return 0;
    await ensure();
    const statements = rows.map((row) => [
        `INSERT INTO sportsdb_cache (cache_key, found, payload, fetched_at)
         VALUES ($1, $2, $3::jsonb, to_timestamp($4 / 1000.0))
         ON CONFLICT (cache_key) DO UPDATE
         SET found = EXCLUDED.found, payload = EXCLUDED.payload, fetched_at = EXCLUDED.fetched_at
         WHERE sportsdb_cache.fetched_at < EXCLUDED.fetched_at`,
        [row.key, row.found, JSON.stringify(row.payload), row.fetchedAt],
    ]);
    await transaction(statements);
    return rows.length;
}
