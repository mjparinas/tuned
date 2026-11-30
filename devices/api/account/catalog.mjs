// /api/account/catalog (docs/decisions/playlist.md): movies and show cards each playlist's app shares,
// so a new or reset device can fill Movies and Shows when the provider can't be reached.
//   PUT            a signed-in device: gzipped JSON from core CatalogShare (part all / movies / shows).
//   GET ?playlist  a signed-in device: one part (`part=all|movies|shows`, default all) or every part when `part=*`
import { deviceCaller, guarded, json } from "../../lib/auth.mjs";
import { KEEP_PLAYLISTS, MAX_GZIPPED_BYTES, readUpload } from "../../lib/catalog-lists.mjs";
import { catalogList, catalogParts, saveCatalog } from "../../lib/catalog-store.mjs";
import { command } from "../../lib/redis.mjs";

const UPLOADS_PER_HOUR = 30;
const READS_PER_HOUR = 120;
const PARTS = new Set(["all", "movies", "shows"]);

async function limited(key, max) {
    const count = await command("INCR", key);
    if (count === 1) await command("EXPIRE", key, 3600);
    return count > max;
}

export function PUT(request) {
    return guarded(async () => {
        const device = await deviceCaller(request);
        if (!device) return json({ status: "signed out" }, 401);
        if (Number(request.headers.get("content-length") ?? 0) > MAX_GZIPPED_BYTES) return json({ status: "too large" }, 413);
        if (await limited(`rl:catalog:${device.account}`, UPLOADS_PER_HOUR)) return json({ status: "too many" }, 429);
        const body = Buffer.from(await request.arrayBuffer());
        const read = readUpload(body);
        if (read.error) return json({ status: read.error }, read.error === "too large" ? 413 : 400);
        await saveCatalog(
            device.account,
            read.playlist,
            read.part,
            body.toString("base64"),
            body.length,
            read.movies,
            read.shows,
            device.name,
            KEEP_PLAYLISTS,
        );
        return json({ status: "ok", movies: read.movies, shows: read.shows, part: read.part });
    });
}

export function GET(request) {
    return guarded(async () => {
        const device = await deviceCaller(request);
        if (!device) return json({ status: "signed out" }, 401);
        if (await limited(`rl:catalog-read:${device.account}`, READS_PER_HOUR)) return json({ status: "too many" }, 429);
        const url = new URL(request.url);
        const id = url.searchParams.get("playlist") ?? "";
        if (!/^[0-9a-f]{16}$/.test(id)) return json({ status: "bad request" }, 400);
        const part = url.searchParams.get("part") ?? "all";
        if (part === "*") {
            const parts = await catalogParts(device.account, id);
            if (!parts.length) return json({ status: "none" }, 404);
            return json({
                status: "ok",
                parts: parts.map((p) => ({
                    part: p.part,
                    data: p.data,
                    movies: p.movies,
                    shows: p.shows,
                    savedAt: p.savedAt,
                    device: p.device,
                })),
            });
        }
        if (!PARTS.has(part)) return json({ status: "bad request" }, 400);
        const found = await catalogList(device.account, id, part);
        if (!found) return json({ status: "none" }, 404);
        return new Response(Buffer.from(found.data, "base64"), {
            headers: {
                "Content-Type": "application/json",
                "Content-Encoding": "gzip",
                "Cache-Control": "private, no-store",
                "X-Saved-At": String(found.savedAt ?? ""),
                "X-Saved-By": encodeURIComponent(found.device ?? ""),
                "X-Catalog-Part": part,
            },
        });
    });
}
