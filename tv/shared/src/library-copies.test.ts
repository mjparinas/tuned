// Cases of core/LibraryCopiesTest.kt for the TV shared port.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "./i18n.ts";
import {
    firstOfEachTitle,
    hiddenSiblingIds,
    libraryKey,
    mergeFilmSources,
    pickRep,
    picture,
    PICTURE_FHD,
    PICTURE_HD,
    PICTURE_UHD,
    qualityGroups,
    sameTitle,
    sourceLabel,
    withoutHiddenCopies,
    type LibrarySource,
} from "./library-copies.ts";
import { LIBRARY_COPIES_WORDS } from "./library-copies-strings.ts";

interface Row {
    id: string;
    name: string;
    year: number | null;
    order: number;
}

const row = (id: string, name: string, year: number | null = null, order = 0): Row => ({ id, name, year, order });

test("quality and language tags do not split a film", () => {
    assert.equal(libraryKey("EN - Dune (2021) 4K"), libraryKey("Dune (2021) FHD"));
    assert.equal(sameTitle("EN - Dune (2021) 4K", null, "Dune FHD", 2021), true);
});

test("a different year is a different film", () => {
    assert.equal(sameTitle("Dune (1984)", null, "Dune (2021)", null), false);
    assert.ok(libraryKey("Up").length > 0);
    assert.equal(sameTitle("Dune", 1984, "Dune", 2021), false);
});

test("pickRep prefers the sharpest then playlist order", () => {
    const rows = [row("1", "Dune HD", null, 1), row("2", "Dune 4K", null, 9), row("3", "Dune FHD", null, 2)];
    assert.equal(
        pickRep(
            rows,
            (r) => r.name,
            (r) => r.order,
        )?.id,
        "2",
    );
    const tied = [row("4", "Heat HD", null, 5), row("5", "Heat HD", null, 2)];
    assert.equal(
        pickRep(
            tied,
            (r) => r.name,
            (r) => r.order,
        )?.id,
        "5",
    );
});

test("qualityGroups hide siblings and leave singles alone", () => {
    const rows = [row("1", "Dune (2021)"), row("2", "Dune (2021) 4K"), row("3", "Arrival (2016)"), row("4", "Heat")];
    const groups = qualityGroups(
        rows,
        (r) => r.name,
        (r) => r.year,
        (r) => r.order,
        (r) => r.id,
    );
    assert.equal(groups.length, 1);
    assert.deepEqual(new Set(groups[0]!.map((r) => r.id)), new Set(["1", "2"]));
    assert.equal(groups[0]![0]!.id, "2");
});

test("picture reads trailing quality tags", () => {
    assert.equal(picture("US| ESPN FHD"), PICTURE_FHD);
    assert.equal(picture("US| ESPN HD"), PICTURE_HD);
    assert.equal(picture("US| ESPN UHD 8K"), PICTURE_UHD);
    assert.equal(picture("Dune (2021) 4K"), PICTURE_UHD);
});

test("browse hides siblings unless favourited", () => {
    const rows = [row("1", "Dune (2021)"), row("2", "Dune (2021) 4K"), row("3", "Heat")];
    const hidden = hiddenSiblingIds(
        rows,
        (r) => r.name,
        (r) => r.year,
        (r) => r.order,
        (r) => r.id,
    );
    assert.deepEqual([...hidden], ["1"]);
    assert.deepEqual(
        withoutHiddenCopies(rows, hidden, (r) => r.id).map((r) => r.id),
        ["2", "3"],
    );
    assert.deepEqual(
        withoutHiddenCopies(rows, hidden, (r) => r.id, new Set(["1"])).map((r) => r.id),
        ["1", "2", "3"],
    );
});

test("Continue watching keeps one row per title", () => {
    const rows = [row("a", "Dune 4K"), row("b", "Dune FHD"), row("c", "Heat")];
    assert.deepEqual(
        firstOfEachTitle(
            rows,
            (r) => r.name,
            (r) => r.year,
        ).map((r) => r.id),
        ["a", "c"],
    );
});

test("sourceLabel names playlist and quality", () => {
    const quality = (p: number) => (p === PICTURE_UHD ? "4K" : p === PICTURE_FHD ? "FHD" : "Standard");
    const local: LibrarySource = { itemId: "1", name: "Dune 4K", picture: PICTURE_UHD, playlistId: null, playlistLabel: "" };
    assert.equal(sourceLabel(local, quality, "Dune"), "4K");
    const other: LibrarySource = {
        itemId: "2",
        name: "Dune FHD",
        picture: PICTURE_FHD,
        playlistId: "p2",
        playlistLabel: "Home",
    };
    assert.equal(sourceLabel(other, quality, "Dune"), "Home · FHD");
    assert.deepEqual(
        mergeFilmSources([local], [other]).map((s) => s.itemId),
        ["1", "2"],
    );
});

test("Play from words are in every TV language", () => {
    for (const lang of LANGUAGES) {
        const w = LIBRARY_COPIES_WORDS[lang];
        assert.ok(w, lang);
        assert.ok(w.playFrom.trim(), `${lang}.playFrom`);
        assert.ok(w.switchingFrom("Home").includes("Home"), `${lang}.switchingFrom`);
        assert.equal(w.quality(PICTURE_UHD), "4K");
        assert.ok(w.quality(1).trim(), `${lang}.quality`);
    }
});
