// The parts Channels and guide and Watch share (public/account/channels/channel-ui.mjs, docs/decisions/web.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    favouriteIds,
    favouriteRefusal,
    initialOf,
    nextChannel,
    ownsKeys,
    profileOf,
    SHORTCUTS,
    shortcutFor,
    stepRow,
    withFavourite,
} from "../public/account/channels/channel-ui.mjs";

test("a logo's initial is the name's first letter or digit, uppercased", () => {
    assert.equal(initialOf("news 24"), "N");
    assert.equal(initialOf("  ★ 1 Sports"), "1");
    assert.equal(initialOf("école"), "É");
    assert.equal(initialOf("★★"), "•");
    assert.equal(initialOf(undefined), "•");
});

test("favourites stay whole 64-bit id strings and switch on and off for the chosen profile only", () => {
    const big = "-9007199254740993123";
    const profiles = [
        { id: 1, favourites: ["5"] },
        { id: 2, favourites: [big] },
    ];
    assert.equal(profileOf(profiles, 2).id, 2);
    assert.equal(profileOf(profiles, 9).id, 1);
    assert.equal(profileOf([], 1), null);
    assert.ok(favouriteIds(profileOf(profiles, 2)).has(big));
    assert.equal(favouriteIds(null).size, 0);
    const on = withFavourite(profiles, 1, big, true);
    assert.deepEqual(on[0].favourites, ["5", big]);
    assert.equal(on[1], profiles[1]);
    const off = withFavourite(on, 1, "5", false);
    assert.deepEqual(off[0].favourites, [big]);
    // Switching on twice doesn't add it twice.
    assert.deepEqual(withFavourite(on, 1, big, true)[0].favourites, ["5", big]);
});

test("a favourite that didn't save says why in words", () => {
    assert.match(favouriteRefusal("unavailable"), /connection/);
    assert.match(favouriteRefusal("too many"), /hour/);
    assert.match(favouriteRefusal("whatever"), /Try again/);
});

const key = (k, mods = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });

test("keys on both pages, and the player's only on Watch", () => {
    for (const page of ["channels", "watch"]) {
        assert.equal(shortcutFor(key("/"), page), "search");
        assert.equal(shortcutFor(key("ArrowDown"), page), "down");
        assert.equal(shortcutFor(key("ArrowUp"), page), "up");
        assert.equal(shortcutFor(key("f"), page), "favourite");
        assert.equal(shortcutFor(key("Escape"), page), "escape");
        assert.equal(shortcutFor(key("?"), page), "help");
    }
    assert.equal(shortcutFor(key("m"), "watch"), "mute");
    assert.equal(shortcutFor(key(" "), "watch"), "playpause");
    assert.equal(shortcutFor(key("k"), "watch"), "next");
    assert.equal(shortcutFor(key("PageUp"), "watch"), "next");
    assert.equal(shortcutFor(key("j"), "watch"), "previous");
    assert.equal(shortcutFor(key("PageDown"), "watch"), "previous");
    assert.equal(shortcutFor(key("m"), "channels"), "");
    assert.equal(shortcutFor(key(" "), "channels"), "");
});

test("keys never steal from typing or from the browser's own shortcuts", () => {
    // Typing in the search: only Esc (clear) and ↓ (into the list) count.
    assert.equal(shortcutFor(key("f"), "watch", true, true), "");
    assert.equal(shortcutFor(key("/"), "watch", true, true), "");
    assert.equal(shortcutFor(key(" "), "watch", true, true), "");
    assert.equal(shortcutFor(key("Escape"), "watch", true, true), "escape");
    assert.equal(shortcutFor(key("ArrowDown"), "channels", true, true), "down");
    // Any other field keeps every key.
    assert.equal(shortcutFor(key("Escape"), "channels", true, false), "");
    assert.equal(shortcutFor(key("ArrowDown"), "channels", true, false), "");
    // Ctrl, ⌘ and Alt are the browser's.
    assert.equal(shortcutFor(key("f", { ctrlKey: true }), "channels"), "");
    assert.equal(shortcutFor(key("k", { metaKey: true }), "watch"), "");
    assert.equal(shortcutFor(key("/", { altKey: true }), "watch"), "");
});

test("fields, selects, the video and our dropdown own their keys; buttons don't", () => {
    const el = (tagName, extra = {}) => ({ tagName, getAttribute: (n) => extra[n] ?? null, ...extra });
    assert.equal(ownsKeys(el("INPUT", { type: "search" })), true);
    assert.equal(ownsKeys(el("INPUT", { type: "radio" })), true);
    assert.equal(ownsKeys(el("TEXTAREA")), true);
    assert.equal(ownsKeys(el("SELECT")), true);
    assert.equal(ownsKeys(el("VIDEO")), true);
    assert.equal(ownsKeys(el("BUTTON", { role: "combobox" })), true);
    assert.equal(ownsKeys(el("DIV", { isContentEditable: true })), true);
    assert.equal(ownsKeys(el("BUTTON")), false);
    assert.equal(ownsKeys(null), false);
});

test("↑ and ↓ stay inside the list, and channel up and down wrap round", () => {
    assert.equal(stepRow(-1, 1, 5), 0);
    assert.equal(stepRow(-1, -1, 5), 4);
    assert.equal(stepRow(2, 1, 5), 3);
    assert.equal(stepRow(4, 1, 5), 4);
    assert.equal(stepRow(0, -1, 5), 0);
    assert.equal(stepRow(0, 1, 0), -1);
    const a = { url: "a" };
    const b = { url: "b" };
    const c = { url: "c" };
    const same = (x, y) => x.url === y.url;
    assert.equal(nextChannel([a, b, c], { url: "b" }, 1, same), c);
    assert.equal(nextChannel([a, b, c], c, 1, same), a);
    assert.equal(nextChannel([a, b, c], a, -1, same), c);
    assert.equal(nextChannel([a, b, c], null, 1, same), a);
    assert.equal(nextChannel([a, b, c], { url: "gone" }, -1, same), c);
    assert.equal(nextChannel([], a, 1, same), null);
});

test("each page's shortcuts sheet lists every key it answers", () => {
    const listed = (page) => SHORTCUTS[page].flatMap((s) => s.keys).join(" ");
    for (const k of ["/", "↑", "↓", "Enter", "F", "Esc", "?"]) {
        assert.ok(listed("channels").includes(k), `channels: ${k}`);
        assert.ok(listed("watch").includes(k), `watch: ${k}`);
    }
    for (const k of ["K", "J", "Page Up", "Page Down", "Space", "M"]) assert.ok(listed("watch").includes(k), `watch: ${k}`);
});
