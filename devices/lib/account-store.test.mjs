import { test } from "node:test";
import assert from "node:assert/strict";
import { backupBlobParts } from "./account-store.mjs";
import { blobKey } from "./blobs.mjs";

test("each backup save gets its own R2 key, even for the same version", () => {
    const a = backupBlobParts("acct", 1314);
    const b = backupBlobParts("acct", 1314);
    assert.equal(a[0], "acct");
    assert.match(a[1], /^1314-[0-9a-f-]{36}$/i);
    assert.notEqual(a[1], b[1]);
    assert.notEqual(blobKey("backups", ...a), blobKey("backups", ...b));
});
