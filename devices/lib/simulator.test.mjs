// The simulator at /simulator/ (docs/decisions/website.md#the-simulator-2026-12-14): every feature on the website's
// list has a place on the practice device, and every lesson starts somewhere real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FEATURE_GROUPS } from "../site/features.mjs";
import { SIM_TARGETS } from "../site/simulator.mjs";
import { GO } from "../public/simulator/go.js";
import { LESSONS } from "../public/simulator/lessons.js";
import { freshState } from "../public/simulator/state.js";

const titles = FEATURE_GROUPS.flatMap((g) => g.items.map((i) => i.title));

test("every feature on the website's list has a Show me place on the simulator", () => {
    assert.deepEqual(
        titles.filter((t) => !SIM_TARGETS[t]),
        [],
    );
    assert.deepEqual(
        Object.keys(SIM_TARGETS).filter((t) => !titles.includes(t)),
        [],
        "a feature was renamed or removed: update site/simulator.mjs",
    );
});

test("every Show me place and lesson start exists", () => {
    const places = [...Object.values(SIM_TARGETS), ...LESSONS.map((l) => l.go)];
    assert.deepEqual(
        places.filter((p) => typeof GO[p] !== "function"),
        [],
    );
});

test("every place sets up the practice device without throwing", () => {
    for (const [id, go] of Object.entries(GO)) {
        for (const device of ["phone", "tablet", "tv"]) {
            const s = freshState(device);
            assert.doesNotThrow(() => go(s), `${id} on a ${device}`);
            assert.equal(typeof s.screen, "string", `${id} leaves a screen`);
        }
    }
});

test("lessons have unique ids, a device, and steps that say something", () => {
    assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
    for (const l of LESSONS) {
        assert.ok(["phone", "tablet", "tv"].includes(l.device), l.id);
        assert.ok(l.steps.length > 0, l.id);
        for (const st of l.steps) assert.ok(st.say.length > 0, `${l.id} step`);
    }
});
