// POST /api/sports/lookup: a signed-in device asks for shared schedule, score and badge rows
// by cache key (docs/decisions/events.md). Body `{ keys: string[] }`; answer `{ status: "ok", rows: [...] }`.
// Misses and stale rows are filled from ESPN and stored for every account.
import { body, deviceCaller, guarded, json } from "../../lib/auth.mjs";
import { flagRows } from "../../lib/admin/data.mjs";
import { flagsFor } from "../../lib/admin/flags.mjs";
import { hitLimit } from "../../lib/rate-limit.mjs";
import { reportError } from "../../lib/sentry.mjs";
import { readLookup, rowIsFresh } from "../../lib/sportsdb-cache.mjs";
import { contributeRows, lookupRows } from "../../lib/sportsdb-cache-store.mjs";
import { fillKeys, keysToFill, MAX_FILL_PER_LOOKUP, UPSTREAM_PER_HOUR } from "../../lib/sportsdb-fill.mjs";

const READS_PER_HOUR = 600;

async function cacheOn() {
    return flagsFor(await flagRows(), null).sportsdb_cache !== false;
}

export function POST(request) {
    return guarded(async () => {
        const device = await deviceCaller(request);
        if (!device) return json({ status: "signed out" }, 401);
        if (!(await cacheOn())) return json({ status: "off" }, 404);
        if (await hitLimit(`rl:sports-lookup:${device.account}`, READS_PER_HOUR)) return json({ status: "too many" }, 429);
        const read = readLookup(await body(request));
        if (read.error) return json({ status: read.error }, read.error === "too many" ? 429 : 400);
        const known = await lookupRows(read.keys);
        const now = Date.now();
        const byKey = new Map();
        for (const row of known) {
            if (rowIsFresh(row, now)) byKey.set(row.key, row);
        }
        const todo = keysToFill(read.keys, byKey, { limit: MAX_FILL_PER_LOOKUP });
        if (todo.length && !(await hitLimit("rl:sports-upstream", UPSTREAM_PER_HOUR))) {
            try {
                const filled = await fillKeys(todo);
                if (filled.length) {
                    await contributeRows(filled);
                    for (const row of await lookupRows(filled.map((r) => r.key))) byKey.set(row.key, row);
                }
            } catch (e) {
                await reportError(e, "sports/lookup fill");
            }
        }
        const rows = read.keys.map((key) => byKey.get(key)).filter(Boolean);
        return json({ status: "ok", rows });
    });
}
