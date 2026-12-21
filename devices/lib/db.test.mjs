import { test } from "node:test";
import assert from "node:assert/strict";
import { sinceDays, toSqlite } from "./db.mjs";
import { blobKey, isBlobRef } from "./blobs.mjs";

test("Postgres placeholders become SQLite numbered ones, and casts drop", () => {
    assert.equal(toSqlite("SELECT * FROM t WHERE id = $1 AND n = $2::int"), "SELECT * FROM t WHERE id = ?1 AND n = ?2");
    assert.equal(toSqlite("WHERE a = $1 AND b = $1"), "WHERE a = ?1 AND b = ?1");
});

test("sinceDays is an ISO bound SQLite can compare as text", () => {
    assert.match(sinceDays(7), /'-7 days'/);
});

test("R2 keys stay unique per account and playlist", () => {
    assert.equal(blobKey("channel_lists", "acct", "play/1"), "channel_lists/acct/play%2F1");
    assert.equal(isBlobRef("r2:channel_lists/acct/p"), true);
    assert.equal(isBlobRef("H4sI"), false);
});
