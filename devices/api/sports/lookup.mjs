// POST /api/sports/lookup: a signed-in device asks for shared TheSportsDB schedule + badge rows
// by cache key (docs/decisions/events.md). Body `{ keys: string[] }`; answer `{ status: "ok", rows: [...] }`.
// Misses are filled from TheSportsDB (free key by default) and stored for every account.
import { body, deviceCaller, guarded, json } from "../../lib/auth.mjs";
import { flagRows } from "../../lib/admin/data.mjs";
import { flagsFor } from "../../lib/admin/flags.mjs";
import { command } from "../../lib/redis.mjs";
import { reportError } from "../../lib/sentry.mjs";
import { readLookup } from "../../lib/sportsdb-cache.mjs";
import { contributeRows, lookupRows } from "../../lib/sportsdb-cache-store.mjs";
import { fetchForKey, keysToFill, MAX_FILL_PER_LOOKUP, UPSTREAM_PER_HOUR } from "../../lib/sportsdb-fill.mjs";
import { sportsDbKey } from "../../lib/sportsdb-query.mjs";

const READS_PER_HOUR = 600;

async function limited(key, max) {
    const count = await command("INCR", key);
    if (count === 1) await command("EXPIRE", key, 3600);
    return count > max;
}

async function cacheOn() {
    return flagsFor(await flagRows(), null).sportsdb_cache !== false;
}

export function POST(request) {
    return guarded(async () => {
        const device = await deviceCaller(request);
        if (!device) return json({ status: "signed out" }, 401);
        if (!(await cacheOn())) return json({ status: "off" }, 404);
        if (await limited(`rl:sports-lookup:${device.account}`, READS_PER_HOUR)) return json({ status: "too many" }, 429);
        const read = readLookup(await body(request));
        if (read.error) return json({ status: read.error }, read.error === "too many" ? 429 : 400);
        const known = await lookupRows(read.keys);
        const byKey = new Map(known.map((r) => [r.key, r]));
        const apiKey = sportsDbKey();
        if (apiKey) {
            const todo = keysToFill(read.keys, byKey, { limit: MAX_FILL_PER_LOOKUP });
            if (todo.length && !(await limited("rl:sports-upstream", UPSTREAM_PER_HOUR))) {
                const filled = [];
                for (const key of todo) {
                    try {
                        const row = await fetchForKey(key, { key: apiKey });
                        if (row) filled.push(row);
                    } catch (e) {
                        if (e?.status === 429) break;
                        await reportError(e, "sports/lookup fill");
                    }
                }
                if (filled.length) {
                    await contributeRows(filled);
                    for (const row of await lookupRows(filled.map((r) => r.key))) byKey.set(row.key, row);
                }
            }
        }
        const rows = read.keys.map((key) => byKey.get(key)).filter(Boolean);
        return json({ status: "ok", rows });
    });
}
