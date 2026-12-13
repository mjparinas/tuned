// For you's hero carousel picks, the cases of core/HeroPicksTest.kt.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HERO_MAX, heroPicks } from "./hero-picks.ts";

interface Slide {
    key: string;
    art: boolean;
}

const s = (key: string, art = true): Slide => ({ key, art });
const pick = (sources: Slide[][], max = HERO_MAX) =>
    heroPicks(
        sources,
        (x) => x.key,
        (x) => x.art,
        max,
    ).map((x) => x.key);

test("sources take turns and a title shows once", () => {
    const watching = [s("a"), s("b"), s("c")];
    const favourites = [s("b"), s("d")];
    const popular = [s("e"), s("f"), s("g"), s("h"), s("i")];
    assert.deepEqual(pick([watching, favourites, popular]), ["a", "b", "e", "d", "f", "c", "g", "h"]);
});

test("titles without a picture only fill up to the minimum", () => {
    const plain = [s("p1", false), s("p2", false), s("p3", false)];
    assert.deepEqual(pick([[s("a"), s("b")], plain]), ["a", "b", "p1", "p2"]);
    const many = [1, 2, 3, 4, 5].map((i) => s(`x${i}`));
    assert.deepEqual(pick([many, plain]), ["x1", "x2", "x3", "x4", "x5"]);
});

test("nothing to show is an empty carousel", () => {
    assert.deepEqual(pick([]), []);
    assert.deepEqual(pick([[], []]), []);
});
