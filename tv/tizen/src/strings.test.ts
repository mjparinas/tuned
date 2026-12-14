import assert from "node:assert/strict";
import { test } from "node:test";
import { CAPTION_EDGES, CAPTION_FONTS } from "@tuned/shared/captions";
import { LANGUAGES, missingKeys } from "@tuned/shared/i18n";
import { seconds } from "@tuned/shared/subtitleOffset";
import { en } from "./strings/en.ts";
import { CONTINUE_EDIT } from "@tuned/shared/strings/continue-edit";
import { TRANSLATIONS } from "./strings.ts";

// As Android Lint's MissingTranslation: every line in English is in every language (docs/decisions/languages.md).
test("every language has every line English has", () => {
    for (const language of LANGUAGES) assert.deepEqual(missingKeys(en, TRANSLATIONS[language]), [], language);
});

test("Continue watching › Edit reads in every language", () => {
    for (const language of LANGUAGES) {
        const w = CONTINUE_EDIT[language];
        assert.deepEqual(missingKeys(CONTINUE_EDIT.en, w), [], language);
        for (const text of [
            w.continueRemoveNamed("Harbour Town"),
            w.continueClearAll,
            w.continueClearTitle,
            w.continueClearBody,
            w.continueClear,
        ]) {
            assert.ok(text.trim().length > 0, `${language}: empty line`);
            assert.ok(!/undefined|NaN|\$\{/.test(text), `${language}: ${text}`);
        }
        assert.match(w.continueRemoveNamed("Harbour Town"), /Harbour Town/, language);
        assert.match(w.continueClearBody, /Tuned/, language);
        assert.ok(TRANSLATIONS[language].continueEdit.trim(), language);
    }
});

test("every line reads in every language, with Tuned and Premium left as they are", () => {
    for (const language of LANGUAGES) {
        const t = TRANSLATIONS[language];
        const texts = [
            t.noContent,
            t.signInDigits("12"),
            t.codeExpiresIn(5),
            t.stepOf(2, 3),
            t.resume("12:34"),
            t.season(2),
            t.episodeNumber(3),
            t.upToDate(t.minutesAgo(5)),
            t.continueWatching,
            t.sortButton(t.sortNames.year),
            t.hide247Hint,
            t.tuning(1, 3),
            t.onChannels(2),
            t.seconds(8),
            t.reminderNow("Title", "Channel"),
            t.rating(8.2),
            t.accountSignedIn("a@b.c"),
            t.track(0),
            t.hoursAgo(2),
            t.skipIntro,
            t.nextEpisode,
            t.speedLabel(1),
            t.speedLabel(1.5),
            t.autoPlayNext,
            t.skipIntroSetting,
            t.skipRecap,
            t.skipRecapSetting,
            t.skipCredits,
            t.upNextIn(8),
            t.playNow,
            t.skipCreditsSetting,
            t.skipIntroOff,
            ...["s:40", "m:1", "m:3", "m:22", "h:1", "h:5"].map((eta) => t.left(eta)),
            ...Object.values(t.steps),
            ...Object.values(t.loadFailed),
            t.timingLater(seconds(1500)),
            t.timingEarlier(seconds(-100)),
            ...Object.values(t.timingSteps),
            ...CAPTION_FONTS.map((font) => t.captionFonts[font]),
            ...CAPTION_EDGES.map((edge) => t.captionEdges[edge]),
        ];
        for (const text of texts) {
            assert.ok(text.trim().length > 0, `${language}: empty line`);
            assert.ok(!/undefined|NaN|\$\{/.test(text), `${language}: ${text}`);
        }
        assert.match(t.noContent, /Tuned/, language);
        assert.equal(t.accountPremium, "Premium", language);
        if (language !== "en") assert.notEqual(t.settings, en.settings, language);
    }
});

test("subtitle timing reads its seconds in the language's own decimal mark", () => {
    assert.equal(en.timingLater(seconds(1500)), "Subtitles 1.5 s later");
    assert.equal(TRANSLATIONS.de.timingEarlier(seconds(-1500)), "Untertitel 1,5 s früher");
    assert.equal(TRANSLATIONS.zh.timingLater(seconds(100)), "字幕延后 0.1 秒");
});

test("English says Movies, never Films", () => {
    assert.ok(!JSON.stringify(en).includes("Film"));
});
