import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
// The phone page's own sealer (devices/public/tv/seal.js), so the TV opens exactly what phones send.
// @ts-expect-error plain JavaScript
import { pack, seal } from "../../../devices/public/tv/seal.js";
import { b64, unb64, utf8Decode, utf8Encode, Utf8Stream } from "./bytes.ts";
import { checkDigits, displayCode, newKeys, normalizeCode, NotOpened, openBox, unpack } from "./handoff.ts";
import { fileBaseName, headerGuide, looksLikeM3u, newPlaylistFileId } from "./file-playlist.ts";
import { fileLogin, fromHandoff, fromLink, m3uLogin, playlistName, samePlaylist } from "./login.ts";
import { loadEpisodes, loadPlaylist, LoadError, materializeShow, type Step } from "./playlist.ts";
import { XmltvReader, parseTime } from "./xmltv.ts";
import { OneConnection } from "./player.ts";
import { TunedAccount } from "./account.ts";
import { MemoryStore, type CryptoLike } from "./platform.ts";
import type { Item } from "./catalog.ts";
import { core } from "./core.ts";
import { fakeFetch } from "./test-fetch.ts";

const webCrypto = globalThis.crypto as unknown as CryptoLike;
const gunzip = async (bytes: Uint8Array) => new Uint8Array(gunzipSync(bytes));

test("utf-8 and base64 round trip, even split mid-character", () => {
    const text = "Télé-Québec 🇬🇧 日本";
    assert.equal(utf8Decode(utf8Encode(text)), text);
    const bytes = utf8Encode(text);
    const stream = new Utf8Stream();
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) out += stream.decode(bytes.subarray(i, i + 3));
    out += stream.decode(new Uint8Array(0), true);
    assert.equal(out, text);
    const raw = Uint8Array.from([0, 1, 2, 250, 251, 252, 253]);
    assert.deepEqual(unb64(b64(raw)), raw);
    assert.equal(b64(raw), Buffer.from(raw).toString("base64url"));
});

test("opens a box the phone page sealed, plain or gzipped, and refuses one for another code", async () => {
    const keys = await newKeys(webCrypto);
    const code = "K7QF29MD";
    const json = JSON.stringify({ version: 1, playlists: [{ server: "tv.example:8080", username: "u", password: "p", name: "Home" }] });
    const plain = await openBox(await seal(pack(json), code, keys.publicKey), code, keys, webCrypto);
    assert.equal(await unpack(plain, gunzip), json);
    const zipped = Uint8Array.from([1, ...gzipSync(Buffer.from(json))]);
    assert.equal(await unpack(await openBox(await seal(zipped, code, keys.publicKey), code, keys, webCrypto), gunzip), json);
    await assert.rejects(openBox(await seal(pack(json), "ABCDEFGH", keys.publicKey), code, keys, webCrypto), NotOpened);
    assert.equal(normalizeCode("k7qf-29md"), code);
    assert.equal(normalizeCode("K7QF29M0"), null);
    assert.equal(displayCode(code), "K7QF-29MD");
    assert.match(await checkDigits(keys.publicKey, webCrypto), /^\d{4}$/);
});

test("reads logins from the phone and from pasted links", () => {
    const logins = fromHandoff(
        JSON.stringify({
            playlists: [
                { server: "tv.example:8080", username: "u", password: "p", playlistUrl: "", name: "" },
                {
                    server: "",
                    username: "",
                    password: "",
                    playlistUrl: "http://lists.example/x.m3u",
                    guideUrl: "http://lists.example/x.xml",
                    name: "Free",
                },
                { server: "tv.example:8080", username: "u", password: "p" },
                {
                    server: "http://192.168.1.20:8096",
                    username: "ada",
                    password: "secret",
                    playlistUrl: "jellyfin:",
                    name: "Home JF",
                },
                { server: "http://portal.example", username: "00:11:22:33:44:55", password: "", playlistUrl: "stalker:" },
                {
                    server: "http://plex.local:32400",
                    username: "",
                    password: "plex-token",
                    playlistUrl: "plex:",
                    name: "Plex",
                },
            ],
        }),
    );
    assert.equal(logins.length, 5);
    assert.deepEqual(logins[0], { kind: "xtream", server: "http://tv.example:8080", username: "u", password: "p", name: "" });
    assert.equal(playlistName(logins[0]), "tv.example");
    assert.equal(logins[1].kind, "m3u");
    assert.deepEqual(logins[2], {
        kind: "media",
        product: "jellyfin",
        server: "http://192.168.1.20:8096",
        username: "ada",
        password: "secret",
        guideUrl: "",
        name: "Home JF",
    });
    assert.equal(logins[3].kind, "stalker");
    assert.equal(logins[4].kind, "media");
    assert.equal(logins[4].kind === "media" && logins[4].product, "plex");
    assert.deepEqual(fromLink("http://tv.example:8080/get.php?username=me&password=p%20w&type=m3u_plus"), {
        kind: "xtream",
        server: "http://tv.example:8080",
        username: "me",
        password: "p w",
        name: "",
    });
    assert.equal(fromLink("lists.example/x.m3u")?.kind, "m3u");
    assert.deepEqual(fromHandoff("not json"), []);
    assert.equal(m3uLogin("file:///tmp/x.m3u"), null);
    assert.deepEqual(
        fromHandoff(
            JSON.stringify({
                playlists: [{ server: "", username: "", password: "", playlistUrl: "file:///data/x.m3u", name: "Local" }],
            }),
        ),
        [],
    );
});

test("validates and loads a local M3U file copy from storage", async () => {
    assert.equal(looksLikeM3u("#EXTM3U\n#EXTINF:-1,A\nhttp://a\n"), true);
    assert.equal(looksLikeM3u("#EXTINF:-1,A\nhttp://a\n"), true);
    assert.equal(looksLikeM3u("not a playlist"), false);
    assert.equal(headerGuide('#EXTM3U url-tvg="http://g.example/x.xml,http://g.example/y.xml"'), "http://g.example/x.xml");
    assert.equal(headerGuide("#EXTINF:-1,A"), "");
    assert.equal(fileBaseName("/usb/Sports.m3u8"), "Sports");
    assert.ok(newPlaylistFileId().length >= 8);
    const login = fileLogin("abc", "http://g.example/guide.xml", "Sports")!;
    assert.deepEqual(login, { kind: "file", storageId: "abc", guideUrl: "http://g.example/guide.xml", name: "Sports" });
    assert.equal(samePlaylist(login, fileLogin("abc")!), true);
    assert.equal(samePlaylist(login, fileLogin("other")!), false);
    assert.equal(playlistName(fileLogin("abc")!), "Playlist");

    const m3u =
        '#EXTM3U x-tvg-url="http://g.example/guide.xml"\n#EXTINF:-1 tvg-id="cbc.ca" group-title="CA| News",CBC News\nhttp://tv.example/live/1.ts\n';
    const files = new Map([["kept", m3u]]);
    const steps: Step[] = [];
    const items: Item[] = [];
    const result = await loadPlaylist(
        fakeFetch(() => undefined),
        { kind: "file", storageId: "kept", guideUrl: "", name: "Home" },
        { onStep: (s) => steps.push(s), onItems: (b) => void items.push(...b) },
        { readLocal: async (id) => files.get(id) ?? "" },
    );
    assert.equal(result.live, 1);
    assert.equal(result.guideUrl, "http://g.example/guide.xml");
    assert.equal(items[0].name, "CBC News");
    assert.ok(steps.some((s) => s.id === "playlist" && s.progress && s.progress.total === m3u.length));
    await assert.rejects(
        loadPlaylist(
            fakeFetch(() => undefined),
            { kind: "file", storageId: "gone", guideUrl: "", name: "" },
            { onStep: () => {}, onItems: () => {} },
            {
                readLocal: async () => "",
            },
        ),
        (e: unknown) => e instanceof LoadError && e.reason === "unreachable",
    );
});

const xtreamServer = (accept = true) =>
    fakeFetch((url) => {
        if (url.pathname !== "/player_api.php") return undefined;
        const action = url.searchParams.get("action");
        if (!action) return { body: { user_info: { auth: accept ? 1 : 0 }, server_info: { timezone: "Europe/London" } } };
        const lists: Record<string, unknown> = {
            get_live_categories: [{ category_id: "1", category_name: "UK | News" }],
            get_live_streams: [
                {
                    stream_id: 10,
                    name: "UK: Sky News",
                    stream_icon: "http://l/sky.png",
                    category_id: "1",
                    epg_channel_id: "sky.uk",
                    tv_archive: 1,
                    tv_archive_duration: "3",
                },
                { stream_id: 11, name: "UK: BBC News HD", category_id: "1" },
                {
                    stream_id: 12,
                    name: "Night Service",
                    category_id: "1",
                    is_adult: "1.0",
                    tv_archive: "1.0",
                    tv_archive_duration: "3.0",
                },
            ],
            get_vod_categories: [{ category_id: "2", category_name: "Movies" }],
            get_vod_streams: [
                { stream_id: 20, name: "Heat (1995)", category_id: "2", container_extension: "mkv", rating: "8.3", added: "1700000000" },
            ],
            get_series_categories: [{ category_id: "3", category_name: "Shows" }],
            get_series: [{ series_id: 30, name: "The Wire", cover: "http://l/wire.jpg", category_id: "3", is_adult: "1.0" }],
            get_series_info: {
                episodes: { "1": [{ id: "301", title: "The Target", season: "2.0", episode_num: "5.0", container_extension: "mp4" }] },
            },
        };
        return { body: lists[action] ?? [] };
    });

test("reads an Xtream server through its API, step by step, with Android's links and regions", async () => {
    const fetch = xtreamServer();
    const steps: Step[] = [];
    const items: Item[] = [];
    const login = { kind: "xtream", server: "tv.example:8080", username: "u", password: "p", name: "" } as const;
    const result = await loadPlaylist(fetch, login, { onStep: (s) => steps.push(s), onItems: (batch) => void items.push(...batch) });
    assert.deepEqual([result.live, result.movies, result.shows], [3, 1, 1]);
    assert.deepEqual(
        [...new Set(steps.map((s) => `${s.number}/${s.count} ${s.id}`))],
        ["1/4 login", "2/4 live", "3/4 movies", "4/4 shows"],
    );
    const sky = items.find((i) => i.name === "UK: Sky News")!;
    assert.equal(sky.url, "http://tv.example:8080/live/u/p/10.ts");
    assert.equal(sky.region, "UK");
    assert.equal(sky.number, 1);
    // Catch-up from Xtream's tv_archive, replayed in the server's time zone.
    assert.deepEqual([sky.catchUpDays, sky.catchUp], [3, "xc\n"]);
    assert.deepEqual([items[1].catchUpDays, items[1].catchUp], [0, null]);
    const night = items.find((i) => i.name === "Night Service")!;
    assert.equal(night.adult, true);
    assert.deepEqual([night.catchUpDays, night.catchUp], [3, "xc\n"]);
    assert.equal(result.timezone, "Europe/London");
    assert.equal(items.find((i) => i.kind === "movie")!.rating, 8.3);
    const show = items.find((i) => i.kind === "series")!;
    assert.equal(show.adult, true);
    const episodes = await loadEpisodes(fetch, login, show);
    assert.equal(episodes[0].url, "http://tv.example:8080/series/u/p/301.mp4");
    assert.equal(episodes[0].showName, "The Wire");
    assert.equal(episodes[0].season, 2);
    assert.equal(episodes[0].episode, 5);
    await assert.rejects(
        loadPlaylist(xtreamServer(false), login, { onStep: () => {}, onItems: () => {} }),
        (e: unknown) => e instanceof LoadError && e.reason === "login",
    );
});

test("files Xtream specials in season 0 and uses the season key when the row omits it", async () => {
    const login = { kind: "xtream", server: "http://tv.example", username: "u", password: "p", name: "" } as const;
    const fetch = fakeFetch((url) =>
        url.pathname.endsWith("player_api.php")
            ? {
                  body: {
                      episodes: {
                          "0": [{ id: "1", title: "Special", episode_num: 1 }],
                          "2": [{ id: "2", title: "Third", episode_num: "3.0" }],
                      },
                  },
              }
            : { status: 404, body: {} },
    );
    const show: Item = {
        id: "s1",
        kind: "series",
        name: "Show",
        url: "xtream-series:9",
        group: "Shows",
        tvgId: null,
        logo: null,
        region: null,
        adult: false,
        showName: "Show",
        season: 0,
        episode: 0,
        order: 0,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: 0,
        androidId: "1",
    };
    const episodes = await loadEpisodes(fetch, login, show);
    assert.deepEqual(
        episodes.map((e) => [e.season, e.episode]),
        [
            [0, 1],
            [2, 3],
        ],
    );
});

test("reads an M3U link as it streams in, with its guide from the header", async () => {
    const m3u =
        '#EXTM3U url-tvg="http://g.example/guide.xml"\n#EXTINF:-1 tvg-id="cbc.ca" catchup="append" catchup-days="2" catchup-source="?utc={utc}" group-title="CA| News",CBC News\nhttp://tv.example/live/1.ts\n';
    const fetch = fakeFetch((url) => (url.pathname === "/list.m3u" ? { body: m3u } : undefined), { stream: true, piece: 5 });
    const items: Item[] = [];
    const steps: Step[] = [];
    const result = await loadPlaylist(
        fetch,
        { kind: "m3u", url: "http://tv.example/list.m3u", guideUrl: "", name: "" },
        { onStep: (s) => steps.push(s), onItems: (b) => void items.push(...b) },
    );
    assert.equal(result.live, 1);
    assert.equal(result.guideUrl, "http://g.example/guide.xml");
    assert.equal(items[0].region, "CA");
    assert.deepEqual([items[0].catchUpDays, items[0].catchUp], [2, "append\n?utc={utc}"]);
    assert.ok(steps.some((s) => s.progress && s.progress.total === m3u.length));
});

test("an M3U import skips hidden categories and defers episodes until the show is opened", async () => {
    const m3u = [
        "#EXTM3U",
        '#EXTINF:-1 group-title="News",Harbour News',
        "http://tv.example/live/1.ts",
        '#EXTINF:-1 group-title="XXX | Adults",Late Night',
        "http://tv.example/live/9.ts",
        '#EXTINF:-1 group-title="Comedy",24/7 Friends',
        "http://tv.example/live/3.ts",
        '#EXTINF:-1 group-title="Drama",Harbour Street S01E02 The Night Shift',
        "http://tv.example/series/u/p/12.mp4",
        '#EXTINF:-1 group-title="Drama",Harbour Street S01E01 A Ship Comes In',
        "http://tv.example/series/u/p/11.mp4",
        "",
    ].join("\n");
    const items: Item[] = [];
    const deferred: Item[] = [];
    const result = await loadPlaylist(
        fakeFetch((url) => (url.pathname === "/list.m3u" ? { body: m3u } : undefined)),
        { kind: "m3u", url: "http://tv.example/list.m3u", guideUrl: "", name: "" },
        {
            onStep: () => {},
            onItems: (batch) => void items.push(...batch),
            onDeferred: (batch) => void deferred.push(...batch),
            hiding: { hideAdult: true, hide247: true },
        },
    );
    assert.deepEqual([result.live, result.movies, result.shows], [1, 0, 1]);
    assert.deepEqual(
        items.map((i) => i.name),
        ["Harbour News", "Harbour Street"],
    );
    const show = items.find((i) => i.kind === "series")!;
    assert.equal(show.season, 0);
    assert.equal(show.episode, 0);
    assert.equal(deferred.length, 2);
    assert.ok(deferred.every((i) => !i.url.startsWith("m3u-show:")));
    assert.deepEqual(
        materializeShow(show.url, deferred)?.map((e) => e.episode),
        [1, 2],
    );
    assert.equal(
        items.some((i) => i.name === "Late Night" || i.name === "24/7 Friends"),
        false,
    );
});

test("reads a guide in pieces", () => {
    const xml =
        '<?xml version="1.0"?><tv><channel id="cbc.ca"><display-name>CBC</display-name><icon src="http://l/c.png"/></channel>' +
        '<programme start="20261127010000 +0000" stop="20261127020000 +0000" channel="cbc.ca"><title lang="en">The National &amp; More</title><desc>News.</desc><category>News</category></programme>' +
        '<programme start="20261127020000+0100" stop="20261127030000 +0100" channel="other"><title>Skip</title></programme></tv>';
    const reader = new XmltvReader((channel) => channel === "cbc.ca");
    const programmes = [];
    const channels = [];
    for (let i = 0; i < xml.length; i += 13) {
        const piece = reader.feed(xml.slice(i, i + 13));
        programmes.push(...piece.programmes);
        channels.push(...piece.channels);
    }
    programmes.push(...reader.end().programmes);
    assert.deepEqual(channels, [{ id: "cbc.ca", name: "CBC", icon: "http://l/c.png" }]);
    assert.equal(programmes.length, 1);
    assert.equal(programmes[0].title, "The National & More");
    assert.deepEqual(programmes[0].categories, ["News"]);
    assert.equal(programmes[0].start, Date.UTC(2026, 10, 27, 1));
    assert.equal(parseTime("20261127020000+0100"), Date.UTC(2026, 10, 27, 1));
    assert.equal(parseTime("nope"), null);
});

test("never has two stream connections open, however fast the channel changes, and newest wins", async () => {
    const events: string[] = [];
    const guard = new OneConnection({
        open: async (url) => {
            events.push(`open ${url}`);
            await new Promise((r) => setTimeout(r, 5));
        },
        close: async () => {
            events.push("close");
            await new Promise((r) => setTimeout(r, 5));
        },
    });
    assert.equal(await guard.play("a"), true);
    const results = await Promise.all([guard.play("b"), guard.play("c")]);
    await guard.stop();
    assert.equal(guard.highest, 1);
    assert.equal(guard.open, 0);
    assert.deepEqual(results, [false, true]);
    assert.deepEqual(events, ["open a", "close", "open c", "close"]);
});

test("signs the TV in to the account, takes a Premium seat, locks only when the seats are full, keeps it offline", async () => {
    let online = true;
    let seat = "active";
    const fetch = fakeFetch((url, init) => {
        if (!online) throw new Error("offline");
        const body = init.body ? JSON.parse(init.body) : {};
        if (url.pathname === "/api/tv/code") return { body: { status: "ok", code: "K7QF29MD", secret: "s3", seconds: 600 } };
        if (url.pathname === "/api/tv/take") return { body: { status: "ok", box: null, link: "L".repeat(43) } };
        if (url.pathname === "/api/auth/token") {
            assert.equal(body.kind, "tv");
            assert.equal(body.build, "tizen");
            assert.match(body.device, /^[0-9a-f]{32}$/);
            return { body: { status: "ok", token: "t0k", email: "me@example.com" } };
        }
        // The server's own answer (devices/api/account/seat.mjs): `premium` is the product's name, `seat` decides.
        if (url.pathname === "/api/account/seat") {
            assert.equal(init.headers?.Authorization, "Bearer t0k");
            assert.deepEqual(body, { use: true, purchases: [] });
            return { body: { status: "ok", email: "me@example.com", premium: "premium_yearly", seat } };
        }
        return undefined;
    });
    const account = new TunedAccount({
        fetch,
        store: new MemoryStore(),
        crypto: webCrypto,
        gunzip,
        device: { kind: "tv", build: "tizen", name: "Samsung TV" },
    });
    const code = await account.newCode();
    assert.ok(code);
    assert.equal(code.display, "K7QF-29MD");
    assert.match(code.link, /^https:\/\/www\.tunedplayer\.com\/tv#K7QF29MD\.[A-Za-z0-9_-]{87}$/);
    const taken = await account.take(code);
    assert.equal(taken.kind, "signed in");
    assert.equal((await account.state()).premium, true);
    online = false;
    assert.equal((await account.refresh()).premium, true);
    online = true;
    seat = "full";
    const full = await account.refresh();
    assert.equal(full.premium, false);
    assert.equal(full.seat, "full");
    seat = "active";
    assert.equal((await account.refresh()).premium, true);
});

test("core gives Android's answers", () => {
    assert.equal(core.kind("http://x/movie/u/p/1.mkv", "Anything"), "movie");
    assert.equal(core.regionName("UK"), "United Kingdom");
    assert.equal(core.remaining(50, 100, 1, 10_001), "s:10");
});
