// POST /api/metadata/lookup: a signed-in device, or the person's own signed-in browser from our page (Channels
// cinema), asks for shared TMDB summary rows by Room cache key (docs/decisions/player.md, web.md).
// Body `{ keys: string[] }`; answer `{ status: "ok", rows: [...] }`.
import { body, deviceCaller, guarded, json, webAccount } from "../../lib/auth.mjs";
import { flagRows } from "../../lib/admin/data.mjs";
import { flagsFor } from "../../lib/admin/flags.mjs";
import { fromOurPage } from "../../lib/library.mjs";
import { command } from "../../lib/redis.mjs";
import { readLookup } from "../../lib/tmdb-cache.mjs";
import { lookupRows } from "../../lib/tmdb-cache-store.mjs";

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
        const rows = await lookupRows(read.keys);
        return json({ status: "ok", rows });
    });
}
