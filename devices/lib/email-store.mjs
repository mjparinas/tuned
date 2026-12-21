// What the daily emails keep (docs/decisions/emails.md): whether an account wants them, and which ones it has had.
// Nothing about what anyone watches. The tables are made the first time they're needed (as channel_lists is), so the
// emails work before schema.sql is run again; deleting an account deletes both.
import { NOW, query } from "./db.mjs";

let ready = null;
function ensure() {
    ready ??= query(
        `CREATE TABLE IF NOT EXISTS email_prefs (
            account_id TEXT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
            tips INTEGER NOT NULL DEFAULT 1,
            changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        )`,
    )
        .then(() =>
            query(
                `CREATE TABLE IF NOT EXISTS email_sends (
                    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
                    key TEXT NOT NULL,
                    sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                    PRIMARY KEY (account_id, key)
                )`,
            ),
        )
        .catch((e) => {
            ready = null;
            throw e;
        });
    return ready;
}

/**
 * Accounts that may be due an email: made since `since`, not unsubscribed, fewer than `total` sends, and nothing sent
 * in the last `gapMs`. Each with its sends, whether it has Premium (any live Premium entitlement), and its builds.
 */
export async function candidates({ since, total, gapMs, now = Date.now(), limit = 500 }) {
    await ensure();
    const rows = await query(
        `SELECT a.id, a.email, a.created_at
         FROM accounts a
         LEFT JOIN email_prefs p ON p.account_id = a.id
         WHERE a.created_at >= $1 AND a.email <> '' AND COALESCE(p.tips, 1)
           AND (SELECT count(*) FROM email_sends s WHERE s.account_id = a.id) < $2
           AND NOT EXISTS (SELECT 1 FROM email_sends s WHERE s.account_id = a.id AND s.sent_at > $3)
         ORDER BY a.created_at
         LIMIT $4`,
        [new Date(since).toISOString(), total, new Date(now - gapMs).toISOString(), limit],
    );
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [sends, premium, builds] = await Promise.all([
        query(`SELECT account_id, key, sent_at FROM email_sends WHERE account_id IN (SELECT value FROM json_each($1))`, [ids]),
        query(
            `SELECT DISTINCT account_id FROM entitlements
             WHERE account_id IN (SELECT value FROM json_each($1)) AND status = 'active'
               AND product IN ('premium_yearly', 'premium_lifetime') AND (expires_at IS NULL OR expires_at > $2)`,
            [ids, new Date(now).toISOString()],
        ),
        query(`SELECT DISTINCT account_id, build FROM devices WHERE account_id IN (SELECT value FROM json_each($1))`, [ids]),
    ]);
    const sentBy = new Map();
    for (const s of sends) {
        const list = sentBy.get(s.account_id) ?? [];
        list.push({ key: s.key, at: new Date(s.sent_at).getTime() });
        sentBy.set(s.account_id, list);
    }
    const premiumIds = new Set(premium.map((p) => p.account_id));
    const buildsBy = new Map();
    for (const b of builds) {
        const list = buildsBy.get(b.account_id) ?? [];
        if (b.build) list.push(b.build);
        buildsBy.set(b.account_id, list);
    }
    return rows.map((r) => ({
        id: r.id,
        email: r.email,
        createdAt: new Date(r.created_at).getTime(),
        sent: sentBy.get(r.id) ?? [],
        premium: premiumIds.has(r.id),
        builds: buildsBy.get(r.id) ?? [],
    }));
}

/** Records what went out, so a second run never sends it again. */
export async function recordSends(list) {
    if (!list.length) return;
    await ensure();
    for (const s of list) {
        await query(`INSERT INTO email_sends (account_id, key) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [s.account, s.key]);
    }
}

/** Whether the account gets the daily emails (on unless turned off). */
export async function tipsOn(accountId) {
    await ensure();
    const rows = await query(`SELECT tips FROM email_prefs WHERE account_id = $1`, [accountId]);
    return rows[0]?.tips ?? true;
}

export async function setTips(accountId, on) {
    await ensure();
    await query(
        `INSERT INTO email_prefs (account_id, tips) VALUES ($1, $2)
         ON CONFLICT (account_id) DO UPDATE SET tips = $2, changed_at = ${NOW}`,
        [accountId, on],
    );
}

// ---- The Premium thank-you (lib/premium-thanks.mjs) ---------------------------------------------------------------
// Its own table, not email_sends, so a thank-you never counts as a day of the series or delays the next one.

let thanksReady = null;
function ensureThanks() {
    thanksReady ??= query(
        `CREATE TABLE IF NOT EXISTS premium_thanks (
            key TEXT PRIMARY KEY,
            account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        )`,
    ).catch((e) => {
        thanksReady = null;
        throw e;
    });
    return thanksReady;
}

/** What sendThanks needs from the database. */
export const thanksStore = {
    /** When the entitlement was first saved (ms), or null. */
    async createdAt(source, ref) {
        const rows = await query(`SELECT created_at FROM entitlements WHERE source = $1 AND ref = $2`, [source, ref]);
        return rows[0] ? new Date(rows[0].created_at).getTime() : null;
    },
    async email(accountId) {
        const rows = await query(`SELECT email FROM accounts WHERE id = $1`, [accountId]);
        return rows[0]?.email || null;
    },
    /** Inserts the sent marker; true only for the call that made it. */
    async claim(accountId, key) {
        await ensureThanks();
        const rows = await query(`INSERT INTO premium_thanks (key, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING key`, [
            key,
            accountId,
        ]);
        return rows.length === 1;
    },
    async release(accountId, key) {
        await ensureThanks();
        await query(`DELETE FROM premium_thanks WHERE key = $1 AND account_id = $2`, [key, accountId]);
    },
};

// ---- Premium retention (lib/premium-retention.mjs) --------------------------------------------------------------

let retentionReady = null;
function ensureRetention() {
    retentionReady ??= query(
        `CREATE TABLE IF NOT EXISTS premium_retention (
            key TEXT PRIMARY KEY,
            account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        )`,
    )
        .then(() =>
            query(`ALTER TABLE entitlements ADD COLUMN trial_ends_at TEXT`).catch((e) => {
                if (!/duplicate column|already exists/i.test(String(e?.message ?? e))) throw e;
            }),
        )
        .catch((e) => {
            retentionReady = null;
            throw e;
        });
    return retentionReady;
}

export const retentionStore = {
    async email(accountId) {
        const rows = await query(`SELECT email FROM accounts WHERE id = $1`, [accountId]);
        return rows[0]?.email || null;
    },
    async name(accountId) {
        const rows = await query(`SELECT name FROM accounts WHERE id = $1`, [accountId]);
        return rows[0]?.name || null;
    },
    async claim(accountId, key) {
        await ensureRetention();
        const rows = await query(`INSERT INTO premium_retention (key, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING key`, [
            key,
            accountId,
        ]);
        return rows.length === 1;
    },
    async release(accountId, key) {
        await ensureRetention();
        await query(`DELETE FROM premium_retention WHERE key = $1 AND account_id = $2`, [key, accountId]);
    },
    async hasOtherLivePremium(accountId, source, ref, now = Date.now()) {
        await ensureRetention();
        const rows = await query(
            `SELECT 1 FROM entitlements e
             WHERE e.account_id = $1 AND NOT (e.source = $2 AND e.ref = $3)
               AND e.status = 'active'
               AND e.product IN ('premium_yearly', 'premium_lifetime')
               AND (e.expires_at IS NULL OR e.expires_at > $4)
             LIMIT 1`,
            [accountId, source, ref, new Date(now).toISOString()],
        );
        return rows.length > 0;
    },
    /** Stripe yearly trials in the two-day notice window that haven't been emailed yet. */
    async trialsInNoticeWindow(now = Date.now(), limit = 100) {
        await ensureRetention();
        const hi = new Date(now + 2 * 86_400_000).toISOString();
        const lo = new Date(now + 86_400_000).toISOString();
        const rows = await query(
            `SELECT e.source, e.ref, e.account_id AS account, e.product, e.status, e.expires_at, e.trial_ends_at, a.email
             FROM entitlements e
             JOIN accounts a ON a.id = e.account_id
             WHERE e.source = 'stripe' AND e.product = 'premium_yearly' AND e.status = 'active'
               AND e.trial_ends_at IS NOT NULL AND e.trial_ends_at > $1 AND e.trial_ends_at <= $2
               AND a.email <> ''
             ORDER BY e.trial_ends_at
             LIMIT $3`,
            [lo, hi, limit],
        );
        return rows.map((r) => ({
            source: r.source,
            ref: r.ref,
            account: r.account,
            product: r.product,
            status: r.status,
            expiresAt: r.expires_at ? new Date(r.expires_at).getTime() : null,
            trialEndsAt: r.trial_ends_at ? new Date(r.trial_ends_at).getTime() : null,
            email: r.email,
        }));
    },
};
