import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("./retry-once.sh", import.meta.url));

function run(args) {
    return spawnSync(script, args, { encoding: "utf8" });
}

test("passes on the first try", () => {
    const r = run(["true"]);
    assert.equal(r.status, 0);
});

test("retries once then passes", () => {
    const dir = mkdtempSync(join(tmpdir(), "retry-once-"));
    const counter = join(dir, "n");
    writeFileSync(counter, "0");
    try {
        const r = run(["bash", "-c", `n=$(cat "${counter}"); echo $((n+1)) >"${counter}"; test "$(cat "${counter}")" -ge 2`]);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.match(r.stderr + r.stdout, /Failed once; retrying/);
        assert.equal(readFileSync(counter, "utf8").trim(), "2");
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test("fails after the second try", () => {
    const r = run(["false"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr + r.stdout, /Failed once; retrying/);
    assert.match(r.stderr + r.stdout, /Failed after retry/);
});

test("requires a command", () => {
    const r = run([]);
    assert.equal(r.status, 2);
});
