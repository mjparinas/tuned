// D1 + R2 store for VOD catalog copies (lib/catalog-lists.mjs, docs/decisions/playlist.md).
import { dropAccountBlobs, dropBlob, getBlob, putBlob } from "./blobs.mjs";
import { NOW, query, time } from "./db.mjs";

let ready = null;
function ensure() {
    ready ??= query(
        `CREATE TABLE IF NOT EXISTS vod_lists (
            account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            playlist_id TEXT NOT NULL,
            part TEXT NOT NULL DEFAULT 'all',
            data TEXT NOT NULL,
            size INTEGER NOT NULL,
            movies INTEGER NOT NULL,
            shows INTEGER NOT NULL,
            device_name TEXT NOT NULL,
            saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
            PRIMARY KEY (account_id, playlist_id, part)
        )`,
    ).catch((e) => {
        ready = null;
        throw e;
    });
    return ready;
}

/**
 * Saves one part of a playlist's VOD catalog, and keeps only the account's `keep` newest playlists
 * (all parts of older playlists go).
 */
export async function saveCatalog(accountId, playlistId, part, data, size, movies, shows, deviceName, keep) {
    await ensure();
    const stored = await putBlob("vod_lists", [accountId, playlistId, part], data);
    await query(
        `INSERT INTO vod_lists (account_id, playlist_id, part, data, size, movies, shows, device_name, saved_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${NOW})
         ON CONFLICT (account_id, playlist_id, part) DO UPDATE
         SET data = excluded.data, size = excluded.size, movies = excluded.movies, shows = excluded.shows,
             device_name = excluded.device_name, saved_at = excluded.saved_at`,
        [accountId, playlistId, part, stored, size, movies, shows, deviceName],
    );
    const keepers = await query(
        `SELECT playlist_id FROM vod_lists WHERE account_id = $1
         GROUP BY playlist_id ORDER BY MAX(saved_at) DESC LIMIT $2`,
        [accountId, keep],
    );
    const keepIds = new Set(keepers.map((r) => r.playlist_id));
    const stale = await query(`SELECT playlist_id, part, data FROM vod_lists WHERE account_id = $1`, [accountId]);
    for (const row of stale) {
        if (keepIds.has(row.playlist_id)) continue;
        await dropBlob(row.data);
        await query(`DELETE FROM vod_lists WHERE account_id = $1 AND playlist_id = $2 AND part = $3`, [
            accountId,
            row.playlist_id,
            row.part,
        ]);
    }
}

async function withData(row) {
    const data = await getBlob(row.data);
    return data == null ? null : data;
}

/** One part of a playlist's catalog, or null. */
export async function catalogList(accountId, playlistId, part) {
    await ensure();
    const rows = await query(
        `SELECT data, movies, shows, device_name, saved_at FROM vod_lists
         WHERE account_id = $1 AND playlist_id = $2 AND part = $3`,
        [accountId, playlistId, part],
    );
    const r = rows[0];
    if (!r) return null;
    const data = await withData(r);
    return data == null ? null : { data, movies: r.movies, shows: r.shows, device: r.device_name, savedAt: time(r.saved_at) };
}

/** Every part for a playlist (for a device that needs movies + shows after a shard). */
export async function catalogParts(accountId, playlistId) {
    await ensure();
    const rows = await query(
        `SELECT part, data, movies, shows, device_name, saved_at FROM vod_lists
         WHERE account_id = $1 AND playlist_id = $2 ORDER BY part`,
        [accountId, playlistId],
    );
    const out = [];
    for (const r of rows) {
        const data = await withData(r);
        if (data == null) continue;
        out.push({
            part: r.part,
            data,
            movies: r.movies,
            shows: r.shows,
            device: r.device_name,
            savedAt: time(r.saved_at),
        });
    }
    return out;
}

export async function deleteCatalogs(accountId) {
    await ensure();
    const rows = await query(`SELECT data FROM vod_lists WHERE account_id = $1`, [accountId]);
    for (const row of rows) await dropBlob(row.data);
    await query(`DELETE FROM vod_lists WHERE account_id = $1`, [accountId]);
    await dropAccountBlobs("vod_lists", accountId);
}
