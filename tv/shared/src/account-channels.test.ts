import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import {
    canShareChannels,
    fillFromAccountChannels,
    hideLogin,
    playlistShareId,
    readChannelShare,
    showLogin,
    uploadSharedChannels,
    writeChannelShare,
} from "./account-channels.ts";
import { MemoryStore, type CryptoLike } from "./platform.ts";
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
    const wide = "-424957186676999454";
    const android = `{"v":1,"playlist":"abc","savedAt":1,"channels":[["News","UK","","news.uk",1,"http://a.example/live/{login}/1.ts","GB",0,${wide}]],"guide":{}}`;
    assert.equal(readChannelShare(android, "me", "secret")!.channels[0].androidId, wide);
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

test("canShareChannels skips portals, files and media servers", () => {
    assert.equal(canShareChannels("xtream"), true);
    assert.equal(canShareChannels("m3u"), true);
    assert.equal(canShareChannels("link"), true);
    assert.equal(canShareChannels("stalker"), false);
    assert.equal(canShareChannels("file"), false);
    assert.equal(canShareChannels("media"), false);
});

test("writes a guide window into ChannelShare JSON", () => {
    const now = 1_700_000_000_000;
    const text = writeChannelShare(
        "abc",
        [{ name: "News", group: "UK", logo: null, tvgId: "news.uk", number: 1, url: "http://a/{login}/1.ts" }],
        now,
        [{ channelId: "news.uk", start: now, stop: now + 3_600_000, title: "Evening", genre: 2 }],
    );
    const copy = readChannelShare(text, "me", "secret");
    assert.ok(copy);
    assert.equal(copy!.guide.length, 1);
    assert.equal(copy!.guide[0].title, "Evening");
    assert.equal(copy!.guide[0].genre, 2);
});

test("uploads SharedChannels when due and remembers the fingerprint", async () => {
    const puts: Uint8Array[] = [];
    const fetch = fakeFetch((url, init) => {
        if (url.pathname === "/api/account/channels" && init?.method === "PUT") {
            puts.push(init.body as Uint8Array);
            return { status: 200, body: { ok: true } };
        }
        return { status: 404, body: {} };
    });
    const store = new MemoryStore();
    const channels = [
        {
            name: "One",
            group: "A",
            logo: null,
            tvgId: "one",
            number: 1,
            url: "http://a.example/live/{login}/1.ts",
            androidId: "11",
        },
    ];
    const first = await uploadSharedChannels({
        access: { fetch, base: "https://www.tunedplayer.com", token: async () => "tok" },
        crypto,
        gzip: (bytes) => gzipSync(Buffer.from(bytes)),
        store,
        login: { kind: "xtream", server: "http://a.example", username: "me", password: "secret" },
        channels,
        guide: [{ channelId: "one", start: Date.now(), stop: Date.now() + 60_000, title: "Now" }],
        force: true,
    });
    assert.equal(first, "shared");
    assert.equal(puts.length, 1);
    assert.match(gunzipSync(puts[0]).toString("utf8"), /"One"/);
    const again = await uploadSharedChannels({
        access: { fetch, base: "https://www.tunedplayer.com", token: async () => "tok" },
        crypto,
        gzip: (bytes) => gzipSync(Buffer.from(bytes)),
        store,
        login: { kind: "xtream", server: "http://a.example", username: "me", password: "secret" },
        channels,
    });
    assert.equal(again, "skipped");
    assert.equal(puts.length, 1);
});
