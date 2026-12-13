import assert from "node:assert/strict";
import { test } from "node:test";
import {
    decodeSavedFilters,
    encodeSavedFilters,
    filterLiveQuick,
    groupLanguages,
    liveOffersOf,
    liveQuickEmpty,
    matchesTitleLanguage,
    programmeGenreOf,
    qualityMatches,
    topicMatches,
    type LiveFilterItem,
    type LiveQuick,
} from "./live-filters.ts";

test("topic matching follows Android word rules", () => {
    assert.equal(topicMatches("SPORTS", "US| NFL Sunday Ticket"), true);
    assert.equal(topicMatches("SPORTS", "Sky Sports Main Event"), true);
    assert.equal(topicMatches("NEWS", "BBC News"), true);
    assert.equal(topicMatches("KIDS", "Disney Junior"), true);
    assert.equal(topicMatches("PPV", "PPV UFC 300"), true);
    assert.equal(topicMatches("SPORTS", "Cooking Channel"), false);
});

test("quality matching is whole words", () => {
    assert.equal(qualityMatches("UHD", "Sky Sports Main Event UHD"), true);
    assert.equal(qualityMatches("FHD", "TSN 1 FHD"), true);
    assert.equal(qualityMatches("HD", "CNN HD"), true);
    assert.equal(qualityMatches("HD", "Channel 4"), false);
    assert.equal(qualityMatches("SD", "ESPN SD"), true);
});

test("programme genre from guide category or versus title", () => {
    assert.equal(programmeGenreOf(["Sports event"], "Whatever"), "SPORTS");
    assert.equal(programmeGenreOf(["Movie"], "Drama night"), "MOVIES");
    assert.equal(programmeGenreOf([], "Leafs vs Canadiens"), "SPORTS");
    assert.equal(programmeGenreOf([], "Evening news"), null);
});

test("language grouping of region tags", () => {
    assert.deepEqual(groupLanguages(["US", "CA", "FR", "MX"]), [
        { code: "en", tags: ["CA", "US"] },
        { code: "es", tags: ["MX"] },
        { code: "fr", tags: ["FR"] },
    ]);
});

test("filterLiveQuick narrows by topic, place, quality and flags", () => {
    const items: LiveFilterItem[] = [
        { name: "US| ESPN HD", group: "US Sports", region: "US", hasGuide: true, hasCatchUp: true, recentlyWatched: true },
        { name: "UK| BBC News", group: "UK News", region: "UK", hasGuide: true },
        { name: "CA| TSN 1 FHD", group: "CA Sports", region: "CA", adult: false },
        { name: "Adult XXX", group: "Adult", region: "US", adult: true },
    ];
    const sportsUs: LiveQuick = { topic: "SPORTS", place: { kind: "country", tag: "US" }, quality: "HD" };
    assert.deepEqual(
        filterLiveQuick(items, sportsUs, (i) => i).map((i) => i.name),
        ["US| ESPN HD"],
    );
    assert.deepEqual(
        filterLiveQuick(items, { withGuide: true, catchUp: true }, (i) => i).map((i) => i.name),
        ["US| ESPN HD"],
    );
    assert.deepEqual(
        filterLiveQuick(items, { topic: "ADULT" }, (i) => i).map((i) => i.name),
        ["Adult XXX"],
    );
    assert.deepEqual(
        filterLiveQuick(items, { place: { kind: "language", code: "en", tags: ["US", "UK", "CA"] }, topic: "NEWS" }, (i) => i).map(
            (i) => i.name,
        ),
        ["UK| BBC News"],
    );
});

test("offers list qualities, regions and flags present in the playlist", () => {
    const offers = liveOffersOf([
        { name: "ESPN UHD", group: "Sports", region: "US", hasGuide: true, onNowGenre: "SPORTS" },
        { name: "CNN HD", group: "News", region: "US", hasCatchUp: true, recentlyWatched: true },
    ]);
    assert.equal(offers.qualities.has("UHD"), true);
    assert.equal(offers.qualities.has("HD"), true);
    assert.equal(offers.guide, true);
    assert.equal(offers.catchUp, true);
    assert.equal(offers.watched, true);
    assert.deepEqual(offers.regions, ["US"]);
    assert.equal(offers.onNow.has("SPORTS"), true);
});

test("SavedFilters round-trip skips Adult and All chips", () => {
    const saved = {
        chips: { live: "g:UK Sports", movie: "fav" } as const,
        live: {
            topic: "SPORTS" as const,
            place: { kind: "country" as const, tag: "CA" },
            quality: "HD" as const,
            withGuide: true,
            catchUp: false,
            watched: true,
        },
        languages: {
            movie: { kind: "language" as const, code: "en", tags: ["CA", "US"] },
            series: { kind: "language" as const, code: "fr", tags: ["FR"] },
        },
    };
    const back = decodeSavedFilters(encodeSavedFilters(saved));
    assert.equal(back.chips.live, "g:UK Sports");
    assert.equal(back.chips.movie, "fav");
    assert.equal(back.live.topic, "SPORTS");
    assert.deepEqual(back.live.place, { kind: "country", tag: "CA" });
    assert.equal(back.live.quality, "HD");
    assert.equal(back.live.withGuide, true);
    assert.equal(back.live.watched, true);
    assert.deepEqual(back.languages?.movie, { kind: "language", code: "en", tags: ["CA", "US"] });
    assert.deepEqual(back.languages?.series, { kind: "language", code: "fr", tags: ["FR"] });

    const adult = decodeSavedFilters(encodeSavedFilters({ chips: {}, live: { topic: "ADULT", withGuide: true } }));
    assert.equal(adult.live.topic, null);
    assert.equal(adult.live.withGuide, true);
    assert.equal(liveQuickEmpty({}), true);
    assert.deepEqual(decodeSavedFilters(null), { chips: {}, live: {} });
    assert.deepEqual(decodeSavedFilters("{not json"), { chips: {}, live: {} });
});

test("SavedFilters keep Movies' and Shows' genres apart, as Android stores them", () => {
    const back = decodeSavedFilters(encodeSavedFilters({ chips: {}, live: {}, movieGenres: ["COMEDY", "ACTION"], showGenres: ["CRIME"] }));
    assert.deepEqual(back.movieGenres, ["ACTION", "COMEDY"]);
    assert.deepEqual(back.showGenres, ["CRIME"]);
    // Android's own text (SavedFilters.Stored) reads the same; a genre since removed is dropped.
    const android = decodeSavedFilters('{"chips":{"1":"fav"},"movieGenres":["DRAMA","NO_SUCH"]}');
    assert.deepEqual(android.movieGenres, ["DRAMA"]);
    assert.deepEqual(android.showGenres, []);
});

test("matchesTitleLanguage keeps only the language's tags", () => {
    const en = { kind: "language" as const, code: "en", tags: ["CA", "US"] };
    assert.equal(matchesTitleLanguage("US", en), true);
    assert.equal(matchesTitleLanguage("FR", en), false);
    assert.equal(matchesTitleLanguage(null, en), false);
    assert.equal(matchesTitleLanguage(null, null), true);
});
