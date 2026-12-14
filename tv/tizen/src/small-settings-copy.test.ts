import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES, missingKeys } from "@tuned/shared/i18n";
import { SMALL_SETTINGS_COPY } from "@tuned/shared/strings/small-settings-copy";

test("every language has every smaller-settings and settings-search line", () => {
    for (const language of LANGUAGES) {
        const w = SMALL_SETTINGS_COPY[language];
        assert.deepEqual(missingKeys(SMALL_SETTINGS_COPY.en, w), [], language);
        for (const text of [
            w.recordPadding,
            w.recordPaddingOff,
            w.recordPaddingMin(1),
            w.recordPaddingMin(5),
            w.reminderLead,
            w.reminderAtStart,
            w.reminderMinBefore(1),
            w.reminderMinBefore(5),
            w.guideDays,
            w.days(1),
            w.days(3),
            w.refreshEvery,
            w.refreshOff,
            w.refreshEveryHours(1),
            w.refreshEveryHours(12),
            w.searchSettings,
            w.searchSettingsNothing("guide"),
        ]) {
            assert.ok(text.trim().length > 0, `${language}: empty line`);
            assert.ok(!/undefined|NaN|\$\{/.test(text), `${language}: ${text}`);
        }
        assert.match(w.searchSettingsNothing("guide"), /guide/, language);
    }
});
