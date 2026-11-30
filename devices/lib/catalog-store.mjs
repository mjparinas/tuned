// Postgres store for VOD catalog copies (lib/catalog-lists.mjs, docs/decisions/playlist.md).
import { query, time, transaction } from "./db.mjs";

let ready = null;
function ensure() {
    ready ??= query(
        `CREATE TABLE IF NOT EXISTS vod_lists (
            account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            playlist_id text NOT NULL,
            part text NOT NULL DEFAULT 'all',
            data text NOT NULL,
            size integer NOT NULL,
            movies integer NOT NULL,
            shows integer NOT NULL,
            device_name text NOT NULL,
            saved_at timestamptz NOT NULL DEFAULT now(),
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
    await transaction([
        [
            `INSERT INTO vod_lists (account_id, playlist_id, part, data, size, movies, shows, device_name, saved_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
             ON CONFLICT (account_id, playlist_id, part) DO UPDATE
             SET data = EXCLUDED.data, size = EXCLUDED.size, movies = EXCLUDED.movies, shows = EXCLUDED.shows,
                 device_name = EXCLUDED.device_name, saved_at = EXCLUDED.saved_at`,
            [accountId, playlistId, part, data, size, movies, shows, deviceName],
        ],
        [
            `DELETE FROM vod_lists WHERE account_id = $1 AND playlist_id NOT IN
             (SELECT playlist_id FROM (
                SELECT playlist_id, MAX(saved_at) AS saved_at FROM vod_lists WHERE account_id = $1
                GROUP BY playlist_id ORDER BY saved_at DESC LIMIT $2
             ) newest)`,
            [accountId, keep],
        ],
    ]);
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
    return r
        ? { data: r.data, movies: r.movies, shows: r.shows, device: r.device_name, savedAt: time(r.saved_at) }
        : null;
}

/** Every part for a playlist (for a device that needs movies + shows after a shard). */
export async function catalogParts(accountId, playlistId) {
    await ensure();
    const rows = await query(
        `SELECT part, data, movies, shows, device_name, saved_at FROM vod_lists
         WHERE account_id = $1 AND playlist_id = $2 ORDER BY part`,
        [accountId, playlistId],
    );
    return rows.map((r) => ({
        part: r.part,
        data: r.data,
        movies: r.movies,
        shows: r.shows,
        device: r.device_name,
        savedAt: time(r.saved_at),
    }));
}

export async function deleteCatalogs(accountId) {
    await ensure();
    await query(`DELETE FROM vod_lists WHERE account_id = $1`, [accountId]);
}
