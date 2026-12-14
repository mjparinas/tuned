import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES, missingKeys, type Language } from "./i18n.ts";
import { ar } from "./strings/ar.ts";
import { CHANNEL_HEALTH_COPY } from "./strings/channel-health-copy.ts";
import { CONTINUE_EDIT } from "./strings/continue-edit.ts";
import { de } from "./strings/de.ts";
import { en, type SharedStrings } from "./strings/en.ts";
import { es } from "./strings/es.ts";
import { fr } from "./strings/fr.ts";
import { GUIDE_FIX_COPY } from "./strings/guide-fix-copy.ts";
import { hi } from "./strings/hi.ts";
import { it } from "./strings/it.ts";
import { ORDER_GROUPS_COPY } from "./strings/order-groups-copy.ts";
import { pl } from "./strings/pl.ts";
import { pt } from "./strings/pt.ts";
import { REGIONS_COPY } from "./strings/regions-copy.ts";
import { ru } from "./strings/ru.ts";
import { SMALL_SETTINGS_COPY } from "./strings/small-settings-copy.ts";
import { tr } from "./strings/tr.ts";
import { zh } from "./strings/zh.ts";

const SHARED: Record<Language, SharedStrings> = { en, es, pt, fr, de, it, tr, ru, pl, ar, hi, zh };

test("shared base strings have every English key in all 12 languages", () => {
    for (const language of LANGUAGES) {
        const pack = SHARED[language];
        assert.deepEqual(missingKeys(en, pack), [], language);
        assert.match(pack.noContent, /Tuned/, language);
        if (language !== "en") assert.notEqual(pack.settings, en.settings, language);
    }
});

test("shared English strings say Movies, never Films", () => {
    assert.ok(!JSON.stringify(en).match(/[Ff]ilm/));
});

test("every shared feature copy table has every English key in all 12 languages", () => {
    const tables: Array<[string, Record<Language, Record<string, unknown>>]> = [
        ["CHANNEL_HEALTH_COPY", CHANNEL_HEALTH_COPY as unknown as Record<Language, Record<string, unknown>>],
        ["CONTINUE_EDIT", CONTINUE_EDIT as unknown as Record<Language, Record<string, unknown>>],
        ["GUIDE_FIX_COPY", GUIDE_FIX_COPY as unknown as Record<Language, Record<string, unknown>>],
        ["ORDER_GROUPS_COPY", ORDER_GROUPS_COPY as unknown as Record<Language, Record<string, unknown>>],
        ["REGIONS_COPY", REGIONS_COPY as unknown as Record<Language, Record<string, unknown>>],
        ["SMALL_SETTINGS_COPY", SMALL_SETTINGS_COPY as unknown as Record<Language, Record<string, unknown>>],
    ];
    for (const [name, table] of tables) {
        for (const language of LANGUAGES) {
            assert.deepEqual(missingKeys(table.en, table[language]), [], `${name}.${language}`);
        }
    }
});
