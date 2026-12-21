#!/usr/bin/env node
// Copies Neon into D1 and R2. Reads DATABASE_URL from the environment or devices/.dev.vars.
// Never prints connection strings, emails, or row contents.
//   node devices/import-neon.mjs
//   node devices/import-neon.mjs --staging

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const staging = process.argv.includes("--staging");
const dbName = staging ? "tuned-staging" : "tuned";
const dbId = staging ? "3d7292c3-e548-4de5-a4e5-37ee71eed877" : "6df94eca-5fcb-4c1e-81e0-22c20815303f";
const bucket = staging ? "tuned-staging-blobs" : "tuned-blobs";
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? "358a1840bc1a20fec337b83f294a1054";

function loadDevVars() {
    try {
        for (const line of readFileSync(join(here, ".dev.vars"), "utf8").split("\n")) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith("#")) continue;
            const eq = trimmed.indexOf("=");
            if (eq < 1) continue;
            const key = trimmed.slice(0, eq);
            if (process.env[key]) continue;
            let value = trimmed.slice(eq + 1);
            if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                value = value.slice(1, -1);
            }
            process.env[key] = value;
        }
    } catch {
        /* optional */
    }
}

loadDevVars();
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    console.error("DATABASE_URL is missing.");
    process.exit(1);
}

const neonHost = new URL(databaseUrl.replace(/^postgres(ql)?:/, "https:")).host;

async function neon(sql) {
    const response = await fetch(`https://${neonHost}/sql`, {
        method: "POST",
        headers: { "content-type": "application/json", "Neon-Connection-String": databaseUrl },
        body: JSON.stringify({ query: sql, params: [] }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Neon answered ${response.status}: ${String(body.message ?? body.error ?? "").slice(0, 200)}`);
    return body.rows ?? body;
}

function sqlLiteral(value) {
    if (value == null) return "NULL";
    if (typeof value === "boolean") return value ? "1" : "0";
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
    if (value instanceof Date) return `'${value.toISOString().replaceAll("'", "''")}'`;
    if (typeof value === "object") return `'${JSON.stringify(value).replaceAll("'", "''")}'`;
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}T/.test(text) || /^\d{4}-\d{2}-\d{2} /.test(text)) {
        const iso = new Date(text).toISOString();
        if (!Number.isNaN(Date.parse(iso))) return `'${iso}'`;
    }
    return `'${text.replaceAll("'", "''")}'`;
}

function blobKey(kind, ...parts) {
    return [kind, ...parts.map((p) => encodeURIComponent(String(p)))].join("/");
}

function wrangler(args, input) {
    let last = "";
    for (let attempt = 1; attempt <= 5; attempt++) {
        const result = spawnSync("npx", ["wrangler", ...args], {
            cwd: here,
            encoding: "utf8",
            input,
            maxBuffer: 32 * 1024 * 1024,
            env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID ?? "358a1840bc1a20fec337b83f294a1054" },
        });
        if (result.status === 0) return result.stdout;
        last = (result.stderr || result.stdout || "")
            .split("\n")
            .filter((l) => !/postgres/i.test(l))
            .join("\n");
        if (attempt < 5) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000 * attempt);
    }
    throw new Error(last.slice(0, 500) || `wrangler ${args[0]} failed`);
}

function d1Count(table) {
    const raw = wrangler(["d1", "execute", dbName, "--remote", "--json", "--command", `SELECT count(*) AS n FROM ${table}`]);
    return Number(JSON.parse(raw)[0]?.results?.[0]?.n ?? 0);
}

function wranglerOauth() {
    const raw = readFileSync(join(process.env.HOME, "Library/Preferences/.wrangler/config/default.toml"), "utf8");
    const match = raw.match(/^oauth_token\s*=\s*"([^"]+)"/m);
    if (!match) throw new Error("Wrangler is not logged in");
    return match[1];
}

async function d1Query(sql, params = []) {
    return d1Batch([{ sql, params }]);
}

async function d1Batch(batch) {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${dbId}/query`, {
        method: "POST",
        headers: { authorization: `Bearer ${wranglerOauth()}`, "content-type": "application/json" },
        body: JSON.stringify({ batch }),
    });
    const body = await response.json();
    if (!response.ok || body.success === false) {
        throw new Error(`D1 query failed: ${JSON.stringify(body.errors ?? body).slice(0, 300)}`);
    }
    return body.result ?? [];
}

function d1File(sql) {
    const dir = mkdtempSync(join(tmpdir(), "tuned-d1-"));
    const file = join(dir, "batch.sql");
    writeFileSync(file, sql);
    wrangler(["d1", "execute", dbName, "--remote", "--file", file, "--yes"]);
}

function r2Put(key, data) {
    const dir = mkdtempSync(join(tmpdir(), "tuned-r2-"));
    const file = join(dir, "blob");
    writeFileSync(file, data);
    wrangler(["r2", "object", "put", `${bucket}/${key}`, "--file", file, "--remote"]);
}

const BOOL = new Set(["seated", "found", "test", "disabled", "tips"]);
const JSON_COLS = new Set(["payload", "props", "value", "detail", "recovery"]);
const TIME_COLS = new Set([
    "created_at",
    "first_seen",
    "last_seen",
    "expires_at",
    "trial_ends_at",
    "checked_at",
    "saved_at",
    "received_at",
    "fetched_at",
    "changed_at",
    "sent_at",
    "at",
    "handled_at",
    "updated_at",
    "enabled_at",
    "done_at",
    "until",
    "due",
]);

function bound(col, value) {
    if (value == null) return null;
    if (BOOL.has(col)) return value === true || value === 1 || value === "t" || value === "true" ? 1 : 0;
    if (JSON_COLS.has(col)) return typeof value === "string" ? value : JSON.stringify(value);
    if (TIME_COLS.has(col) && value !== "") {
        const iso = new Date(value).toISOString();
        if (!Number.isNaN(Date.parse(iso))) return iso;
    }
    if (typeof value === "boolean") return value ? 1 : 0;
    if (typeof value === "object") return JSON.stringify(value);
    return value;
}

async function copyTable(table, { blob } = {}) {
    let rows;
    try {
        rows = await neon(`SELECT * FROM ${table}`);
    } catch (error) {
        if (/does not exist|undefined_table/i.test(String(error))) {
            console.log(`${table}: missing on Neon, skipped`);
            return 0;
        }
        throw error;
    }
    if (!rows.length) {
        console.log(`${table}: 0`);
        return 0;
    }
    if (d1Count(table) === rows.length) {
        console.log(`${table}: ${rows.length} (already copied)`);
        return rows.length;
    }
    let pending = rows;
    if ((table === "tmdb_cache" || table === "sportsdb_cache") && d1Count(table) > 0) {
        const have = new Set();
        for (let offset = 0; ; offset += 1000) {
            const raw = wrangler([
                "d1",
                "execute",
                dbName,
                "--remote",
                "--json",
                "--command",
                `SELECT cache_key FROM ${table} ORDER BY cache_key LIMIT 1000 OFFSET ${offset}`,
            ]);
            const page = JSON.parse(raw)[0]?.results ?? [];
            for (const row of page) have.add(row.cache_key);
            if (page.length < 1000) break;
        }
        pending = rows.filter((row) => !have.has(row.cache_key));
        console.log(`${table}: ${have.size} already there, ${pending.length} left`);
    }
    const cols = Object.keys(rows[0]);
    const placeholders = cols.map((_, i) => `?${i + 1}`).join(", ");
    const sql = `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`;
    const batch = [];
    const flush = async () => {
        if (!batch.length) return;
        await d1Batch(batch.splice(0, batch.length));
    };
    for (const row of pending) {
        const params = [];
        for (const col of cols) {
            if (blob && col === "data") {
                const key = blob(row);
                r2Put(key, row.data ?? "");
                params.push(`r2:${key}`);
            } else {
                params.push(bound(col, row[col]));
            }
        }
        batch.push({ sql, params });
        if (batch.length >= (blob ? 1 : 25)) await flush();
    }
    await flush();
    console.log(`${table}: ${d1Count(table)}`);
    return pending.length;
}

console.log(`Applying schema to ${dbName}…`);
try {
    wrangler(["d1", "execute", dbName, "--remote", "--file", join(here, "schema.sql"), "--yes"]);
    wrangler(["d1", "execute", dbName, "--remote", "--file", join(here, "schema-admin.sql"), "--yes"]);
} catch (error) {
    if (!/already exists/i.test(String(error))) throw error;
}

const order = [
    "accounts",
    "identities",
    "devices",
    "entitlements",
    "webhook_events",
    "tmdb_cache",
    "sportsdb_cache",
    "email_prefs",
    "email_sends",
    "premium_thanks",
    "premium_retention",
    "installs",
    "app_events",
    "page_views",
    "problem_reports",
    "feature_flags",
    "codes",
    "code_redemptions",
    "admin_audit",
    "admin_tasks",
    "admin_todo_hidden",
    "admin_two_factor",
    "admin_settings",
];

for (const table of order) await copyTable(table);
await copyTable("backups", { blob: (row) => blobKey("backups", row.account_id, row.version) });
await copyTable("channel_lists", { blob: (row) => blobKey("channel_lists", row.account_id, row.playlist_id) });
await copyTable("vod_lists", { blob: (row) => blobKey("vod_lists", row.account_id, row.playlist_id, row.part) });

const checks = ["accounts", "devices", "entitlements", "backups", "channel_lists", "vod_lists", "tmdb_cache", "installs", "app_events"];
for (const table of checks) {
    const neonCount = Number((await neon(`SELECT count(*)::int AS n FROM ${table}`))[0].n);
    const raw = wrangler(["d1", "execute", dbName, "--remote", "--json", "--command", `SELECT count(*) AS n FROM ${table}`]);
    const parsed = JSON.parse(raw);
    const d1Count = Number(parsed[0]?.results?.[0]?.n ?? parsed.results?.[0]?.n ?? parsed[0]?.n);
    console.log(`check ${table}: neon ${neonCount} d1 ${d1Count}`);
    if (neonCount !== d1Count) process.exitCode = 1;
}
