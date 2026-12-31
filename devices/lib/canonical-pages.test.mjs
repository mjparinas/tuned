import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker.mjs";
import { bindWorkerEnv } from "./runtime.mjs";
import { traffic } from "./admin/data.mjs";

const pub = join(dirname(fileURLToPath(import.meta.url)), "../public");
const origin = "https://www.tunedplayer.com";

// Cloudflare's drop-trailing-slash asset handling, as configured in wrangler.jsonc.
const assets = {
    async fetch(request) {
        const url = new URL(request.url);
        const path = url.pathname;
        const clean = path.replace(/\/+$/, "") || "/";
        const alias = clean.replace(/\/index(?:\.html)?$/, "") || "/";
        const isFile = (p) => existsSync(join(pub, p)) && statSync(join(pub, p)).isFile();
        let file = null;
        if (alias === "/") file = "/index.html";
        else if (isFile(`${alias}/index.html`)) file = `${alias}/index.html`;
        else if (isFile(clean)) file = clean;
        else if (isFile(`${clean}.html`)) file = `${clean}.html`;
        if (!file) return new Response("Not found", { status: 404, headers: { "content-type": "text/html" } });
        const served = file.endsWith("/index.html") ? file.slice(0, -"/index.html".length) || "/" : file.replace(/\.html$/, "");
        if (path !== served) {
            if (!file.endsWith(".html")) return new Response("Not found", { status: 404 });
            return new Response(null, { status: 307, headers: { Location: `${served}${url.search}` } });
        }
        const type = file.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream";
        if (request.headers.get("if-none-match") === '"test"') {
            return new Response(null, { status: 304, headers: { "content-type": type } });
        }
        return new Response(request.method === "HEAD" ? null : readFileSync(join(pub, file)), {
            headers: { "content-type": type },
        });
    },
};

const get = (path, options) => {
    bindWorkerEnv({ TUNED_ENV: "preview" });
    return worker.fetch(new Request(`${origin}${path}`, options), { ASSETS: assets });
};

test("every sitemap page is served directly at its canonical address", async () => {
    const sitemap = readFileSync(join(pub, "sitemap.xml"), "utf8");
    const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    assert.ok(urls.length > 1);
    for (const address of urls) {
        const path = new URL(address).pathname;
        const response = await get(path);
        assert.equal(response.status, 200, path);
        const html = await response.text();
        assert.ok(html.includes(`<link rel="canonical" href="${address}" />`), `${path} declares ${address}`);
        assert.equal(response.headers.get("x-robots-tag"), null, path);
        if (path !== "/") {
            const alternate = await get(path.slice(0, -1));
            assert.equal(alternate.status, 308, path);
            assert.equal(alternate.headers.get("location"), path);
        }
    }
});

test("public page aliases redirect to the canonical address and keep query strings", async () => {
    for (const path of ["/blog", "/blog//", "/blog/index", "/blog/index.html", "/blog/index/"]) {
        const response = await get(`${path}?utm_source=email`);
        assert.equal(response.status, 308, path);
        assert.equal(response.headers.get("location"), "/blog/?utm_source=email", path);
    }
    const head = await get("/privacy/", { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    const cached = await get("/blog/", { headers: { "if-none-match": '"test"' } });
    assert.equal(cached.status, 304);
    const alternate = await get("/blog", { headers: { "if-none-match": '"test"' } });
    assert.equal(alternate.status, 308);
});

test("files, missing pages and private pages keep their existing addresses", async () => {
    for (const path of [
        "/",
        "/blog/feed.xml",
        "/llms.txt",
        "/simulator/app.js",
        "/account",
        "/account/channels",
        "/tv",
        "/devices",
        "/watch",
        "/check",
        "/admin",
        "/app/signed-in",
    ]) {
        const response = await get(path);
        assert.equal(response.status, 200, path);
        assert.match(response.headers.get("link") ?? "", /<\/llms\.txt>; rel="describedby"/, `${path} points at llms.txt`);
        if (["/account", "/account/channels", "/tv", "/devices", "/watch", "/check", "/admin", "/app/signed-in"].includes(path)) {
            assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/, path);
        }
    }
    for (const path of ["/blog/does-not-exist", "/blog/does-not-exist/", "/blog/feed.xml/"]) {
        assert.equal((await get(path)).status, 404, path);
    }
    const tv = await get("/tv/");
    assert.equal(tv.status, 307);
    assert.equal(tv.headers.get("location"), "/tv");
});

test("traffic counts combine page views with and without trailing slashes", async () => {
    const db = new DatabaseSync(":memory:");
    try {
        db.exec(`CREATE TABLE page_views (visitor TEXT, kind TEXT, path TEXT, target TEXT, referrer TEXT,
            utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, country TEXT, browser TEXT, os TEXT, device TEXT, at TEXT)`);
        const insert = db.prepare("INSERT INTO page_views (visitor, kind, path, at) VALUES ('v', 'view', ?, ?)");
        for (const path of ["/", "/blog", "/blog/", "/blog/guides/casting", "/blog/guides/casting/", "/account", "/account/"]) {
            insert.run(path, new Date(Date.now() - 1000).toISOString());
        }
        bindWorkerEnv({
            DB: {
                prepare(sql) {
                    const run = (params = []) => ({
                        async all() {
                            return { results: db.prepare(sql).all(...params) };
                        },
                    });
                    return { ...run(), bind: (...params) => run(params) };
                },
            },
        });
        const result = await traffic(7);
        const pages = Object.fromEntries(result.pages.map((p) => [p.label, p.count]));
        assert.deepEqual(pages, { "/": 1, "/blog/": 2, "/blog/guides/casting/": 2, "/account": 2 });
    } finally {
        bindWorkerEnv({});
        db.close();
    }
});
