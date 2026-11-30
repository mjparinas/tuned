// VOD catalog lists (lib/catalog-lists.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { MAX_GZIPPED_BYTES, readUpload } from "./catalog-lists.mjs";

const gz = (value) => gzipSync(typeof value === "string" ? value : JSON.stringify(value));
const good = {
    v: 1,
    playlist: "74d5b50ccf496f21",
    savedAt: 1,
    part: "all",
    movies: [["Dune", "Sci-Fi", "", "http://p/movie/{login}/1.mp4", "US", 0, 10, 2021, 0, 0]],
    shows: [["Lost", "Drama", "", "US", 0, 20, 2004, 0, 0, 1]],
};

test("a catalog from the app is read with its counts", () => {
    assert.deepEqual(readUpload(gz(good)), { playlist: good.playlist, part: "all", movies: 1, shows: 1 });
});

test("a movies-only shard leaves shows empty", () => {
    const shard = { ...good, part: "movies", shows: [] };
    assert.deepEqual(readUpload(gz(shard)), { playlist: good.playlist, part: "movies", movies: 1, shows: 0 });
});

test("anything else is turned away", () => {
    assert.equal(readUpload(Buffer.alloc(0)).error, "bad request");
    assert.equal(readUpload(gz({ ...good, v: 2 })).error, "bad request");
    assert.equal(readUpload(gz({ ...good, part: "episodes" })).error, "bad request");
    assert.equal(readUpload(gz({ ...good, part: "movies" })).error, "bad request");
    assert.equal(readUpload(gz({ ...good, movies: [["Dune"]] })).error, "bad request");
    assert.equal(readUpload(Buffer.alloc(MAX_GZIPPED_BYTES + 1)).error, "too large");
});
