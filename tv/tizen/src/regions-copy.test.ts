import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES, missingKeys } from "@tuned/shared/i18n";
import { browsePrefs } from "./browse.ts";
import { REGIONS_COPY } from "@tuned/shared/strings/regions-copy";

// Settings › Countries and languages keeps its words beside its lazy screen; every language still has every line.
test("Countries and languages reads in every language", () => {
    for (const language of LANGUAGES) {
        const copy = REGIONS_COPY[language];
        assert.deepEqual(missingKeys(REGIONS_COPY.en, copy), [], language);
        for (const text of [
            copy.regionsCountriesHidden(3),
            copy.regionsCountriesAndOtherHidden(1),
            copy.regionsOtherSummary(copy.regionsStreams(2)),
            copy.regionsLanguagePartial("US, CA", copy.regionsStreams(5)),
            copy.regionsNothing("xyz"),
        ]) {
            assert.ok(text.trim() && !text.includes("undefined") && !text.includes("%"), `${language}: ${text}`);
        }
    }
});

test("hidden countries are kept as saved, anything unreadable dropped", () => {
    assert.deepEqual(browsePrefs({ hiddenRegions: ["FR", "none"] }).hiddenRegions, ["FR", "none"]);
    assert.deepEqual(browsePrefs({ hiddenRegions: "FR" as never }).hiddenRegions, []);
});
