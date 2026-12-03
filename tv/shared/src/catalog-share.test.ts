import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { MemoryStore, type CryptoLike } from "./platform.ts";
import { fakeFetch } from "./test-fetch.ts";
import { canShareCatalog, catalogShareFingerprint, uploadSharedCatalog, writeCatalogShare } from "./catalog-share.ts";
import { playlistShareId } from "./account-channels.ts";

const crypto = webcrypto as unknown as CryptoLike;

test("canShareCatalog skips portals and media servers", () => {
    assert.equal(canShareCatalog("xtream"), true);
    assert.equal(canShareCatalog("m3u"), true);
    assert.equal(canShareCatalog("file"), true);
    assert.equal(canShareCatalog("stalker"), false);
    assert.equal(canShareCatalog("media"), false);
});

test("writes CatalogShare JSON and keeps whole ids past 2^53", () => {
    const text = writeCatalogShare(
        "deadbeefdeadbeef",
        [{ name: "Dune", group: "Sci-Fi", logo: "http://logo", url: "http://p/movie/{login}/1.mp4", androidId: "9007199254740993" }],
        [{ name: "Lost", group: "Drama", cover: "http://cover", androidId: "20", episodeHint: 121 }],
        1,
    );
    assert.match(text, /"part":"all"/);
    assert.match(text, /"9007199254740993"/);
    assert.match(text, /,20,/);
});

test("fingerprint matches Android's SHA-256 of format, playlist and rows", async () => {
    const id = await playlistShareId(crypto, "http://a.example", "me", "");
    const movies = [{ name: "A", group: "G", logo: null, url: "http://a", androidId: "1" }];
    const shows: { name: string; group: string; cover: string | null; androidId: string }[] = [];
    const got = await catalogShareFingerprint(crypto, id, movies, shows);
    const expected = createHash("sha256").update(`1\n${id}\n1\tA\thttp://a`).digest("hex");
    assert.equal(got, expected);
});

test("uploads a catalog pack when due", async () => {
    const puts: Uint8Array[] = [];
    const fetch = fakeFetch((url, init) => {
        if (url.pathname === "/api/account/catalog" && init?.method === "PUT") {
            puts.push(init.body as Uint8Array);
            return { status: 200, body: { ok: true } };
        }
        return { status: 404, body: {} };
    });
    const store = new MemoryStore();
    const result = await uploadSharedCatalog({
        access: { fetch, base: "https://www.tunedplayer.com", token: async () => "tok" },
        crypto,
        gzip: (bytes) => gzipSync(Buffer.from(bytes)),
        store,
        login: { kind: "xtream", server: "http://a.example", username: "me", password: "secret" },
        movies: [{ name: "A", group: "G", logo: null, url: "http://a.example/movie/{login}/1.mp4", androidId: "1" }],
        shows: [],
        force: true,
    });
    assert.equal(result, "shared");
    assert.equal(puts.length, 1);
    const json = gunzipSync(puts[0]).toString("utf8");
    assert.match(json, /"A"/);
    assert.ok(await store.get("catalog.fingerprint"));
});
