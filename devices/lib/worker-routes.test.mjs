import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../worker.mjs";
import { bindWorkerEnv } from "./runtime.mjs";

const here = dirname(fileURLToPath(import.meta.url));

test("every Vercel API file is on the Worker route table", () => {
    const source = readFileSync(join(here, "../worker.mjs"), "utf8");
    for (const path of [
        "/api/backup",
        "/api/auth/callback",
        "/api/stripe/webhook",
        "/api/cron/admin",
        "/api/account/channels",
        "/api/review/playlist",
    ]) {
        assert.match(source, new RegExp(`"${path}"`));
    }
    assert.match(source, /\/api\/admin\//);
});

test("download redirects to Google Play and unknown API paths 404", async () => {
    bindWorkerEnv({ CRON_SECRET: "s", TUNED_ENV: "preview" });
    const download = await worker.fetch(new Request("https://www.tunedplayer.com/download"), {
        ASSETS: { fetch: async () => new Response("asset") },
    });
    assert.equal(download.status, 302);
    assert.equal(download.headers.get("location"), "https://play.google.com/store/apps/details?id=com.tunedplayer.app");

    const missing = await worker.fetch(new Request("https://www.tunedplayer.com/api/does-not-exist"), {
        ASSETS: { fetch: async () => new Response("asset") },
    });
    assert.equal(missing.status, 404);

    const asset = await worker.fetch(new Request("https://www.tunedplayer.com/account"), {
        ASSETS: { fetch: async () => new Response("account") },
    });
    assert.equal(await asset.text(), "account");
});

test("page CSP allows Cloudflare Web Analytics and refuses inline scripts", async () => {
    bindWorkerEnv({ TUNED_ENV: "preview" });
    const page = await worker.fetch(new Request("https://www.tunedplayer.com/"), {
        ASSETS: { fetch: async () => new Response("<html></html>") },
    });
    const csp = page.headers.get("content-security-policy") ?? "";
    assert.match(csp, /script-src 'self' https:\/\/static\.cloudflareinsights\.com/);
    assert.match(csp, /connect-src 'self' https:\/\/cloudflareinsights\.com/);
    assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp), "inline scripts stay refused");
    assert.match(csp, /object-src 'none'/);
});

test("cron import refuses a missing secret", async () => {
    bindWorkerEnv({ CRON_SECRET: "secret" });
    const denied = await worker.fetch(new Request("https://www.tunedplayer.com/api/cron/redis-import", { method: "POST", body: "{}" }), {});
    assert.equal(denied.status, 401);
});
