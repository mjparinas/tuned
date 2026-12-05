import { test } from "node:test";
import assert from "node:assert/strict";
import { pollDelays, readPurchase, settled, unlocked, welcomeCopy } from "../public/account/welcome.mjs";

const q = (s) => new URLSearchParams(s);
const me = (over = {}) => ({ status: "ok", premium: null, seats: { limit: 0, used: 0 }, purchases: [], ...over });

test("nothing bought is no purchase", () => {
    assert.equal(readPurchase(q("")), null);
});

test("a purchase is read from the query, with the seat count saved before checkout", () => {
    assert.deepEqual(readPurchase(q("bought=premium_lifetime&n=1")), {
        product: "premium_lifetime",
        quantity: 1,
        kind: "premium",
        limit: null,
    });
    assert.deepEqual(readPurchase(q("bought=seat_once&n=2"), { product: "seat_once", quantity: 2, limit: 3 }), {
        product: "seat_once",
        quantity: 2,
        kind: "seats",
        limit: 3,
    });
});

test("the older bought=1 falls back to what was saved, or to unknown", () => {
    assert.equal(readPurchase(q("bought=1"), { product: "seat_yearly", quantity: 3, limit: 4 }).kind, "seats");
    assert.equal(readPurchase(q("bought=1"), { product: "seat_yearly", quantity: 3, limit: 4 }).quantity, 3);
    assert.equal(readPurchase(q("bought=1")).kind, "unknown");
});

test("a strange quantity or product never breaks the page", () => {
    assert.equal(readPurchase(q("bought=premium_yearly&n=abc")).quantity, 1);
    assert.equal(readPurchase(q("bought=seat_once&n=999")).quantity, 10);
    assert.equal(readPurchase(q("bought=<script>")).kind, "unknown");
    // A saved count for another product isn't used.
    assert.equal(readPurchase(q("bought=seat_once&n=1"), { product: "premium_yearly", quantity: 1, limit: 0 }).limit, null);
});

test("Premium is settled once the account has it", () => {
    const p = readPurchase(q("bought=premium_yearly"));
    assert.equal(settled(p, me()), false);
    assert.equal(settled(p, me({ premium: "yearly" })), true);
    assert.equal(settled(p, { status: "unavailable" }), false);
});

test("seats are settled once the limit has grown by what was bought", () => {
    const p = readPurchase(q("bought=seat_once&n=2"), { product: "seat_once", quantity: 2, limit: 3 });
    assert.equal(settled(p, me({ premium: "lifetime", seats: { limit: 3, used: 1 } })), false);
    assert.equal(settled(p, me({ premium: "lifetime", seats: { limit: 4, used: 1 } })), false);
    assert.equal(settled(p, me({ premium: "lifetime", seats: { limit: 5, used: 1 } })), true);
});

test("seats with no saved count settle when the purchase shows on the account", () => {
    const p = readPurchase(q("bought=seat_yearly&n=1"));
    assert.equal(settled(p, me({ premium: "yearly", seats: { limit: 3, used: 1 } })), false);
    const after = me({
        premium: "yearly",
        seats: { limit: 4, used: 1 },
        purchases: [{ source: "stripe", product: "seat_yearly", quantity: 1 }],
    });
    assert.equal(settled(p, after), true);
});

test("polling starts quick, backs off, and stops at about a minute", () => {
    const delays = pollDelays();
    assert.equal(delays[0], 1000);
    assert.ok(delays[1] > delays[0]);
    assert.ok(delays.every((d) => d <= 10_000));
    assert.equal(
        delays.reduce((a, b) => a + b, 0),
        60_000,
    );
});

const groups = [
    {
        title: "Live TV",
        items: [
            { title: "Guide", body: "free", premium: false },
            { title: "Record from the guide", body: "rec", premium: true },
            { title: "Watch in the browser", body: "web", premium: true },
        ],
    },
    {
        title: "Home",
        items: [
            { title: "Profiles", body: "six", premium: true },
            { title: "Themes", body: "colours", premium: true },
        ],
    },
];

test("the welcome lists Premium features only, the highlights first", () => {
    assert.deepEqual(
        unlocked(groups).map((i) => i.title),
        ["Record from the guide", "Profiles", "Watch in the browser", "Themes"],
    );
    assert.deepEqual(unlocked(undefined), []);
});

test("the welcome's words for Premium and for seats", () => {
    const premium = welcomeCopy(
        readPurchase(q("bought=premium_lifetime")),
        me({ premium: "lifetime", seats: { limit: 3, used: 0 } }),
        groups,
    );
    assert.equal(premium.title, "Welcome to Premium");
    assert.match(premium.line, /for life, on up to 3 devices/);
    assert.equal(premium.items.length, 4);
    assert.match(premium.next, /Open Tuned on your devices/);

    const two = welcomeCopy(readPurchase(q("bought=seat_once&n=2")), me({ premium: "lifetime", seats: { limit: 5, used: 2 } }), groups);
    assert.equal(two.title, "2 more seats added");
    assert.equal(two.line, "Your account now has 5 seats, 2 in use.");
    assert.deepEqual(two.items, []);
    assert.equal(
        welcomeCopy(readPurchase(q("bought=seat_once&n=1")), me({ seats: { limit: 4, used: 0 } }), groups).title,
        "1 more seat added",
    );
});
