// The website's side (docs/decisions/premium.md): the order number from Google Play's receipt email finds the
// purchase, for someone who has lost every device. Lookups are limited per visitor, and removals per purchase.
import { command } from "./redis.mjs";
import { orderKey } from "./play.mjs";
import { list, removeFromSite, SITE_DAYS } from "./seats.mjs";
import { load, orderKeyFor, save } from "./store.mjs";
import { guarded, json, readJsonBody } from "./http.mjs";
import { overIpLimit } from "./rate-limit.mjs";

const LOOKUPS_PER_HOUR = 10;

const looksLikeOrder = (order) => /^GPA\.\d{4}-\d{4}-\d{4}-\d{5}$/.test(order);

/** Handles `{ order }` (list) and `{ order, remove }` (remove one device id, or "all"). */
export async function siteRequest(request, removing) {
    const body = await readJsonBody(request);
    const order = orderKey(body?.order);
    if (!looksLikeOrder(order)) return json({ status: "bad order" }, 400);
    return guarded(
        async () => {
            if (await overIpLimit(request, "lookups", LOOKUPS_PER_HOUR)) return json({ status: "too many" }, 429);
            const purchase = await command("GET", orderKeyFor(order));
            if (!purchase) return json({ status: "not found" }, 404);
            const seats = await load(purchase);
            const waitKey = `site:${purchase}`;
            if (!removing) {
                const wait = await command("TTL", waitKey);
                return json({ status: "ok", devices: list(seats), nextRemovalDays: wait > 0 ? Math.ceil(wait / 86400) : 0 });
            }
            const target = body?.remove;
            if (target !== "all" && !(typeof target === "string" && seats[target])) return json({ status: "bad device" }, 400);
            const allowed = await command("SET", waitKey, "1", "EX", SITE_DAYS * 86400, "NX");
            if (allowed !== "OK") return json({ status: "wait" }, 429);
            const left = removeFromSite(seats, target, Date.now());
            await save(purchase, left);
            return json({ status: "ok", devices: list(left), nextRemovalDays: SITE_DAYS });
        },
        { scope: "site" },
    );
}
