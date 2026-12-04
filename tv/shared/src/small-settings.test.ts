// The smaller settings both TV apps share with Android (docs/decisions/tv-parity.md › Smaller settings).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    cycleChoice,
    DEFAULT_SMALL_SETTINGS,
    refreshDue,
    SMALL_SETTING_CHOICES,
    SMALL_SETTING_KEYS,
    SMALL_SETTINGS,
    smallSettingKeysIn,
    smallSettings,
    stepChoice,
} from "./small-settings.ts";

test("the defaults are Android's, and each is one of its row's choices", () => {
    assert.deepEqual(DEFAULT_SMALL_SETTINGS, { recordPaddingMin: 2, reminderLeadMin: 5, guideDays: 3, playlistRefreshHours: 12 });
    for (const name of SMALL_SETTINGS) assert.ok(SMALL_SETTING_CHOICES[name].includes(DEFAULT_SMALL_SETTINGS[name]), name);
});

test("the stored key names are Android's and never change", () => {
    assert.deepEqual(SMALL_SETTING_KEYS, {
        recordPaddingMin: "record_padding_minutes",
        reminderLeadMin: "reminder_lead_minutes",
        guideDays: "guide_days",
        playlistRefreshHours: "playlist_refresh_hours",
    });
});

test("saved values are kept when on offer and put back to the default when not", () => {
    assert.deepEqual(smallSettings({ recordPaddingMin: 10, reminderLeadMin: 0, guideDays: 7, playlistRefreshHours: 0 }), {
        recordPaddingMin: 10,
        reminderLeadMin: 0,
        guideDays: 7,
        playlistRefreshHours: 0,
    });
    assert.deepEqual(
        smallSettings({ recordPaddingMin: 3, reminderLeadMin: "5", guideDays: 4, playlistRefreshHours: -1 }),
        DEFAULT_SMALL_SETTINGS,
    );
    assert.deepEqual(smallSettings(null), DEFAULT_SMALL_SETTINGS);
});

test("a change names the backup keys it touched", () => {
    assert.deepEqual(smallSettingKeysIn({ guideDays: 5, hide247: true }), ["guide_days"]);
    assert.deepEqual(smallSettingKeysIn({ hide247: true }), []);
});

test("left and right step through the choices and stop at the ends; OK goes round", () => {
    const days = SMALL_SETTING_CHOICES.guideDays;
    assert.equal(stepChoice(days, 3, 1), 5);
    assert.equal(stepChoice(days, 3, -1), 2);
    assert.equal(stepChoice(days, 7, 1), 7);
    assert.equal(stepChoice(days, 1, -1), 1);
    // A value from somewhere else goes to the nearest choice that way.
    assert.equal(stepChoice(days, 4, 1), 5);
    assert.equal(stepChoice(days, 4, -1), 3);
    assert.equal(cycleChoice(days, 5), 7);
    assert.equal(cycleChoice(days, 7), 1);
});

test("a refresh is due after the chosen hours, and never when it's off", () => {
    const hour = 3_600_000;
    assert.equal(refreshDue(0, 12, 13 * hour), true);
    assert.equal(refreshDue(0, 12, 11 * hour), false);
    assert.equal(refreshDue(0, 0, 1000 * hour), false);
});
