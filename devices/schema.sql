-- Tuned accounts (docs/decisions/accounts.md). Run once in the Neon SQL editor, or with `psql "$DATABASE_URL" -f schema.sql`.
-- Safe to run again: every statement checks first.

CREATE TABLE IF NOT EXISTS accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL,
    name text NOT NULL DEFAULT '',
    stripe_customer text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- A Google or Apple account signing in. `provider` is `google` or `apple`; `subject` is that provider's id for the
-- person, which never changes, unlike the email. The same email on both providers joins to one Tuned account.
CREATE TABLE IF NOT EXISTS identities (
    provider text NOT NULL,
    subject text NOT NULL,
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    PRIMARY KEY (provider, subject)
);

-- A phone, tablet or TV signed in to the account. Only hashes of its Android id and its token are kept.
CREATE TABLE IF NOT EXISTS devices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    device_hash text NOT NULL,
    token_hash text NOT NULL UNIQUE,
    name text NOT NULL,
    kind text NOT NULL,
    build text NOT NULL,
    seated boolean NOT NULL DEFAULT false,
    first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, device_hash)
);

-- What the account owns, from Play or Stripe. `ref` is a hash of the Play token, or Stripe's payment or subscription id.
CREATE TABLE IF NOT EXISTS entitlements (
    source text NOT NULL,
    ref text NOT NULL,
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    product text NOT NULL,
    quantity integer NOT NULL DEFAULT 1,
    status text NOT NULL,
    expires_at timestamptz,
    trial_ends_at timestamptz,
    checked_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (source, ref)
);
CREATE INDEX IF NOT EXISTS entitlements_account ON entitlements (account_id);

-- The backup: the app's sync copy as gzipped JSON in base64, the last few versions.
CREATE TABLE IF NOT EXISTS backups (
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    version integer NOT NULL,
    data text NOT NULL,
    size integer NOT NULL,
    device_name text NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, version)
);

-- Stripe events applied, for support (every change is keyed by Stripe's ids, so a repeat changes nothing).
CREATE TABLE IF NOT EXISTS webhook_events (
    id text PRIMARY KEY,
    received_at timestamptz NOT NULL DEFAULT now()
);

-- Each playlist's live channels and next 12 hours of guide, sent by the app for the website's Channels and guide page
-- (docs/decisions/web.md › The app's copy): gzipped JSON in base64, the newest per playlist, a few playlists per account.
CREATE TABLE IF NOT EXISTS channel_lists (
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    playlist_id text NOT NULL,
    data text NOT NULL,
    size integer NOT NULL,
    channels integer NOT NULL,
    device_name text NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, playlist_id)
);

-- Shared TMDB / MDBList answers (docs/decisions/player.md): keyed like Room's metadata table (`movie|<name>` /
-- `tv|<name>`). Devices ask here first; Tuned fills misses in one pass when TMDB_API_KEY / MDBLIST_API_KEY are set —
-- summary, genres, cast, runtime, trailer, logo, certification and scores ride in payload jsonb.
CREATE TABLE IF NOT EXISTS tmdb_cache (
    cache_key text PRIMARY KEY,
    found boolean NOT NULL,
    payload jsonb NOT NULL,
    fetched_at timestamptz NOT NULL
);

-- Shared TheSportsDB schedules + team badges (docs/decisions/events.md): keyed `event|<normalized title>|<yyyy-MM-dd>`.
-- Devices ask here first; Tuned fills misses when reachable (free TheSportsDB key by default). No live scores on free.
CREATE TABLE IF NOT EXISTS sportsdb_cache (
    cache_key text PRIMARY KEY,
    found boolean NOT NULL,
    payload jsonb NOT NULL,
    fetched_at timestamptz NOT NULL
);

-- Each playlist's movies and show cards (not every episode), for a device whose provider download failed
-- (docs/decisions/playlist.md). Gzipped JSON in base64; part is `all`, `movies` or `shows` when sharded.
CREATE TABLE IF NOT EXISTS vod_lists (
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
);

-- The daily Getting to know Tuned emails (docs/decisions/emails.md): whether an account wants them, and which went out.
-- lib/email-store.mjs also makes these the first time it needs them.
CREATE TABLE IF NOT EXISTS email_prefs (
    account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
    tips boolean NOT NULL DEFAULT true,
    changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS email_sends (
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    key text NOT NULL,
    sent_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, key)
);

-- The Premium thank-you (lib/premium-thanks.mjs): one row per purchase thanked for, so a retried webhook or a Play
-- recheck never sends it twice. Its own table so it never counts as a day of the series. lib/email-store.mjs also
-- makes it the first time it needs it.
CREATE TABLE IF NOT EXISTS premium_thanks (
    key text PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    sent_at timestamptz NOT NULL DEFAULT now()
);

-- Premium trial-ending and cancel-comeback emails (lib/premium-retention.mjs). lib/email-store.mjs also makes it on
-- first use. Keys are per purchase so a comeback can go out again on a later cancel.
CREATE TABLE IF NOT EXISTS premium_retention (
    key text PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    sent_at timestamptz NOT NULL DEFAULT now()
);
