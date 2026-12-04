import assert from "node:assert/strict";
import { test } from "node:test";
import {
    OFFSETS,
    applyGuideFixChange,
    extraGuidesOf,
    fixedGuideByChannel,
    fixedId,
    guideChannelChoices,
    guideFixesFromBackup,
    isFixed,
    isOffset,
    label,
    programmesForChannel,
    pushGuideFixChange,
    searchGuideChannels,
    shiftProgrammes,
    sourceGuideId,
    totalOffsetMinutes,
} from "./guide-fixes.ts";
import { parseKeepingIds, stringifyKeepingIds } from "./lists.ts";

const big = "9007199254740993";

test("offsets and labels match Android GuideFixes", () => {
    assert.equal(OFFSETS.length, 27);
    assert.ok(isOffset(0));
    assert.ok(isOffset(-30));
    assert.ok(isOffset(60));
    assert.equal(isOffset(15), false);
    assert.equal(label(90), "+1:30");
    assert.equal(label(-120), "−2:00");
    assert.equal(label(0), "0:00");
    assert.ok(isFixed(fixedId(big)));
    assert.equal(isFixed("cnn.us"), false);
});

test("guideFixesFromBackup keeps 64-bit item ids whole", () => {
    const backup = `{"fingerprint":"x","changedAt":1,"copy":{"guideFixes":[{"itemId":${big},"guideId":"tsn1.ca","offsetMinutes":60,"playlistTvgId":"tsn.ca"},{"itemId":12,"guideId":null,"offsetMinutes":0,"playlistTvgId":"x"}]}}`;
    const fixes = guideFixesFromBackup(backup);
    assert.deepEqual(fixes[big], { itemId: big, guideId: "tsn1.ca", offsetMinutes: 60, playlistTvgId: "tsn.ca" });
    assert.equal(fixes["12"], undefined);
    assert.deepEqual(guideFixesFromBackup("not json"), {});
});

test("programmesForChannel remaps, offsets and stacks the whole-guide shift", () => {
    const by = new Map([
        [
            "bbc.uk",
            [
                { start: 1_000, stop: 2_000, title: "A" },
                { start: 2_000, stop: 3_000, title: "B" },
            ],
        ],
        ["cnn.us", [{ start: 5_000, stop: 6_000, title: "C" }]],
    ]);
    const fixes = {
        [big]: { itemId: big, guideId: "bbc.uk", offsetMinutes: 60, playlistTvgId: "cnn.us" },
    };
    const item = { androidId: big, tvgId: "cnn.us" };
    assert.equal(sourceGuideId(item, fixes), "bbc.uk");
    assert.equal(totalOffsetMinutes(big, fixes, 30), 90);
    assert.deepEqual(programmesForChannel(item, by, fixes, 30), [
        { start: 1_000 + 90 * 60_000, stop: 2_000 + 90 * 60_000, title: "A" },
        { start: 2_000 + 90 * 60_000, stop: 3_000 + 90 * 60_000, title: "B" },
    ]);
    assert.deepEqual(programmesForChannel({ androidId: "9", tvgId: "cnn.us" }, by, {}, 0), [{ start: 5_000, stop: 6_000, title: "C" }]);
    assert.equal(shiftProgrammes([{ start: 1, stop: 2 }], 0)[0].start, 1);
});

test("fixedGuideByChannel keys by playlist tvg id for the grid", () => {
    const by = new Map([["src", [{ start: 0, stop: 10 }]]]);
    const channels = [
        { androidId: "1", tvgId: "a" },
        { androidId: "2", tvgId: "b" },
    ];
    const fixes = { "1": { itemId: "1", guideId: "src", offsetMinutes: 0, playlistTvgId: "a" } };
    const map = fixedGuideByChannel(channels, by, fixes, 0);
    assert.equal(map.get("a")?.length, 1);
    assert.equal(map.get("b")?.length, 0);
});

test("applyGuideFixChange writes and clears backup rows with whole ids", () => {
    const copy: Record<string, unknown> = { guideFixes: [] };
    applyGuideFixChange(copy, { op: "set", itemId: big, guideId: "espn.us", offsetMinutes: -30, playlistTvgId: "espn.ca" });
    assert.equal((copy.guideFixes as { itemId: string }[])[0].itemId, `\u0001${big}`);
    applyGuideFixChange(copy, { op: "clear", itemId: big });
    assert.deepEqual(copy.guideFixes, []);
    applyGuideFixChange(copy, { op: "set", itemId: "3", guideId: null, offsetMinutes: 0, playlistTvgId: "x" });
    assert.deepEqual(copy.guideFixes, []);
});

test("pushGuideFixChange retries a conflict then saves", async () => {
    let version = 1;
    let saved: string | null = null;
    const account = {
        backupToChange: async () => ({
            text: stringifyKeepingIds({ fingerprint: "a", changedAt: 1, copy: { guideFixes: [] } }),
            version,
        }),
        saveBackup: async (text: string, base: number) => {
            if (base !== version) return "conflict" as const;
            if (version === 1) {
                version = 2;
                return "conflict" as const;
            }
            saved = text;
            return "ok" as const;
        },
    };
    assert.equal(await pushGuideFixChange(account, { op: "set", itemId: "4", guideId: "x", offsetMinutes: 30, playlistTvgId: "y" }), null);
    const opened = parseKeepingIds(saved!);
    const fixes = guideFixesFromBackup(saved);
    assert.equal(fixes["4"]?.guideId, "x");
    assert.ok(opened && typeof opened === "object");
});

test("guide channel search and extraGuides parsing", () => {
    const choices = guideChannelChoices(
        [
            { name: "CNN", tvgId: "cnn.us" },
            { name: "BBC", tvgId: "bbc.uk" },
            { name: "Fixed", tvgId: fixedId("1") },
        ],
        ["orphan.id"],
    );
    assert.deepEqual(
        searchGuideChannels(choices, "bb").map((c) => c.id),
        ["bbc.uk"],
    );
    assert.ok(choices.some((c) => c.id === "orphan.id"));
    assert.deepEqual(extraGuidesOf({ extraGuides: [" http://a ", "http://a", 3, "http://b"] }), ["http://a", "http://b"]);
});
