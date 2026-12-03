import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { fillFromAccountChannels, hideLogin, playlistShareId, readChannelShare, showLogin, writeChannelShare } from "./account-channels.ts";
import type { CryptoLike } from "./platform.ts";
import { fakeFetch } from "./test-fetch.ts";

const crypto = webcrypto as unknown as CryptoLike;

test("playlist share id matches Android's first 16 hex of SHA-256", async () => {
    const id = await playlistShareId(crypto, "http://a.example", "me", "");
    assert.equal(id, createHash("sha256").update("http://a.example\nme\n").digest("hex").slice(0, 16));
    assert.equal(id.length, 16);
});

test("showLogin and hideLogin round-trip Xtream path and query logins", () => {
    const path = "http://a.example/live/{login}/1.ts";
    assert.equal(showLogin(path, "me", "secret"), "http://a.example/live/me/secret/1.ts");
    assert.equal(hideLogin("http://a.example/live/me/secret/1.ts", "me", "secret"), path);

    const query = "http://a.example/get.php?username={user}&password={pass}&type=m3u";
    const filled = showLogin(query, "me", "se cret");
    assert.match(filled, /username=me/);
    assert.match(filled, /password=se(\+|%20)cret/);
    assert.equal(hideLogin(filled, "me", "se cret"), query);
});

test("reads a ChannelShare copy and fills the login", () => {
    const text = writeChannelShare("abc", [
        {
            name: "News",
            group: "UK",
            logo: "http://logo",
            tvgId: "news.uk",
            number: 1,
            url: "http://a.example/live/{login}/1.ts",
            region: "GB",
            adult: false,
            androidId: "123",
        },
    ]);
    const copy = readChannelShare(text, "me", "secret");
    assert.ok(copy);
    assert.equal(copy!.channels.length, 1);
    assert.equal(copy!.channels[0].url, "http://a.example/live/me/secret/1.ts");
    assert.equal(copy!.channels[0].androidId, "123");
    assert.equal(copy!.channels[0].region, "GB");
});

test("fills Live TV from the account when the first download would fail", async () => {
    const payload = writeChannelShare("deadbeefdeadbeef", [
        { name: "One", group: "A", logo: null, tvgId: null, number: 1, url: "http://a.example/live/{login}/1.ts" },
    ]);
    const gzipped = gzipSync(Buffer.from(payload));
    const fetch = fakeFetch((url) => {
        if (url.pathname === "/api/account/channels") {
            return {
                status: 200,
                body: gunzipSync(gzipped).toString("utf8"),
            };
        }
        return { status: 404, body: {} };
    });
    const copy = await fillFromAccountChannels(
        {
            fetch,
            base: "https://www.tunedplayer.com",
            token: async () => "tok",
        },
        crypto,
        { kind: "xtream", server: "http://a.example", username: "me", password: "secret" },
    );
    assert.ok(copy);
    assert.equal(copy!.channels[0].name, "One");
    assert.equal(copy!.channels[0].url, "http://a.example/live/me/secret/1.ts");
});

test("returns null when the account has no shared catalogue", async () => {
    const fetch = fakeFetch(() => ({ status: 404, body: { status: "none" } }));
    const copy = await fillFromAccountChannels({ fetch, base: "https://www.tunedplayer.com", token: async () => "tok" }, crypto, {
        kind: "xtream",
        server: "http://a.example",
        username: "me",
        password: "secret",
    });
    assert.equal(copy, null);
});
