// Tuned Helper for Mac from /watch (public/watch/helper.mjs, docs/decisions/web.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
    closeHelper,
    findHelper,
    HELPER_DOWNLOAD,
    HELPER_LATEST,
    helperBases,
    helperFirst,
    helperTries,
    isOutdated,
    openThroughHelper,
    rememberHelperFirst,
    setUsesHelper,
    usesHelper,
} from "../public/watch/helper.mjs";

function memoryStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
    };
}

const answer = (body, ok = true) => ({ ok, json: async () => body });

test("the page's version and download link follow desktop/mac/VERSION", () => {
    const version = readFileSync(new URL("../../desktop/mac/VERSION", import.meta.url), "utf8").trim();
    assert.equal(HELPER_LATEST, version);
    assert.ok(HELPER_DOWNLOAD.endsWith(`/helper-v${version}/TunedHelper.dmg`));
});

test("the helper is looked for on 127.0.0.1 only, https before http on each port pair", () => {
    const bases = helperBases();
    assert.deepEqual(bases.slice(0, 2), ["https://127.0.0.1:47821", "http://127.0.0.1:47822"]);
    assert.equal(bases.length, 6);
    assert.ok(bases.every((b) => new URL(b).hostname === "127.0.0.1"));
});

test("versions compare as numbers", () => {
    assert.equal(isOutdated("0.9.0", "1.0.0"), true);
    assert.equal(isOutdated("1.0.0", "1.0.0"), false);
    assert.equal(isOutdated("1.10.0", "1.9.0"), false);
    assert.equal(isOutdated("dev", "1.0.0"), true);
});

test("findHelper takes the first port that answers as Tuned Helper", async () => {
    const asked = [];
    const fetchImpl = async (url) => {
        asked.push(url);
        if (url.startsWith("https://127.0.0.1:47821")) throw new TypeError("refused");
        if (url.startsWith("http://127.0.0.1:47822")) return answer({ app: "something-else", api: 1 });
        return answer({ app: "tuned-helper", api: 1, version: "0.9.0" });
    };
    const found = await findHelper({ fetchImpl });
    assert.deepEqual(found, { base: "https://127.0.0.1:47831", version: "0.9.0", outdated: true });
    assert.equal(asked.length, 3);
    assert.ok(asked.every((u) => u.endsWith("/hello")));
});

test("findHelper is null when nothing answers", async () => {
    const found = await findHelper({
        fetchImpl: async () => {
            throw new TypeError("refused");
        },
    });
    assert.equal(found, null);
});

test("openThroughHelper sends the link only to the helper and plays its own address", async () => {
    let sent;
    const fetchImpl = async (url, init) => {
        sent = { url, init };
        return answer({ id: "abc", path: "/p/abc/stream.m3u8" });
    };
    const opened = await openThroughHelper("https://127.0.0.1:47821", "http://p.example/live/u/p/1.m3u8", { fetchImpl });
    assert.deepEqual(opened, { ok: true, id: "abc", url: "https://127.0.0.1:47821/p/abc/stream.m3u8" });
    assert.equal(sent.url, "https://127.0.0.1:47821/open");
    assert.equal(sent.init.method, "POST");
    assert.equal(sent.init.credentials, "omit");
    assert.deepEqual(JSON.parse(sent.init.body), { url: "http://p.example/live/u/p/1.m3u8" });
});

test("openThroughHelper refuses an answer that would play somewhere else", async () => {
    const fetchImpl = async () => answer({ id: "abc", path: "//evil.example/x" });
    assert.deepEqual(await openThroughHelper("http://127.0.0.1:47822", "http://p.example/1.ts", { fetchImpl }), { ok: false });
    assert.deepEqual(
        await openThroughHelper("http://127.0.0.1:47822", "http://p.example/1.ts", { fetchImpl: async () => answer({}, false) }),
        {
            ok: false,
        },
    );
});

test("closeHelper hangs up with a keepalive DELETE", () => {
    let sent;
    closeHelper("http://127.0.0.1:47822", "abc", {
        fetchImpl: (url, init) => {
            sent = { url, init };
            return Promise.resolve();
        },
    });
    assert.equal(sent.url, "http://127.0.0.1:47822/p/abc");
    assert.equal(sent.init.method, "DELETE");
    assert.equal(sent.init.keepalive, true);
});

test("tries follow the helper's address", () => {
    const hls = "http://127.0.0.1:47822/p/a/stream.m3u8";
    assert.deepEqual(
        helperTries(hls, true).map((t) => t.how),
        ["native", "hls"],
    );
    assert.deepEqual(
        helperTries(hls, false).map((t) => t.how),
        ["hls", "native"],
    );
    assert.deepEqual(
        helperTries("http://127.0.0.1:47822/p/a/stream.ts").map((t) => t.how),
        ["ts"],
    );
    assert.deepEqual(
        helperTries("http://127.0.0.1:47822/p/a/stream.mp4").map((t) => t.how),
        ["native"],
    );
});

test("using the helper, and which playlists go to it first, are remembered per browser", () => {
    const storage = memoryStorage();
    assert.equal(usesHelper(storage), false);
    setUsesHelper(storage, true);
    assert.equal(usesHelper(storage), true);
    rememberHelperFirst(storage, "12345678901234567890", true);
    assert.equal(helperFirst(storage, "12345678901234567890"), true);
    assert.equal(helperFirst(storage, "other"), false);
    rememberHelperFirst(storage, "12345678901234567890", false);
    assert.equal(helperFirst(storage, "12345678901234567890"), false);
    rememberHelperFirst(storage, "p1", true);
    setUsesHelper(storage, false);
    assert.equal(usesHelper(storage), false);
    assert.equal(helperFirst(storage, "p1"), false, "turning it off forgets the playlists too");
});

test("storage that throws doesn't break the page", () => {
    const broken = {
        getItem() {
            throw new Error("denied");
        },
        setItem() {
            throw new Error("denied");
        },
        removeItem() {
            throw new Error("denied");
        },
    };
    assert.equal(usesHelper(broken), false);
    setUsesHelper(broken, true);
    rememberHelperFirst(broken, "p", true);
    assert.equal(helperFirst(broken, "p"), false);
});
