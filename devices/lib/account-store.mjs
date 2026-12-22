// Where accounts live in D1 (schema.sql). Everything that reads or writes the tables is here, so the
// endpoints stay short and the rules in accounts.mjs stay free of SQL.
import { EXPIRY_DAYS, BACKUP_VERSIONS, sha } from "./accounts.mjs";
import { dropAccountBlobs, dropBlob, getBlob, putBlob } from "./blobs.mjs";
import { NOW, query, sinceDays, time, transaction } from "./db.mjs";

/**
 * The account for a Google or Apple sign-in, made the first time. `provider` is `google` or `apple`. A later Apple
 * sign-in may omit the name (Apple only sends it once); empty email/name leave the stored values alone. When the
 * email already belongs to an account (same person signing in with the other provider), the new identity is joined
 * to that account instead of making a second one.
 */
export async function accountFor({ provider, subject, email, name }) {
    if (provider !== "google" && provider !== "apple") return null;
    const mail = typeof email === "string" ? email : "";
    const label = typeof name === "string" ? name.slice(0, 100) : "";
    const found = await query(
        `UPDATE accounts SET
            email = CASE WHEN $3 <> '' THEN $3 ELSE email END,
            name = CASE WHEN $4 <> '' THEN $4 ELSE name END
         FROM identities i
         WHERE i.provider = $1 AND i.subject = $2 AND i.account_id = accounts.id
         RETURNING accounts.id`,
        [provider, subject, mail, label],
    );
    if (found.length) return found[0].id;
    const id = crypto.randomUUID();
    await transaction([
        [
            `INSERT INTO accounts (id, email, name)
             SELECT $5, $3, $4
             WHERE $3 <> ''
               AND NOT EXISTS (SELECT 1 FROM identities WHERE provider = $1 AND subject = $2)
               AND NOT EXISTS (SELECT 1 FROM accounts WHERE lower(email) = lower($3))`,
            [provider, subject, mail, label, id],
        ],
        [
            `INSERT INTO identities (provider, subject, account_id)
             SELECT $1, $2, COALESCE(
                 (SELECT account_id FROM identities WHERE provider = $1 AND subject = $2),
                 (SELECT id FROM accounts WHERE $3 <> '' AND lower(email) = lower($3) ORDER BY created_at ASC LIMIT 1)
             )
             WHERE COALESCE(
                 (SELECT account_id FROM identities WHERE provider = $1 AND subject = $2),
                 (SELECT id FROM accounts WHERE $3 <> '' AND lower(email) = lower($3) ORDER BY created_at ASC LIMIT 1)
             ) IS NOT NULL
             ON CONFLICT DO NOTHING`,
            [provider, subject, mail],
        ],
        [
            `UPDATE accounts SET
                email = CASE WHEN $3 <> '' THEN $3 ELSE email END,
                name = CASE WHEN $4 <> '' THEN $4 ELSE name END
             FROM identities i
             WHERE i.provider = $1 AND i.subject = $2 AND i.account_id = accounts.id
             RETURNING accounts.id`,
            [provider, subject, mail, label],
        ],
    ]);
    const again = await query(`SELECT account_id AS id FROM identities WHERE provider = $1 AND subject = $2`, [provider, subject]);
    return again[0]?.id ?? null;
}

/** Signs a device in to an account: a new token, replacing any the same device had. Returns the token. */
export async function signInDevice(account, { device, kind, build, name }, token) {
    await query(
        `INSERT INTO devices (id, account_id, device_hash, token_hash, name, kind, build)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (account_id, device_hash)
         DO UPDATE SET token_hash = $4, name = $5, kind = $6, build = $7, last_seen = ${NOW}`,
        [crypto.randomUUID(), account, device, sha(token), name, kind, build],
    );
}

/** The device a token belongs to, marked as used now; null for a token that was signed out or removed. */
export async function deviceFor(token) {
    const rows = await query(
        `UPDATE devices SET last_seen = ${NOW} WHERE token_hash = $1
         RETURNING id, account_id AS account, name, kind, build, seated`,
        [sha(token)],
    );
    return rows[0] ?? null;
}

export async function account(id) {
    const rows = await query(`SELECT id, email, name, stripe_customer AS "stripeCustomer" FROM accounts WHERE id = $1`, [id]);
    return rows[0] ?? null;
}

export async function entitlements(accountId) {
    const rows = await query(
        `SELECT source, ref, product, quantity, status, expires_at, checked_at FROM entitlements WHERE account_id = $1`,
        [accountId],
    );
    return rows.map((r) => ({ ...r, expiresAt: time(r.expires_at), checkedAt: time(r.checked_at) }));
}

export async function devices(accountId) {
    const rows = await query(`SELECT id, name, kind, build, seated, last_seen FROM devices WHERE account_id = $1 ORDER BY last_seen DESC`, [
        accountId,
    ]);
    return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, build: r.build, seated: r.seated, lastSeen: time(r.last_seen) }));
}

/**
 * Gives `deviceId` a seat if it has one or one is free under `limit`. D1 runs one write at a time on the database,
 * so two devices asking at once can't both take the last seat. True when the device holds a seat after.
 */
export async function takeSeat(accountId, deviceId, limit) {
    const rows = await query(
        `UPDATE devices SET seated = 1 WHERE id = $2 AND account_id = $1 AND (
            (seated AND last_seen > ${sinceDays(EXPIRY_DAYS)})
            OR (SELECT count(*) FROM devices o WHERE o.account_id = $1 AND o.id <> $2 AND o.seated
                AND o.last_seen > ${sinceDays(EXPIRY_DAYS)}) < $3)
         RETURNING id`,
        [accountId, deviceId, limit],
    );
    return rows.length > 0;
}

export async function releaseSeat(accountId, deviceId) {
    await query(`UPDATE devices SET seated = 0 WHERE id = $2 AND account_id = $1`, [accountId, deviceId]);
}

/** Removes a device from the account, which signs it out (its token stops working). */
export async function removeDevice(accountId, deviceId) {
    const rows = await query(`DELETE FROM devices WHERE id = $2 AND account_id = $1 RETURNING id`, [accountId, deviceId]);
    return rows.length > 0;
}

export async function renameDevice(accountId, deviceId, name) {
    await query(`UPDATE devices SET name = $3 WHERE id = $2 AND account_id = $1`, [accountId, deviceId, name]);
}

let trialColumnReady = null;
function ensureTrialColumn() {
    trialColumnReady ??= query(`ALTER TABLE entitlements ADD COLUMN trial_ends_at TEXT`).catch((e) => {
        trialColumnReady = null;
        if (!/duplicate column|already exists/i.test(String(e?.message ?? e))) throw e;
    });
    return trialColumnReady;
}

/** One purchase row before it changes, for retention emails and similar. */
export async function entitlement(source, ref) {
    await ensureTrialColumn();
    const rows = await query(`SELECT product, status, expires_at, trial_ends_at FROM entitlements WHERE source = $1 AND ref = $2`, [
        source,
        ref,
    ]);
    const r = rows[0];
    if (!r) return null;
    return {
        product: r.product,
        status: r.status,
        expiresAt: time(r.expires_at),
        trialEndsAt: time(r.trial_ends_at),
    };
}

/** Saves an entitlement from Play or Stripe, keyed by its source and ref, so a repeated event changes nothing. */
export async function saveEntitlement({ source, ref, account: accountId, product, quantity, status, expiresAt, trialEndsAt = null }) {
    await ensureTrialColumn();
    await query(
        `INSERT INTO entitlements (source, ref, account_id, product, quantity, status, expires_at, trial_ends_at, checked_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${NOW})
         ON CONFLICT (source, ref) DO UPDATE SET quantity = $5, status = $6, expires_at = $7, trial_ends_at = $8, checked_at = ${NOW}`,
        [
            source,
            ref,
            accountId,
            product,
            quantity,
            status,
            expiresAt == null ? null : new Date(expiresAt).toISOString(),
            trialEndsAt == null ? null : new Date(trialEndsAt).toISOString(),
        ],
    );
}

export async function markRefunded(source, ref) {
    await query(`UPDATE entitlements SET status = 'refunded', checked_at = ${NOW} WHERE source = $1 AND ref = $2`, [source, ref]);
}

export async function setStripeCustomer(accountId, customer) {
    await query(`UPDATE accounts SET stripe_customer = $2 WHERE id = $1 AND stripe_customer IS NULL`, [accountId, customer]);
}

/** Notes a Stripe event as applied, for support. */
export async function recordEvent(eventId) {
    await query(`INSERT INTO webhook_events (id) VALUES ($1) ON CONFLICT DO NOTHING`, [eventId]);
}

/** The newest backup's details, without its contents. */
export async function backupInfo(accountId) {
    const rows = await query(`SELECT version, size, device_name, saved_at FROM backups WHERE account_id = $1 ORDER BY version DESC`, [
        accountId,
    ]);
    return rows.map((r) => ({ version: r.version, size: r.size, device: r.device_name, savedAt: time(r.saved_at) }));
}

/** One version of the backup (the newest when `version` is null), with its contents. */
export async function backup(accountId, version) {
    const rows = await query(
        version == null
            ? // Walk newest first: a concurrent save can leave a version row whose R2 object was deleted (below).
              `SELECT version, data, saved_at FROM backups WHERE account_id = $1 ORDER BY version DESC`
            : `SELECT version, data, saved_at FROM backups WHERE account_id = $1 AND version = $2`,
        version == null ? [accountId] : [accountId, version],
    );
    for (const row of rows) {
        const data = await getBlob(row.data);
        if (data != null) return { version: row.version, data, savedAt: time(row.saved_at) };
    }
    return null;
}

/**
 * R2 key parts for one backup attempt. The version alone is not enough: two devices that both aim for the same next
 * version would write the same key, and the loser used to `dropBlob` that key after a failed insert — wiping the
 * winner's bytes while D1 still pointed at them (2026-12-21).
 */
export const backupBlobParts = (accountId, version) => [accountId, `${Number(version)}-${crypto.randomUUID()}`];

/**
 * Saves a new version on top of `base`, only if `base` is still the newest (0 when there is none), so two devices
 * can't overwrite each other unseen; keeps the last few versions. The new version, or null when `base` is stale.
 */
export async function saveBackup(accountId, base, data, size, deviceName) {
    const next = Number(base) + 1;
    const stored = await putBlob("backups", backupBlobParts(accountId, next), data);
    const saved = await query(
        `INSERT INTO backups (account_id, version, data, size, device_name)
         SELECT $1, $2 + 1, $3, $4, $5
         WHERE COALESCE((SELECT max(version) FROM backups WHERE account_id = $1), 0) = $2
         RETURNING version`,
        [accountId, base, stored, size, deviceName],
    );
    if (!saved.length) {
        await dropBlob(stored);
        return null;
    }
    const stale = await query(
        `SELECT version, data FROM backups WHERE account_id = $1
         AND version <= (SELECT max(version) FROM backups WHERE account_id = $1) - $2`,
        [accountId, BACKUP_VERSIONS],
    );
    for (const row of stale) await dropBlob(row.data);
    await query(
        `DELETE FROM backups WHERE account_id = $1
         AND version <= (SELECT max(version) FROM backups WHERE account_id = $1) - $2`,
        [accountId, BACKUP_VERSIONS],
    );
    return saved[0].version;
}

export async function deleteBackups(accountId) {
    const rows = await query(`SELECT data FROM backups WHERE account_id = $1`, [accountId]);
    for (const row of rows) await dropBlob(row.data);
    await query(`DELETE FROM backups WHERE account_id = $1`, [accountId]);
    await dropAccountBlobs("backups", accountId);
    // The channel lists the app shares come from the same playlists, so they go with the backup.
    await ensureChannelLists();
    const lists = await query(`SELECT data FROM channel_lists WHERE account_id = $1`, [accountId]);
    for (const row of lists) await dropBlob(row.data);
    await query(`DELETE FROM channel_lists WHERE account_id = $1`, [accountId]);
    await dropAccountBlobs("channel_lists", accountId);
    // VOD catalogs too (movies and show cards).
    const { deleteCatalogs } = await import("./catalog-store.mjs");
    await deleteCatalogs(accountId);
}

// The channel lists' table, made the first time it's needed, so the website works before schema.sql is run again.
let channelListsReady = null;
function ensureChannelLists() {
    channelListsReady ??= query(
        `CREATE TABLE IF NOT EXISTS channel_lists (
            account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            playlist_id TEXT NOT NULL,
            data TEXT NOT NULL,
            size INTEGER NOT NULL,
            channels INTEGER NOT NULL,
            device_name TEXT NOT NULL,
            saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
            PRIMARY KEY (account_id, playlist_id)
        )`,
    ).catch((e) => {
        channelListsReady = null;
        throw e;
    });
    return channelListsReady;
}

/**
 * Saves a playlist's channel list from the app (docs/decisions/web.md › The app's copy), replacing that playlist's last
 * one, and keeps only the account's `keep` newest playlists.
 */
export async function saveChannelList(accountId, playlistId, data, size, channels, deviceName, keep) {
    await ensureChannelLists();
    const stored = await putBlob("channel_lists", [accountId, playlistId], data);
    await query(
        `INSERT INTO channel_lists (account_id, playlist_id, data, size, channels, device_name, saved_at)
         VALUES ($1, $2, $3, $4, $5, $6, ${NOW})
         ON CONFLICT (account_id, playlist_id) DO UPDATE
         SET data = excluded.data, size = excluded.size, channels = excluded.channels,
             device_name = excluded.device_name, saved_at = excluded.saved_at`,
        [accountId, playlistId, stored, size, channels, deviceName],
    );
    const stale = await query(
        `SELECT playlist_id, data FROM channel_lists WHERE account_id = $1 AND playlist_id NOT IN
         (SELECT playlist_id FROM channel_lists WHERE account_id = $1 ORDER BY saved_at DESC LIMIT $2)`,
        [accountId, keep],
    );
    for (const row of stale) {
        await dropBlob(row.data);
        await query(`DELETE FROM channel_lists WHERE account_id = $1 AND playlist_id = $2`, [accountId, row.playlist_id]);
    }
}

/** A playlist's channel list from the app (gzipped JSON in base64), with when and where it was saved, or null. */
export async function channelList(accountId, playlistId) {
    await ensureChannelLists();
    const rows = await query(`SELECT data, channels, device_name, saved_at FROM channel_lists WHERE account_id = $1 AND playlist_id = $2`, [
        accountId,
        playlistId,
    ]);
    const r = rows[0];
    if (!r) return null;
    const data = await getBlob(r.data);
    return data == null ? null : { data, channels: r.channels, device: r.device_name, savedAt: time(r.saved_at) };
}

/** Deletes the account and, through the foreign keys, its devices, entitlements, backups and channel lists. */
export async function deleteAccount(accountId) {
    await deleteBackups(accountId);
    await query(`DELETE FROM accounts WHERE id = $1`, [accountId]);
}
