import assert from "node:assert/strict";
import { test } from "node:test";
import {
    TITLE_GENRES,
    decodeTitleGenres,
    encodeTitleGenres,
    genreBit,
    genreMaskFromMeta,
    genreMaskOf,
    genreMaskOfIds,
    genreMaskOfNames,
    matchesTitleGenres,
} from "./title-genre.ts";

test("bits match Android's TitleGenre and never move", () => {
    assert.equal(TITLE_GENRES.length, 18);
    assert.equal(genreBit("ACTION"), 1);
    assert.equal(genreBit("ANIMATION"), 1 << 2);
    assert.equal(genreBit("COMEDY"), 1 << 3);
    assert.equal(genreBit("SCI_FI"), 1 << 14);
    assert.equal(genreBit("WESTERN"), 1 << 17);
});

test("TMDB ids map to genres, combined show genres to both", () => {
    assert.equal(genreMaskOfIds([28, 16, 35]), genreMaskOf(["ACTION", "ANIMATION", "COMEDY"]));
    assert.equal(genreMaskOfIds([10759]), genreMaskOf(["ACTION", "ADVENTURE"]));
    assert.equal(genreMaskOfIds([10765]), genreMaskOf(["SCI_FI", "FANTASY"]));
    assert.equal(genreMaskOfIds([10762]), genreBit("FAMILY"));
    // TV Movie isn't offered.
    assert.equal(genreMaskOfIds([10770]), 0);
});

test("several genres keep only titles in all of them", () => {
    const chosen = genreMaskOf(["ACTION", "ANIMATION", "COMEDY"]);
    assert.equal(matchesTitleGenres(genreMaskOfIds([28, 16, 35, 10751]), chosen), true);
    assert.equal(matchesTitleGenres(genreMaskOfIds([28, 35]), chosen), false);
    assert.equal(matchesTitleGenres(0, chosen), false);
    assert.equal(matchesTitleGenres(0, 0), true);
});

test("chosen genres round-trip as names, unknown ones dropped", () => {
    assert.deepEqual(encodeTitleGenres(["COMEDY", "ACTION"]), ["ACTION", "COMEDY"]);
    assert.deepEqual(decodeTitleGenres(["COMEDY", "MUSICALS", "ACTION"]), ["ACTION", "COMEDY"]);
    assert.deepEqual(decodeTitleGenres("nope"), []);
});

test("English genre names and meta prefer ids", () => {
    assert.equal(genreMaskOfNames("Action, Comedy"), genreMaskOf(["ACTION", "COMEDY"]));
    assert.equal(genreMaskOfNames(["Sci-Fi & Fantasy", "Kids"]), genreMaskOf(["SCI_FI", "FANTASY", "FAMILY"]));
    assert.equal(genreMaskOfNames("Acción"), 0);
    assert.equal(genreMaskFromMeta([28], ["Comedy"]), genreBit("ACTION"));
    assert.equal(genreMaskFromMeta([], ["Comedy"]), genreBit("COMEDY"));
});
