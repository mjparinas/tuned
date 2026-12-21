-- The admin's own tables (docs/decisions/admin.md), beside the accounts tables in schema.sql. Apply after schema.sql:
-- `npx wrangler d1 execute tuned --remote --file schema-admin.sql`. Safe to run again.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS installs (
    id TEXT PRIMARY KEY,
    first_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    build TEXT,
    version TEXT,
    version_code INTEGER,
    android TEXT,
    sdk INTEGER,
    maker TEXT,
    model TEXT,
    kind TEXT,
    language TEXT,
    time_zone TEXT,
    country TEXT,
    source TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    test INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS installs_first_seen ON installs (first_seen DESC);
CREATE INDEX IF NOT EXISTS installs_last_seen ON installs (last_seen DESC);

CREATE TABLE IF NOT EXISTS app_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    install_id TEXT NOT NULL,
    at TEXT NOT NULL,
    name TEXT NOT NULL,
    props TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS app_events_name_at ON app_events (name, at DESC);
CREATE INDEX IF NOT EXISTS app_events_install ON app_events (install_id, at DESC);

CREATE TABLE IF NOT EXISTS page_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    visitor TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'view',
    path TEXT NOT NULL,
    target TEXT,
    referrer TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    country TEXT,
    browser TEXT,
    os TEXT,
    device TEXT
);
CREATE INDEX IF NOT EXISTS page_views_at ON page_views (at DESC);

CREATE TABLE IF NOT EXISTS problem_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    install_id TEXT,
    build TEXT,
    version TEXT,
    model TEXT,
    android TEXT,
    what TEXT NOT NULL DEFAULT '',
    crash TEXT NOT NULL DEFAULT '',
    log TEXT NOT NULL DEFAULT '',
    contact TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    note TEXT NOT NULL DEFAULT '',
    handled_by TEXT,
    handled_at TEXT
);
CREATE INDEX IF NOT EXISTS problem_reports_status ON problem_reports (status, at DESC);

CREATE TABLE IF NOT EXISTS feature_flags (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    share INTEGER NOT NULL DEFAULT 100,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS codes (
    code TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    max_uses INTEGER NOT NULL DEFAULT 1,
    uses INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    note TEXT NOT NULL DEFAULT '',
    disabled INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS code_redemptions (
    code TEXT NOT NULL,
    account_id TEXT NOT NULL,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (code, account_id)
);

CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS admin_audit_at ON admin_audit (id DESC);

CREATE TABLE IF NOT EXISTS admin_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    due TEXT,
    done_at TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS admin_todo_hidden (
    key TEXT PRIMARY KEY,
    until TEXT
);

CREATE TABLE IF NOT EXISTS admin_two_factor (
    email TEXT PRIMARY KEY,
    secret TEXT NOT NULL,
    enabled_at TEXT,
    last_step INTEGER NOT NULL DEFAULT -1,
    recovery TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
