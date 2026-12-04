// Mirrors core's RegionLanguagesTest, so a country hidden on the phone hides the same streams on a TV.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    effectiveHidden,
    following,
    groupByLanguage,
    hiddenRegionSet,
    hiddenRegionsFrom,
    LANGUAGE_TAGS,
    languageOf,
    NO_COUNTRY,
    regionCounts,
    setLanguageShown,
    setRegionShown,
    withoutHiddenRegions,
} from "./regions.ts";
import { regionDisplayName, regionRows } from "./region-names.ts";

const sorted = (s: Iterable<string>) => [...s].sort();

test("English covers the English-speaking tags", () => {
    for (const tag of ["EN", "US", "UK", "CA", "AU", "IE", "NZ"]) assert.equal(languageOf(tag), "en");
});

test("countries with several languages belong to none", () => {
    for (const tag of ["BE", "CH", "IN", "XYZ"]) assert.equal(languageOf(tag), null);
});

test("groups only the tags the playlist has", () => {
    assert.deepEqual(groupByLanguage(["US", "FR", "UK", "BE", "MX"]), [
        { code: "en", tags: ["UK", "US"] },
        { code: "es", tags: ["MX"] },
        { code: "fr", tags: ["FR"] },
    ]);
});

test("English films show with only Canada and the United States on", () => {
    const seen = ["EN", "US", "CA", "UK", "FR", "IN", "none"];
    const hidden = ["EN", "UK", "FR", "IN", "none"];
    assert.deepEqual(sorted(effectiveHidden(hidden, seen)), sorted(["UK", "FR", "IN", "none"]));
});

test("English hides when every English country is off", () => {
    assert.deepEqual(sorted(effectiveHidden(["US", "CA"], ["EN", "US", "CA", "FR"])), ["CA", "EN", "US"]);
});

test("English keeps its own switch when no English country is there", () => {
    assert.deepEqual(sorted(effectiveHidden(["EN"], ["EN", "FR"])), ["EN"]);
    assert.deepEqual(sorted(effectiveHidden([], ["EN", "FR"])), []);
});

test("other tags are left as they are", () => {
    const hidden = ["ES", "LAT", "AR"];
    assert.deepEqual(sorted(effectiveHidden(hidden, ["ES", "MX", "LAT", "FR", "AR", "SA"])), sorted(hidden));
});

test("EN follows exactly the English-speaking countries of the language table", () => {
    assert.deepEqual(sorted(effectiveHidden(["US", "UK", "CA", "AU", "IE", "NZ"], LANGUAGE_TAGS.en)), sorted(LANGUAGE_TAGS.en));
});

test("only English follows when a country of it is there", () => {
    assert.deepEqual(sorted(following(["EN", "US", "FR"])), ["EN"]);
    assert.deepEqual(sorted(following(["EN", "FR"])), []);
    assert.deepEqual(sorted(following(["US", "ES", "MX", "LAT"])), []);
});

test("lists drop hidden countries and streams with no country", () => {
    const items = [
        { id: 1, region: "US" },
        { id: 2, region: "FR" },
        { id: 3, region: null },
        { id: 4, region: "EN" },
    ];
    const seen = regionCounts(items, (i) => i.region).keys();
    const hidden = hiddenRegionSet(["FR", NO_COUNTRY, "EN"], seen);
    // EN follows the United States, which is on, so films filed under "EN" stay.
    assert.deepEqual(
        withoutHiddenRegions(items, hidden, (i) => i.region).map((i) => i.id),
        [1, 4],
    );
    assert.equal(withoutHiddenRegions(items, hiddenRegionSet([], seen), (i) => i.region).length, 4);
});

test("a language switch turns all its tags together, a country only itself", () => {
    assert.deepEqual(setLanguageShown(["FR"], ["EN", "UK", "US"], false), ["EN", "FR", "UK", "US"]);
    assert.deepEqual(setLanguageShown(["EN", "FR", "US"], ["EN", "US"], true), ["FR"]);
    assert.deepEqual(setRegionShown(["FR"], "CA", false), ["CA", "FR"]);
    assert.deepEqual(setRegionShown(["CA", "FR"], "CA", true), ["FR"]);
});

test("Settings rows: languages first, countries A to Z, EN folded into English, No country last", () => {
    const counts = new Map([
        ["US", 10],
        ["CA", 4],
        ["EN", 7],
        ["FR", 3],
        ["BE", 2],
        [NO_COUNTRY, 5],
    ]);
    const names = { region: (t: string) => regionDisplayName(t, "en"), language: (c: string) => c.toUpperCase(), none: "No country" };
    const rows = regionRows(counts, ["CA", "DE"], names);
    assert.deepEqual(
        rows.languages.map((l) => [l.code, l.tags, l.on, l.partial, l.streams]),
        [
            ["en", ["CA", "EN", "US"], false, true, 21],
            ["de", ["DE"], false, false, 0],
            ["fr", ["FR"], true, false, 3],
        ],
    );
    assert.deepEqual(
        rows.countries.map((c) => [c.tag, c.on, c.streams]),
        [
            ["BE", true, 2],
            ["CA", false, 4],
            ["FR", true, 3],
            ["DE", false, 0],
            ["US", true, 10],
            [NO_COUNTRY, true, 5],
        ],
    );
    assert.ok(rows.all.includes("DE"), "a hidden tag the playlist lost keeps its switch");
});

test("Settings search finds names and tags, ignoring case and accents", () => {
    const counts = new Map([
        ["US", 1],
        ["FR", 1],
        [NO_COUNTRY, 1],
    ]);
    const names = { region: (t: string) => regionDisplayName(t, "en"), language: (c: string) => c, none: "No country" };
    const rows = regionRows(counts, [], names, "fra");
    assert.deepEqual(
        rows.countries.map((c) => c.tag),
        ["FR"],
    );
    assert.deepEqual(rows.languages, []);
    assert.deepEqual(
        regionRows(counts, [], names, "us").countries.map((c) => c.tag),
        ["US"],
    );
});

test("names read the tags providers use", () => {
    assert.equal(regionDisplayName("UK", "en"), "United Kingdom");
    assert.equal(regionDisplayName("LAT", "fr"), "Latino");
    assert.equal(regionDisplayName("CA"), "Canada");
});

test("a stored list keeps only text", () => {
    assert.deepEqual(hiddenRegionsFrom(["US", 3, "", null, "none"]), ["US", "none"]);
    assert.deepEqual(hiddenRegionsFrom("US"), []);
});
