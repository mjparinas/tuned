// Matching a Trakt or TMDB title into the playlist, the cases of core/TitleMatchTest.kt.
import assert from "node:assert/strict";
import { test } from "node:test";
import { firstMatch, pickMatches, titleIndex, type Wanted } from "./title-match.ts";

interface Row {
    id: string;
    name: string;
    year: number | null;
}

const row = (id: string, name: string, year: number | null = null): Row => ({ id, name, year });
const w = (title: string, year: number | null = null): Wanted => ({ title, year });
const first = (wanted: Wanted, rows: Row[]) =>
    firstMatch(
        wanted,
        rows,
        (r) => r.name,
        (r) => r.year,
    );

test("provider tags, punctuation and case don't stop a match", () => {
    const rows = [row("1", "EN | Dune Part Two (2024) 4K"), row("2", "Dune")];
    assert.equal(first(w("Dune: Part Two", 2024), rows)?.id, "1");
    assert.equal(first(w("DUNE"), rows)?.id, "2");
});

test("a different year is a different title", () => {
    const rows = [row("1", "Dune (1984)"), row("2", "Dune (2021)")];
    assert.equal(first(w("Dune", 2021), rows)?.id, "2");
    // The provider left the year out: still a match.
    assert.equal(first(w("Dune", 2021), [row("3", "Dune")])?.id, "3");
    // The year saved with the row counts when the name has none.
    assert.equal(first(w("Dune", 2021), [row("4", "Dune", 1984)]), null);
});

test("a longer name is not the same title", () => {
    assert.equal(first(w("Dune"), [row("1", "Dune Part Two")]), null);
    assert.equal(first(w(""), [row("1", "")]), null);
});

test("pick keeps the listed order, each copy once, and stops at the limit", async () => {
    const library: Record<string, Row[]> = {
        Arrival: [row("10", "Arrival (2016)")],
        Heat: [row("11", "Heat")],
        "Heat ": [row("11", "Heat")],
        Up: [row("12", "Up")],
    };
    const wanted = ["Missing", "Heat", "Arrival", "Heat ", "Up"].map((t) => w(t));
    const picked = await pickMatches(
        wanted,
        2,
        (r) => r.id,
        (r) => r.name,
        (r) => r.year,
        (x) => library[x.title] ?? [],
    );
    assert.deepEqual(
        picked.map((r) => r.id),
        ["11", "10"],
    );
});

test("titleIndex finds every copy by its cleaned name", async () => {
    const rows = [row("1", "FR | Le Film (1999)"), row("2", "Le Film"), row("3", "Other")];
    const lookup = titleIndex(rows, (r) => r.name);
    assert.deepEqual(
        lookup(w("le film")).map((r) => r.id),
        ["1", "2"],
    );
    assert.deepEqual(lookup(w("nothing")), []);
});
