import assert from "node:assert/strict";
import { test } from "node:test";
import { GENRE_WORDS, genresChipLabel } from "./genre-strings.ts";
import { LANGUAGES } from "./i18n.ts";
import { TITLE_GENRES } from "./title-genre.ts";

test("genre words cover every language and every TitleGenre", () => {
    for (const lang of LANGUAGES) {
        const w = GENRE_WORDS[lang];
        assert.ok(w.genres.trim(), lang);
        assert.ok(w.title.trim(), lang);
        assert.ok(w.clear.trim(), lang);
        assert.match(w.more("A · B", 1), /1/);
        assert.match(w.progress(2, 10), /2/);
        for (const g of TITLE_GENRES) assert.ok(w.genre(g).trim(), `${lang}.${g}`);
    }
});

test("chip label names the first two genres then +N", () => {
    const w = GENRE_WORDS.en;
    assert.equal(genresChipLabel([], w), "Genres");
    assert.equal(genresChipLabel(["COMEDY"], w), "Comedy");
    assert.equal(genresChipLabel(["ACTION", "COMEDY"], w), "Action · Comedy");
    assert.equal(genresChipLabel(["ACTION", "ANIMATION", "COMEDY"], w), "Action · Animation +1");
});
