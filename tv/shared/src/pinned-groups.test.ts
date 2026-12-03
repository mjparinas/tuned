import assert from "node:assert/strict";
import { test } from "node:test";
import { groupKey, hideGroup, isPinned, KIND, orderPinned, togglePin, unhideGroup, withoutHiddenGroups } from "./pinned-groups.ts";

test("pinned groups come first in the order they were pinned", () => {
    let stored = "";
    stored = togglePin(stored, KIND.live, "UK Sports");
    stored = togglePin(stored, KIND.live, "CA News");
    const groups = ["AU General", "CA News", "UK Sports", "US Movies"];
    assert.deepEqual(
        orderPinned(groups, stored, KIND.live, (g) => g),
        ["UK Sports", "CA News", "AU General", "US Movies"],
    );
});

test("pinning again unpins", () => {
    const stored = togglePin(togglePin("", KIND.live, "UK Sports"), KIND.live, "UK Sports");
    assert.equal(isPinned(stored, KIND.live, "UK Sports"), false);
    assert.deepEqual(
        orderPinned(["A", "B"], stored, KIND.live, (g) => g),
        ["A", "B"],
    );
});

test("each tab keeps its own pins", () => {
    const stored = togglePin("", KIND.movie, "Action");
    assert.equal(isPinned(stored, KIND.movie, "Action"), true);
    assert.equal(isPinned(stored, KIND.live, "Action"), false);
    assert.deepEqual(
        orderPinned(["Drama", "Action"], stored, KIND.live, (g) => g),
        ["Drama", "Action"],
    );
});

test("a sixth pin lets go of the oldest", () => {
    let stored = togglePin("", KIND.movie, "Action");
    for (const g of ["A", "B", "C", "D", "E"]) stored = togglePin(stored, KIND.live, g);
    stored = togglePin(stored, KIND.live, "F");
    assert.equal(isPinned(stored, KIND.live, "A"), false);
    assert.equal(isPinned(stored, KIND.live, "F"), true);
    assert.equal(isPinned(stored, KIND.movie, "Action"), true);
    assert.deepEqual(
        orderPinned(["A", "B", "C", "D", "E", "F"], stored, KIND.live, (g) => g),
        ["B", "C", "D", "E", "F", "A"],
    );
});

test("hidden group keys match Android and filter provider groups", () => {
    assert.equal(groupKey(KIND.live, "News"), "g:0:News");
    const hidden = hideGroup([], KIND.live, "News");
    assert.deepEqual(
        withoutHiddenGroups([{ name: "News" }, { name: "Sports" }], KIND.live, hidden, (g) => g.name).map((g) => g.name),
        ["Sports"],
    );
    assert.deepEqual(unhideGroup(hidden, KIND.live, "News"), []);
});
