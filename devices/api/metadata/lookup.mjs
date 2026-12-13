// POST /api/metadata/lookup: a signed-in device, or the person's own signed-in browser from our page (Channels
// cinema), asks for shared TMDB rows by Room cache key (docs/decisions/player.md, web.md).
// Body `{ keys: string[] }`; answer `{ status: "ok", rows: [...] }`.
// Misses are filled from TMDB / MDBList when those keys are set — one pass per title (search only for big batches;
// search + details + scores for small / details lookups). Incomplete rows are enriched the same way on small lookups.
import { body, deviceCaller, guarded, json, webAccount } from "../../lib/auth.mjs";
import { flagRows } from "../../lib/admin/data.mjs";
import { flagsFor } from "../../lib/admin/flags.mjs";
import { fromOurPage } from "../../lib/library.mjs";
import { command } from "../../lib/redis.mjs";
import { reportError } from "../../lib/sentry.mjs";
import { readLookup } from "../../lib/tmdb-cache.mjs";
import { contributeRows, lookupRows } from "../../lib/tmdb-cache-store.mjs";
import {
    enrichIncomplete,
    fetchForKey,
    keysToFill,
    MAX_FILL_PER_LOOKUP,
    UPSTREAM_PER_HOUR,
    upstreamKeys,
} from "../../lib/tmdb-upstream.mjs";

// Enough for one Top rated pass over a ~200k-film library at 200 keys per request, plus poster lookups
// (Melvin, 2026-11-30: 240/hour left a 150k movie library hammering 429s while shows stayed under the budget).
const READS_PER_HOUR = 2_500;

async function limited(key, max) {
    const count = await command("INCR", key);
    if (count === 1) await command("EXPIRE", key, 3600);
    return count > max;
}

async function cacheOn() {
    return flagsFor(await flagRows(), null).tmdb_cache !== false;
}

export function POST(request) {
    return guarded(async () => {
        const device = await deviceCaller(request);
        let account = device?.account ?? null;
        if (!device) {
            if (!fromOurPage(request.headers)) return json({ status: "signed out" }, 401);
            account = await webAccount(request);
            if (!account) return json({ status: "signed out" }, 401);
        }
        if (!(await cacheOn())) return json({ status: "off" }, 404);
        if (await limited(`rl:meta-lookup:${account}`, READS_PER_HOUR)) return json({ status: "too many" }, 429);
        const read = readLookup(await body(request));
        if (read.error) return json({ status: read.error }, read.error === "too many" ? 429 : 400);
        const known = await lookupRows(read.keys);
        const byKey = new Map(known.map((r) => [r.key, r]));
        const keys = upstreamKeys();
        if (keys.tmdb) {
            // Details pages ask for few keys — fill full details. Top rated batches only need a search summary.
            const full = read.keys.length <= MAX_FILL_PER_LOOKUP;
            const todo = keysToFill(read.keys, byKey, {
                limit: MAX_FILL_PER_LOOKUP,
                fillIncomplete: full,
                fillScores: full && Boolean(keys.mdblist),
            });
            if (todo.length && !(await limited("rl:meta-upstream", UPSTREAM_PER_HOUR))) {
                const filled = [];
                for (const item of todo) {
                    try {
                        if (item.kind === "miss") {
                            const row = await fetchForKey(item.key, keys, { full });
                            if (row) filled.push(row);
                        } else if (item.kind === "incomplete") {
                            const row = await enrichIncomplete(item.row, keys);
                            if (row) filled.push(row);
                        }
                    } catch (e) {
                        if (e?.status === 429) break;
                        await reportError(e, "metadata/lookup fill");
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
