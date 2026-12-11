// Coming back from Stripe (docs/decisions/accounts.md#coming-back-from-checkout-2026-12-05): what was bought,
// when the account shows it, how often to ask, and the words of the welcome. Plain functions, tested in
// lib/welcome.test.mjs; account.js draws them.

/** sessionStorage key for what the account had when checkout opened, so the seats it adds can be told apart. */
export const BUYING_KEY = "tuned.buying";

const PRODUCTS = new Set(["premium_yearly", "premium_lifetime", "seat_once", "seat_yearly"]);

/**
 * What came back from checkout, from the page's query (`bought=<product>&n=<quantity>`, or the older `bought=1`) and
 * what was saved before it opened (`{ product, quantity, limit }`, or null). Null when nothing was bought.
 */
export function readPurchase(params, saved = null) {
    const bought = params.get("bought");
    if (!bought) return null;
    const fromSaved = saved && PRODUCTS.has(saved.product) ? saved : null;
    const product = PRODUCTS.has(bought) ? bought : (fromSaved?.product ?? null);
    const quantity = Math.max(1, Math.min(10, Math.floor(Number(params.get("n") ?? fromSaved?.quantity ?? 1)) || 1));
    const kind = product?.startsWith("seat_") ? "seats" : product ? "premium" : "unknown";
    const limit = fromSaved?.product === product && Number.isFinite(fromSaved?.limit) ? fromSaved.limit : null;
    return { product, quantity, kind, limit };
}

/** Whether the account (`/api/account/me`) already shows the purchase, so the welcome can say so. */
export function settled(purchase, me) {
    if (!purchase || !me || me.status !== "ok") return false;
    if (purchase.kind !== "seats") return Boolean(me.premium);
    if (purchase.limit != null) return (me.seats?.limit ?? 0) >= purchase.limit + purchase.quantity;
    // No count from before checkout (another tab, storage off): the seat purchase being on the account will do.
    return (me.purchases ?? []).some((p) => p.source === "stripe" && p.product === purchase.product);
}

/**
 * How long to wait before each look at the account: quickly at first, since Stripe's webhook usually lands within
 * seconds, then backing off, until about `capMs` has passed.
 */
export function pollDelays(capMs = 60_000, firstMs = 1000, factor = 1.6, longestMs = 10_000) {
    const delays = [];
    let total = 0;
    let next = firstMs;
    while (total < capMs) {
        const wait = Math.min(next, longestMs, capMs - total);
        delays.push(wait);
        total += wait;
        next *= factor;
    }
    return delays;
}

// What the welcome lists first, when the features list has them: the things a new Premium person will notice.
const HIGHLIGHTS = ["Several playlists", "Pause and rewind live TV", "Record from the guide", "Profiles"];

/** Three or four Premium features from the features list (/features.json's `groups`), the highlights first. */
export function unlocked(groups, count = 4) {
    const premium = (groups ?? []).flatMap((g) => (g.items ?? []).filter((i) => i.premium));
    const first = HIGHLIGHTS.map((t) => premium.find((i) => i.title === t)).filter(Boolean);
    const rest = premium.filter((i) => !first.includes(i));
    return [...first, ...rest].slice(0, count).map(({ title, body }) => ({ title, body }));
}

const seatWords = (n) => `${n} ${n === 1 ? "seat" : "seats"}`;

/** The welcome's words: { title, line, items, next }. */
export function welcomeCopy(purchase, me, groups) {
    if (purchase?.kind === "seats") {
        const n = purchase.quantity;
        return {
            title: `${n} more ${n === 1 ? "seat" : "seats"} added`,
            line: `Your account now has ${seatWords(me.seats.limit)}, ${me.seats.used} in use.`,
            items: [],
            next: "Open Tuned on another device and sign in, under Settings › Account and backup. It takes a seat in a moment.",
        };
    }
    const plan = me.premium === "lifetime" ? "for life" : "for the year";
    return {
        title: "Welcome to Premium",
        line: `Tuned Premium is yours ${plan}, on up to ${me.seats.limit} devices.`,
        items: unlocked(groups),
        next: "Open Tuned on your devices. Each one picks up Premium in a moment.",
    };
}

/** The line while waiting, and the line when it took too long. */
export const waitingCopy = {
    finishing: "Finishing up… Your payment went through, and your account is catching up.",
    late: "Your payment went through, but your account hasn't caught up yet. That can take a few minutes. Refresh to look again.",
};
