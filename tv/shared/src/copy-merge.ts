// Joins two versions of the Tuned account sync copy that both changed since they last agreed (docs/decisions/accounts.md),
// as Android's `data/CopyMerge`: part by part against a base, so a TV that only added watch history never wipes a
// playlist just added on the website. Whole ids stay as the backup wrote them (`parseKeepingIds` / `stringifyKeepingIds`).

export const PARTIAL = "partial";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isArr = (v: unknown): v is Json[] => Array.isArray(v);

/** A part left out, null, or empty counts as one thing: the app leaves empty lists out of its copy. */
function empty(e: Json | undefined): Json | undefined {
    if (e == null) return undefined;
    if (isArr(e)) return e.length ? e : undefined;
    if (isObj(e)) return Object.keys(e).length ? e : undefined;
    return e;
}

function sameValue(a: Json | undefined, b: Json | undefined): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

function field(e: Json | undefined, name: string): string {
    if (!isObj(e)) return "";
    const v = e[name];
    if (v == null) return "";
    return typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v) : "";
}

function longField(e: Json | undefined, name: string): number | null {
    const n = Number(field(e, name));
    return Number.isFinite(n) ? n : null;
}

const playlistKey = (e: Json) => ["server", "username", "playlistUrl"].map((k) => field(e, k)).join("\n");
const idKey = (e: Json) => field(e, "id");
const itemIdKey = (e: Json) => field(e, "itemId");
const watchLaterKey = (e: Json) => field(e, "key");

/**
 * The three-way rule: equal sides agree, one side unchanged takes the other, and both changed asks `conflict`.
 */
function pick(
    b: Json | undefined,
    l: Json | undefined,
    r: Json | undefined,
    remoteWins: boolean,
    conflict: (b: Json | undefined, l: Json, r: Json) => Json | undefined,
): Json | undefined {
    if (sameValue(l, r)) return l;
    if (sameValue(l, b)) return r;
    if (sameValue(r, b)) return l;
    if (l == null || r == null) return remoteWins ? r : l;
    return conflict(b, l, r);
}

function keyed(
    b: Json | undefined,
    l: Json | undefined,
    r: Json | undefined,
    remoteWins: boolean,
    key: (e: Json) => string,
    conflict: (b: Json | undefined, l: Json, r: Json) => Json = (_b, li, ri) => (remoteWins ? ri : li),
): Json | undefined {
    if (!isArr(l) || !isArr(r)) return remoteWins ? r : l;
    const base = Object.fromEntries((isArr(b) ? b : []).map((e) => [key(e), e]));
    const local = Object.fromEntries(l.map((e) => [key(e), e]));
    const remote = Object.fromEntries(r.map((e) => [key(e), e]));
    const order = [...new Set([...Object.keys(remote), ...Object.keys(local), ...Object.keys(base)])];
    const items = order
        .map((k) => pick(base[k], local[k], remote[k], remoteWins, (bi, li, ri) => conflict(bi, li, ri)))
        .filter((x): x is Json => x !== undefined);
    return items.length ? items : undefined;
}

function keyedArrays(
    b: Json | undefined,
    l: Json | undefined,
    r: Json | undefined,
    remoteWins: boolean,
    key: (e: Json) => string,
    conflict?: (b: Json | undefined, l: Json, r: Json) => Json,
): Json | undefined {
    if (!isArr(l) || !isArr(r)) return remoteWins ? r : l;
    return keyed(b, l, r, remoteWins, key, conflict);
}

function fields(b: Obj | undefined, l: Obj | undefined, r: Obj | undefined, remoteWins: boolean): Json | undefined {
    const keys = [...new Set([...Object.keys(r ?? {}), ...Object.keys(l ?? {}), ...Object.keys(b ?? {})])].sort();
    const out: Obj = {};
    for (const k of keys) {
        const joined = pick(b?.[k], l?.[k], r?.[k], remoteWins, (_b, li, ri) => (remoteWins ? ri : li));
        if (joined !== undefined) out[k] = joined;
    }
    return Object.keys(out).length ? out : undefined;
}

function newerHistory(l: Json, r: Json, remoteWins: boolean): Json {
    const lt = longField(l, "watchedAt");
    const rt = longField(r, "watchedAt");
    if (lt != null && rt != null && lt !== rt) return rt > lt ? r : l;
    return remoteWins ? r : l;
}

/** When two devices changed the same series recording rule, the later change wins (`series-rules.ts`). */
function newerRule(l: Json, r: Json, remoteWins: boolean): Json {
    const lt = longField(l, "updatedAt");
    const rt = longField(r, "updatedAt");
    if (lt != null && rt != null && lt !== rt) return rt > lt ? r : l;
    return remoteWins ? r : l;
}

function mergeList(b: Json | undefined, l: Json, r: Json, remoteWins: boolean): Json {
    if (!isObj(l) || !isObj(r)) return remoteWins ? r : l;
    const base = isObj(b) ? b : undefined;
    const keys = [...new Set([...Object.keys(l), ...Object.keys(r), ...Object.keys(base ?? {})])];
    const out: Obj = {};
    for (const key of keys) {
        const joined = pick(empty(base?.[key]), empty(l[key]), empty(r[key]), remoteWins, (bf, lf, rf) =>
            key === "items" ? (keyedArrays(bf, lf, rf, remoteWins, itemIdKey) ?? (remoteWins ? rf : lf)) : remoteWins ? rf : lf,
        );
        if (joined !== undefined) out[key] = joined;
    }
    return out;
}

function mergeProfileField(key: string, b: Json | undefined, l: Json, r: Json, remoteWins: boolean): Json | undefined {
    switch (key) {
        case "history":
            return keyedArrays(b, l, r, remoteWins, itemIdKey, (_b, li, ri) => newerHistory(li, ri, remoteWins));
        case "favourites":
        case "seen":
            return keyedArrays(b, l, r, remoteWins, itemIdKey);
        case "watchLater":
            return keyedArrays(b, l, r, remoteWins, watchLaterKey);
        case "lists":
            return keyedArrays(b, l, r, remoteWins, idKey, (bi, li, ri) => mergeList(bi, li, ri, remoteWins));
        default:
            return remoteWins ? r : l;
    }
}

function mergeProfile(b: Json | undefined, l: Json, r: Json, remoteWins: boolean): Json {
    if (!isObj(l) || !isObj(r)) return remoteWins ? r : l;
    const base = isObj(b) ? b : undefined;
    const keys = [...new Set([...Object.keys(l), ...Object.keys(r), ...Object.keys(base ?? {})])];
    const out: Obj = {};
    for (const key of keys) {
        const joined = pick(empty(base?.[key]), empty(l[key]), empty(r[key]), remoteWins, (bf, lf, rf) =>
            mergeProfileField(key, bf, lf, rf, remoteWins),
        );
        if (joined !== undefined) out[key] = joined;
    }
    return out;
}

/**
 * The joined copy. `remoteWins` decides a part both sides changed differently: true when the backup's change is the
 * newer one (or this device has never synced, which takes the backup over a fresh device's defaults).
 */
export function mergeCopy(base: Obj, local: Obj, remote: Obj, remoteWins: boolean): Obj {
    const keys = new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)]);
    keys.delete(PARTIAL);
    const out: Obj = {};
    for (const key of keys) {
        const joined = pick(empty(base[key]), empty(local[key]), empty(remote[key]), remoteWins, (b, l, r) => {
            switch (key) {
                case "playlists":
                    return keyed(b, l, r, remoteWins, playlistKey);
                case "profiles":
                    return keyed(b, l, r, remoteWins, idKey, (bi, li, ri) => mergeProfile(bi, li, ri, remoteWins));
                case "settings":
                case "intros":
                    return fields(isObj(b) ? b : undefined, isObj(l) ? l : undefined, isObj(r) ? r : undefined, remoteWins);
                case "seriesRules":
                    return keyed(b, l, r, remoteWins, idKey, (_b, li, ri) => newerRule(li, ri, remoteWins));
                default:
                    return remoteWins ? r : l;
            }
        });
        if (joined !== undefined) out[key] = joined;
    }
    return out;
}

/** Whether two copies hold the same, ignoring the website's PARTIAL mark and parts that are only empty. */
export function sameCopy(a: Obj, b: Obj): boolean {
    const tidy = (o: Obj) => {
        const out: Obj = {};
        for (const [k, v] of Object.entries(o)) {
            if (k === PARTIAL) continue;
            const kept = empty(v);
            if (kept !== undefined) out[k] = kept;
        }
        return out;
    };
    return JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));
}
