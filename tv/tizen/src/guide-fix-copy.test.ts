import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES, missingKeys } from "@tuned/shared/i18n";
import { GUIDE_FIX_COPY } from "@tuned/shared/strings/guide-fix-copy";

test("Guide fix copy reads in every language", () => {
    for (const language of LANGUAGES) {
        const copy = GUIDE_FIX_COPY[language];
        assert.deepEqual(missingKeys(GUIDE_FIX_COPY.en, copy), [], language);
        for (const text of [copy.guideFixTitle, copy.settingsGuideOffset, copy.settingsExtraGuidesPhone, copy.guideFixHint]) {
            assert.ok(text.trim() && !text.includes("undefined"), `${language}: ${text}`);
        }
    }
});
