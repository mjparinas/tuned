// POST /api/metadata/lookup: a signed-in device, or the person's own signed-in browser from our page (Channels
// cinema), asks for shared TMDB rows by Room cache key (docs/decisions/player.md, web.md).
// Body `{ keys: string[] }`; answer `{ status: "ok", rows: [...] }`.
// Misses are filled from TMDB / MDBList when those keys are set — one pass per title (search only for big batches;
// search + details + scores for small / details lookups). Incomplete rows are enriched the same way on small lookups.
import { body, deviceOrPageAccount, guarded, json } from "../../lib/auth.mjs";
import { flagRows } from "../../lib/admin/data.mjs";
import { flagsFor } from "../../lib/admin/flags.mjs";
import { hitLimit } from "../../lib/rate-limit.mjs";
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

async function cacheOn() {
    return flagsFor(await flagRows(), null).tmdb_cache !== false;
}

export function POST(request) {
    return guarded(async () => {
        const account = await deviceOrPageAccount(request);
        if (!account) return json({ status: "signed out" }, 401);
        if (!(await cacheOn())) return json({ status: "off" }, 404);
        if (await hitLimit(`rl:meta-lookup:${account}`, READS_PER_HOUR)) return json({ status: "too many" }, 429);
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
            if (todo.length && !(await hitLimit("rl:meta-upstream", UPSTREAM_PER_HOUR))) {
                // Small todo set (≤ MAX_FILL_PER_LOOKUP): fill in parallel so a cold Top rated batch isn't
                // strictly sequential on the upstream.
                const filled = (
                    await Promise.all(
                        todo.map(async (item) => {
                            try {
                                if (item.kind === "miss") return await fetchForKey(item.key, keys, { full });
                                if (item.kind === "incomplete") return await enrichIncomplete(item.row, keys);
                            } catch (e) {
                                if (e?.status !== 429) await reportError(e, "metadata/lookup fill");
                            }
                            return null;
                        }),
                    )
                ).filter(Boolean);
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
