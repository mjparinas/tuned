import assert from "node:assert/strict";
import { test } from "node:test";
import type { LiveEvent } from "@tuned/shared/events";
import { eventSections, tunable } from "./events-list.ts";

const labels = {
    onNow: "On now",
    laterToday: "Later today",
    tomorrow: "Tomorrow",
    dayName: () => "Wednesday",
};

function event(partial: Partial<LiveEvent> & Pick<LiveEvent, "title" | "start">): LiveEvent {
    return {
        key: partial.title.toLowerCase(),
        stop: partial.start + 3600_000,
        channels: ["c1"],
        timeKnown: true,
        ...partial,
    };
}

test("events group under On now and Later today, with a followed one first", () => {
    const now = Date.parse("2026-06-15T18:00:00");
    const events = [
        event({ title: "Leafs vs Canucks", start: now - 60_000, key: "leafs vs canucks" }),
        event({ title: "UFC 312", start: now + 3 * 3600_000, key: "ufc 312" }),
        event({ title: "Arsenal vs Chelsea", start: now + 4 * 3600_000, key: "arsenal vs chelsea" }),
    ];
    const rows = eventSections(events, ["UFC"], now, labels);
    assert.deepEqual(
        rows.map((row) => (row.kind === "head" ? row.text : row.event.title)),
        ["On now", "Leafs vs Canucks", "Later today", "UFC 312", "Arsenal vs Chelsea"],
    );
    assert.equal(tunable(events[0], now), true);
    assert.equal(tunable(events[1], now), false);
    assert.equal(tunable(event({ title: "PPV", start: now, timeKnown: false }), now), true);
});
