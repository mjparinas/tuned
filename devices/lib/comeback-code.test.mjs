import { test } from "node:test";
import assert from "node:assert/strict";
import { COMEBACK_CODE } from "./premium-retention.mjs";
import { COMEBACK_CODE_SPEC } from "./comeback-code.mjs";
import { normalizeCode } from "./admin/codes.mjs";

test("the comeback spec matches the email constant", () => {
    assert.equal(COMEBACK_CODE_SPEC.code, COMEBACK_CODE);
    assert.equal(COMEBACK_CODE_SPEC.kind, "premium_yearly");
    assert.equal(normalizeCode(COMEBACK_CODE_SPEC.code), COMEBACK_CODE);
});
