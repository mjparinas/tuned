-- Tuned accounts (docs/decisions/accounts.md). Apply to D1 with
-- `npx wrangler d1 execute tuned --remote --file schema.sql`. Safe to run again.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    stripe_customer TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- A Google or Apple account signing in. `provider` is `google` or `apple`; `subject` is that provider's id for the
-- person, which never changes, unlike the email. The same email on both providers joins to one Tuned account.
CREATE TABLE IF NOT EXISTS identities (
    provider TEXT NOT NULL,
    subject TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    PRIMARY KEY (provider, subject)
);

-- A phone, tablet or TV signed in to the account. Only hashes of its Android id and its token are kept.
CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    device_hash TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    build TEXT NOT NULL,
    seated INTEGER NOT NULL DEFAULT 0,
    first_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (account_id, device_hash)
);

-- What the account owns, from Play or Stripe. `ref` is a hash of the Play token, or Stripe's payment or subscription id.
CREATE TABLE IF NOT EXISTS entitlements (
    source TEXT NOT NULL,
    ref TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    product TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL,
    expires_at TEXT,
    trial_ends_at TEXT,
    checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (source, ref)
);
CREATE INDEX IF NOT EXISTS entitlements_account ON entitlements (account_id);

-- The backup: the app's sync copy as gzipped JSON in base64. Contents live in R2 (`r2:backups/...`); `data` is that key.
CREATE TABLE IF NOT EXISTS backups (
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    data TEXT NOT NULL,
    size INTEGER NOT NULL,
    device_name TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (account_id, version)
);

-- Stripe events applied, for support (every change is keyed by Stripe's ids, so a repeat changes nothing).
CREATE TABLE IF NOT EXISTS webhook_events (
    id TEXT PRIMARY KEY,
    received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Each playlist's live channels and next 12 hours of guide. Contents live in R2 (`r2:channel_lists/...`).
CREATE TABLE IF NOT EXISTS channel_lists (
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    playlist_id TEXT NOT NULL,
    data TEXT NOT NULL,
    size INTEGER NOT NULL,
    channels INTEGER NOT NULL,
    device_name TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (account_id, playlist_id)
);

-- Shared TMDB / MDBList answers (docs/decisions/player.md): keyed like Room's metadata table (`movie|<name>` /
-- `tv|<name>`). Devices ask here first; Tuned fills misses in one pass when TMDB_API_KEY / MDBLIST_API_KEY are set.
CREATE TABLE IF NOT EXISTS tmdb_cache (
    cache_key TEXT PRIMARY KEY,
    found INTEGER NOT NULL,
    payload TEXT NOT NULL,
    fetched_at TEXT NOT NULL
);

-- Shared TheSportsDB schedules + team badges (docs/decisions/events.md).
CREATE TABLE IF NOT EXISTS sportsdb_cache (
    cache_key TEXT PRIMARY KEY,
    found INTEGER NOT NULL,
    payload TEXT NOT NULL,
    fetched_at TEXT NOT NULL
);

-- Each playlist's movies and show cards. Contents live in R2 (`r2:vod_lists/...`).
CREATE TABLE IF NOT EXISTS vod_lists (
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
);

CREATE TABLE IF NOT EXISTS email_prefs (
    account_id TEXT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
    tips INTEGER NOT NULL DEFAULT 1,
    changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS email_sends (
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (account_id, key)
);

CREATE TABLE IF NOT EXISTS premium_thanks (
    key TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS premium_retention (
    key TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
