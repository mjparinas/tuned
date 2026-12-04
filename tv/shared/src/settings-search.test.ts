import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesSettingsQuery, settingsWords } from "./settings-search.ts";

test("settingsWords normalizes case, accents and punctuation", () => {
    assert.deepEqual(settingsWords(""), []);
    assert.deepEqual(settingsWords("   "), []);
    assert.deepEqual(settingsWords("  Guide-Days!  "), ["guide", "days"]);
    assert.deepEqual(settingsWords("Télé Québec"), ["tele", "quebec"]);
});

test("matchesSettingsQuery matches every word anywhere across title, summary and section", () => {
    assert.equal(matchesSettingsQuery([], "Anything"), true);
    assert.equal(matchesSettingsQuery(settingsWords("pad"), "Recording padding", "2 min before and after"), true);
    assert.equal(matchesSettingsQuery(settingsWords("remind 5"), "Remind me before a programme", "5 min before"), true);
    assert.equal(matchesSettingsQuery(settingsWords("guide 3"), "Guide days to keep", "3 days"), true);
    assert.equal(matchesSettingsQuery(settingsWords("refresh hours"), "Refresh playlist every", "Every 12 hours"), true);
    assert.equal(matchesSettingsQuery(settingsWords("pure black"), "Appearance", "Pure black background"), true);
    assert.equal(matchesSettingsQuery(settingsWords("sleep timer"), "Guide days to keep", "3 days"), false);
    assert.equal(matchesSettingsQuery(settingsWords("pad"), null, undefined), false);
});
