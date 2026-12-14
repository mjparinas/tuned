import assert from "node:assert/strict";
import test from "node:test";
import {
    decodeLanguages,
    encodeLanguages,
    firstLanguageMatch,
    normalizeLanguages,
    preferredLanguages,
    primaryLanguage,
} from "./language-priority.ts";

test("single value migrates as a one-item list", () => {
    assert.deepEqual(decodeLanguages("fr"), ["fr"]);
    assert.equal(encodeLanguages(["fr"]), "fr");
    assert.deepEqual(decodeLanguages(""), []);
    assert.equal(encodeLanguages([]), "");
    assert.equal(encodeLanguages([""]), "");
});

test("ordered list round-trips and drops duplicates", () => {
    assert.deepEqual(decodeLanguages("en,fr,"), ["en", "fr", ""]);
    assert.equal(encodeLanguages(["en", "fr", ""]), "en,fr,");
    assert.deepEqual(normalizeLanguages([" EN ", "fr", "en", "FR"]), ["en", "fr"]);
    assert.deepEqual(preferredLanguages(["en", "fr", ""]), ["en", "fr"]);
    assert.equal(primaryLanguage(["en", "fr", ""]), "en");
    assert.equal(primaryLanguage(""), "");
});

test("first match wins in priority order", () => {
    const tracks = [{ language: "de" }, { language: "fr" }, { language: "en" }];
    assert.deepEqual(
        firstLanguageMatch(["fr", "en"], tracks, (t) => t.language),
        { language: "fr" },
    );
    assert.deepEqual(
        firstLanguageMatch(["en", "fr"], tracks, (t) => t.language),
        { language: "en" },
    );
    assert.deepEqual(
        firstLanguageMatch("pt,fr", tracks, (t) => t.language),
        { language: "fr" },
    );
    assert.equal(
        firstLanguageMatch(["pt", "it"], tracks, (t) => t.language),
        null,
    );
    assert.equal(
        firstLanguageMatch([], tracks, (t) => t.language),
        null,
    );
    assert.deepEqual(
        firstLanguageMatch(["en"], [{ language: "en-US" }, { language: "fr" }], (t) => t.language),
        { language: "en-US" },
    );
});
