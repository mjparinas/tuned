// D1 on the Cloudflare Worker (binding `DB`). JSON is TEXT, timestamps are ISO-8601, booleans are 0/1.
// Tests that never touch the database need nothing installed.
import { workerBindings } from "./runtime.mjs";

const JSON_COLS = new Set(["payload", "props", "value", "detail", "recovery"]);
const BOOL_COLS = new Set(["seated", "found", "test", "disabled", "tips", "played", "premium"]);

/** `$1` becomes `?1` so a parameter used twice stays one bind. Postgres casts are dropped. */
export function toSqlite(text) {
    return String(text).replace(/\$(\d+)(?:::[A-Za-z0-9_[\]]+)?/g, "?$1");
}

function bindValue(value) {
    if (value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "boolean") return value ? 1 : 0;
    if (value !== null && typeof value === "object") return JSON.stringify(value);
    return value;
}

function coerceRow(row) {
    const out = { ...row };
    for (const [key, value] of Object.entries(out)) {
        if (JSON_COLS.has(key) && typeof value === "string") {
            try {
                out[key] = JSON.parse(value);
            } catch {
                /* keep the stored text */
            }
        }
        if (BOOL_COLS.has(key) && (value === 0 || value === 1)) out[key] = value === 1;
    }
    if (out["count(*)"] != null && out.count == null) out.count = out["count(*)"];
    return out;
}

function d1() {
    const db = workerBindings().DB;
    if (!db) throw new Error("The database isn't connected");
    return db;
}

function prepare(db, text, params) {
    const stmt = db.prepare(toSqlite(text));
    return params.length ? stmt.bind(...params.map(bindValue)) : stmt;
}

/** One statement; its rows. */
export async function query(text, params = []) {
    const result = await prepare(d1(), text, params).all();
    return (result.results ?? []).map(coerceRow);
}

/**
 * A cheap D1 round-trip for health checks. D1 forbids `pragma_page_count` / `pragma_page_size` (SQLITE_AUTH), so size
 * comes from the result meta Cloudflare returns after any query instead.
 */
export async function databaseProbe() {
    const result = await prepare(d1(), "SELECT 1 AS ok", []).all();
    return {
        sizeAfter: result.meta?.size_after == null ? null : Number(result.meta.size_after),
        durationMs: result.meta?.duration == null ? null : Number(result.meta.duration),
    };
}

/** Several statements in one D1 batch (a transaction), run in order; the rows of each. */
export async function transaction(statements) {
    const db = d1();
    const results = await db.batch(statements.map(([text, params]) => prepare(db, text, params ?? [])));
    return results.map((result) => (result.results ?? []).map(coerceRow));
}

export const time = (value) => (value == null ? null : new Date(value).getTime());

/** SQLite "now" as the ISO text the tables store. */
export const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/** ISO timestamp `n` days before now, for `WHERE at > …`. */
export function sinceDays(n) {
    return `strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${Number(n)} days')`;
}
