// POST /api/metadata/contribute: a signed-in device shares TMDB summary rows it already fetched
// (docs/decisions/player.md), including genres and MDBList scores when it has them. Body `{ rows: [...] }`;
// answer `{ status: "ok", saved: N }`. Tuned also fills misses itself on lookup when TMDB_API_KEY is set.
import { body, deviceCaller, guarded, json } from "../../lib/auth.mjs";
import { flagRows } from "../../lib/admin/data.mjs";
import { flagsFor } from "../../lib/admin/flags.mjs";
import { command } from "../../lib/redis.mjs";
import { readContribute } from "../../lib/tmdb-cache.mjs";
import { contributeRows } from "../../lib/tmdb-cache-store.mjs";

const UPLOADS_PER_HOUR = 120;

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
        if (!device) return json({ status: "signed out" }, 401);
        if (!(await cacheOn())) return json({ status: "off" }, 404);
        if (await limited(`rl:meta-contrib:${device.account}`, UPLOADS_PER_HOUR)) return json({ status: "too many" }, 429);
        const read = readContribute(await body(request));
        if (read.error) return json({ status: read.error }, read.error === "too many" ? 429 : 400);
        const saved = await contributeRows(read.rows);
        return json({ status: "ok", saved });
    });
}
