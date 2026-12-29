import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const banner = join(dirname(fileURLToPath(import.meta.url)), "..", "docs/play-store/assets/tv-banner-1280x720.png");

test("the Play TV banner is a 1280×720 RGB PNG with no alpha", () => {
    const bytes = readFileSync(banner);
    assert.equal(bytes.subarray(0, 8).toString("binary"), "\x89PNG\r\n\x1a\n");
    assert.equal(bytes.toString("ascii", 12, 16), "IHDR");
    assert.equal(bytes.readUInt32BE(16), 1280);
    assert.equal(bytes.readUInt32BE(20), 720);
    assert.equal(bytes[24], 8); // bit depth
    assert.equal(bytes[25], 2); // colour type 2: RGB, no alpha (Play Console)
});
