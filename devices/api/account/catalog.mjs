// /api/account/catalog (docs/decisions/playlist.md, web.md › website cinema): movies and show cards each playlist's
// app shares, so a new or reset device can fill Movies and Shows when the provider can't be reached, and so the
// website's Channels page can browse them.
//   PUT            a signed-in device: gzipped JSON from core CatalogShare (part all / movies / shows).
//   GET ?playlist  a signed-in device, or the person's own signed-in browser from our own page (Channels cinema):
//                  one part (`part=all|movies|shows`, default all) or every part when `part=*`
import { json } from "../../lib/auth.mjs";
import { KEEP_PLAYLISTS, readUpload } from "../../lib/catalog-lists.mjs";
import { catalogList, catalogParts, saveCatalog } from "../../lib/catalog-store.mjs";
import { gzippedListResponse, handleListRead, handleListUpload } from "../../lib/shared-lists.mjs";

const PARTS = new Set(["all", "movies", "shows"]);

export const PUT = (request) =>
    handleListUpload(request, {
        ratePrefix: "rl:catalog",
        readUpload,
        save: (device, read, body) =>
            saveCatalog(
                device.account,
                read.playlist,
                read.part,
                body.toString("base64"),
                body.length,
                read.movies,
                read.shows,
                device.name,
                KEEP_PLAYLISTS,
            ),
        response: (read) => ({ status: "ok", movies: read.movies, shows: read.shows, part: read.part }),
    });

export const GET = (request) =>
    handleListRead(request, {
        ratePrefix: "rl:catalog-read",
        load: async (account, id, url) => {
            const part = url.searchParams.get("part") ?? "all";
            if (part === "*") {
                const parts = await catalogParts(account, id);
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
            const found = await catalogList(account, id, part);
            if (!found) return json({ status: "none" }, 404);
            return gzippedListResponse(found, { "X-Catalog-Part": part });
        },
    });
