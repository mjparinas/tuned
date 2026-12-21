// D1 store for the shared sports schedules, scores and badges cache.
import { query, time, transaction } from "./db.mjs";
import { publicRow } from "./sportsdb-cache.mjs";

let ready = null;
function ensure() {
    ready ??= query(
        `CREATE TABLE IF NOT EXISTS sportsdb_cache (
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
 * Looks up [keys] in the shared cache. Returns one object per known key.
 */
export async function lookupRows(keys) {
    if (!keys.length) return [];
    await ensure();
    const rows = await query(
        `SELECT cache_key, found, payload, fetched_at FROM sportsdb_cache WHERE cache_key IN (SELECT value FROM json_each($1))`,
        [keys],
    );
    return rows.map((r) => {
        const payload = typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload;
        return publicRow(r.cache_key, Boolean(r.found), time(r.fetched_at), payload);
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
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (cache_key) DO UPDATE
         SET found = excluded.found, payload = excluded.payload, fetched_at = excluded.fetched_at
         WHERE sportsdb_cache.fetched_at < excluded.fetched_at`,
        [row.key, row.found, JSON.stringify(row.payload), new Date(row.fetchedAt).toISOString()],
    ]);
    for (let i = 0; i < statements.length; i += 50) await transaction(statements.slice(i, i + 50));
    return rows.length;
}
