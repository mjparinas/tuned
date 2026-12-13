import assert from "node:assert/strict";
import { test } from "node:test";
import { KIND, togglePin } from "./pinned-groups.ts";
import { moveUnpinned, ofKind, orderGroups, orderWithPins, replaceKind } from "./ordered-groups.ts";

test("custom order then unknowns append in provider order", () => {
    const stored = replaceKind("", KIND.live, ["Sports", "News"]);
    assert.deepEqual(
        orderGroups(["Kids", "News", "Sports", "Music"], stored, KIND.live, (g) => g),
        ["Sports", "News", "Kids", "Music"],
    );
});

test("each tab keeps its own order", () => {
    let stored = replaceKind("", KIND.movie, ["Action", "Drama"]);
    stored = replaceKind(stored, KIND.live, ["News", "Sports"]);
    assert.deepEqual(
        orderGroups(["Kids", "Sports", "News"], stored, KIND.live, (g) => g),
        ["News", "Sports", "Kids"],
    );
    assert.deepEqual(
        orderGroups(["Drama", "Action"], stored, KIND.movie, (g) => g),
        ["Action", "Drama"],
    );
});

test("pins stay first then custom order for the rest", () => {
    const ordered = replaceKind("", KIND.live, ["Sports", "News", "Kids"]);
    const pinned = togglePin("", KIND.live, "Kids");
    assert.deepEqual(
        orderWithPins(["Sports", "News", "Kids", "Music"], ordered, pinned, KIND.live, (g) => g),
        ["Kids", "Sports", "News", "Music"],
    );
});

test("moveUnpinned rewrites only the unpinned block", () => {
    const pinned = togglePin("", KIND.live, "Kids");
    const ordered = replaceKind("", KIND.live, ["Sports", "News", "Music"]);
    const displayed = ["Kids", "Sports", "News", "Music"];
    const next = moveUnpinned(ordered, pinned, KIND.live, displayed, 3, -1);
    assert.deepEqual(
        ofKind(next, KIND.live).map((k) => k.replace(/^g:0:/, "")),
        ["Sports", "Music", "News"],
    );
});
