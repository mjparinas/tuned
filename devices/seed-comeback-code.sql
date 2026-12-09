-- COMEBACK for the cancel-comeback email (lib/comeback-code.mjs, docs/decisions/emails.md). Run in Neon after schema-admin.sql.
INSERT INTO codes (code, kind, quantity, max_uses, note, created_by)
VALUES (
    'COMEBACK',
    'premium_yearly',
    1,
    10000,
    'Cancel comeback email; turn off in admin when the offer ends.',
    'seed'
)
ON CONFLICT (code) DO NOTHING;