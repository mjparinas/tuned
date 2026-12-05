import assert from "node:assert/strict";
import { test } from "node:test";
import { recordingSlot } from "./recording.ts";
import {
    MAX_AHEAD,
    beyondKeep,
    episodeKey,
    matches,
    planSeries,
    sameRule,
    titleKey,
    type SeriesAiring,
    type SeriesRule,
} from "./series-rules.ts";

const minute = 60_000;
const hour = 60 * minute;
const rule: SeriesRule = { id: 1, title: "Harbour Town", channelId: "7", channelName: "Harbour One" };

function airing(start: number, title = "Harbour Town", channel = "7", description: string | null = null, length = hour): SeriesAiring {
    return { channelId: channel, title, description, start, stop: start + length };
}

function plan(
    airings: SeriesAiring[],
    rules: SeriesRule[] = [rule],
    taken: ReturnType<typeof recordingSlot>[] = [],
    recorded: Record<string, string[]> = {},
    cancelled: string[] = [],
    now = 0,
) {
    return planSeries(rules, airings, taken, recorded, cancelled, 2, now);
}

test("a title is matched without its marks, numbers, case or accents", () => {
    const titles = [
        "Harbour Town",
        "New: Harbour Town",
        "LIVE - Harbour Town",
        "[New] Harbour Town",
        "Harbour Town (New)",
        "Harbour Town [R]",
        "Harbour Town ᴺᵉʷ",
        "Harbour Town ᴸᶦᵛᵉ",
        "Harbour Town S02E05",
        "Harbour Town S2 E5 - The Storm",
        "Harbour Town (S02E05)",
        "Harbour Town: Season 2 Episode 5",
        "Harbour Town 2x05",
        "Harbour Town - Episode 5",
        "New: Harbour Town S02E05 (Repeat)",
        "HARBOUR  TOWN",
        "Hárbour Town",
    ];
    for (const t of titles) assert.equal(titleKey(t), "harbour town", t);
    assert.equal(titleKey("Harbour Town Tonight"), "harbour town tonight");
    assert.equal(titleKey("News at Ten"), "news at ten");
    assert.equal(titleKey("Live at the Apollo"), "live at the apollo");
    assert.equal(titleKey("S01E02"), "s01e02", "a title that is only a number stays whole");
});

test("an episode is told by its number, else by its description", () => {
    assert.equal(episodeKey("Harbour Town S02E05", null), "s2e5");
    assert.equal(episodeKey("Harbour Town 2x05", "Anything"), "s2e5");
    assert.equal(episodeKey("Harbour Town", "S2 E5. The storm arrives."), "s2e5");
    assert.equal(episodeKey("Harbour Town", "Season 2, Episode 5: the storm arrives."), "s2e5");
    assert.equal(episodeKey("Harbour Town - Episode 5", null), "s0e5");
    assert.equal(episodeKey("Harbour Town", "The storm arrives."), "d:the storm arrives");
    assert.equal(episodeKey("Harbour Town", null), null);
    assert.equal(episodeKey("Harbour Town", "  "), null);
});

test("a rule matches its channel, or any channel when asked", () => {
    assert.equal(matches(rule, airing(0, "New: Harbour Town S01E01")), true);
    assert.equal(matches(rule, airing(0, "Harbour Town", "8")), false);
    assert.equal(matches({ ...rule, anyChannel: true }, airing(0, "Harbour Town", "8")), true);
    assert.equal(matches(rule, airing(0, "Harbour Town Tonight")), false);
    assert.equal(matches({ ...rule, title: " " }, airing(0, " ")), false);
    assert.equal(sameRule(rule, "Harbour Town S03E01", "7"), true);
    assert.equal(sameRule(rule, "Harbour Town", "8"), false);
});

test("every showing is set, with the padding, soonest first", () => {
    const planned = plan([airing(30 * hour), airing(6 * hour), airing(2 * hour, "Other")]);
    assert.deepEqual(
        planned.map((p) => airingKeyOf(p.airing)),
        [`7@${6 * hour}`, `7@${30 * hour}`],
    );
    assert.ok(planned.every((p) => p.skip == null && !p.byHand));
    assert.equal(planned[0]!.slot.from, 6 * hour - 2 * minute);
    assert.equal(planned[0]!.slot.until, 7 * hour + 2 * minute);
});

test("when two overlap the earlier one wins and the other says why", () => {
    const both = { ...rule, anyChannel: true };
    const planned = plan([airing(6 * hour + 30 * minute, "Harbour Town", "8"), airing(6 * hour)], [both]);
    assert.equal(planned[0]!.skip, null);
    assert.equal(planned[1]!.skip, "OVERLAP");
    assert.deepEqual(planned[1]!.clash, planned[0]!.slot);
});

test("a recording set by hand keeps its place", () => {
    const mine = recordingSlot(`9@${6 * hour}`, 6 * hour, 7 * hour, 2);
    const own = recordingSlot(`7@${10 * hour}`, 10 * hour, 11 * hour, 2);
    const planned = plan([airing(6 * hour + 30 * minute), airing(10 * hour)], [rule], [mine, own]);
    assert.equal(planned[0]!.skip, "OVERLAP");
    assert.deepEqual(planned[0]!.clash, mine);
    assert.equal(planned[1]!.byHand, true);
    assert.equal(planned[1]!.skip, null);
});

test("a repeat is left out, unless the rule records repeats", () => {
    const airings = [
        airing(6 * hour, "Harbour Town S01E01"),
        airing(12 * hour, "Harbour Town S01E01"),
        airing(18 * hour, "Harbour Town S01E02"),
        airing(24 * hour, "Harbour Town S01E03"),
        airing(30 * hour, "Harbour Town"),
        airing(36 * hour, "Harbour Town"),
    ];
    const planned = plan(airings, [rule], [], { "1": ["s1e3"] });
    assert.deepEqual(
        planned.map((p) => p.skip),
        [null, "REPEAT", null, "REPEAT", null, null],
    );
    const all = plan(airings, [{ ...rule, skipRepeats: false }], [], { "1": ["s1e3"] });
    assert.ok(all.every((p) => p.skip == null));
});

test("one cancelled by hand stays cancelled, and one that ended is left out", () => {
    const planned = plan([airing(2 * hour), airing(6 * hour), airing(12 * hour)], [rule], [], {}, [`7@${6 * hour}`], 4 * hour);
    assert.deepEqual(
        planned.map((p) => p.skip),
        ["CANCELLED", null],
    );
});

test("nothing is set past the limit, and the oldest rule takes a showing two match", () => {
    const many = Array.from({ length: 60 }, (_, i) => airing((i + 1) * 2 * hour));
    assert.equal(plan(many).length, MAX_AHEAD);
    const second = { ...rule, id: 2, anyChannel: true };
    const one = plan([airing(6 * hour)], [second, rule]);
    assert.equal(one.length, 1);
    assert.equal(one[0]!.rule.id, 1);
});

test("keeping the newest few names the older ones", () => {
    assert.deepEqual(beyondKeep([1, 2, 3], 0), []);
    assert.deepEqual(beyondKeep([2, 4, 1, 3], 2), [2, 1]);
    assert.deepEqual(beyondKeep([1], 3), []);
});

function airingKeyOf(a: SeriesAiring): string {
    return `${a.channelId}@${a.start}`;
}
