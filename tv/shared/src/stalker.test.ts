import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { fakeFetch } from "./test-fetch.ts";
import { StalkerError, StalkerPortal } from "./stalker-portal.ts";
import {
    address,
    apiCandidates,
    cookie,
    deviceId,
    direct,
    guideId,
    isHls,
    isLink,
    link,
    logo,
    millis,
    normalizeMac,
    normalizePortal,
    parse,
    seasonNumber,
    serial,
    sha256Hex,
    showStandInUrl,
    standIn,
} from "./stalker.ts";
import { fromHandoff, playlistName, samePlaylist, stalkerLogin } from "./login.ts";

const digest = async (data: Uint8Array) => createHash("sha256").update(data).digest().buffer;

test("a MAC is read however it is typed", () => {
    assert.equal(normalizeMac("00:1a:79:ab:cd:ef"), "00:1A:79:AB:CD:EF");
    assert.equal(normalizeMac(" 001A79ABCDEF "), "00:1A:79:AB:CD:EF");
    assert.equal(normalizeMac("00-1A-79-AB-CD-EF"), "00:1A:79:AB:CD:EF");
    assert.equal(normalizeMac("00:1A:79:AB:CD"), null);
    assert.equal(normalizeMac("00:1A:79:AB:CD:EG"), null);
});

test("the portal address loses its page and the c folder", () => {
    assert.equal(normalizePortal("host.example:8080/c/"), "http://host.example:8080");
    assert.equal(normalizePortal("http://host.example/stalker_portal/c/index.html"), "http://host.example/stalker_portal");
    assert.equal(normalizePortal("https://host.example/"), "https://host.example");
});

test("api addresses are tried most likely first", () => {
    assert.deepEqual(apiCandidates("http://host.example:8080/c/"), [
        "http://host.example:8080/portal.php",
        "http://host.example:8080/server/load.php",
        "http://host.example:8080/stalker_portal/server/load.php",
    ]);
    assert.equal(apiCandidates("host.example/stalker_portal/c/")[0], "http://host.example/stalker_portal/server/load.php");
});

test("a stored link keeps the command and ends in the channel id", () => {
    const url = link("itv", "1234", "ffrt http://localhost/ch/1234_");
    assert.deepEqual(parse(url), { type: "itv", id: "1234", cmd: "ffrt http://localhost/ch/1234_", series: null });
    assert.equal(isLink(url), true);
    assert.equal(parse("http://host.example/live/u/p/1.ts"), null);
});

test("the address comes out of a command, and a localhost stand-in is not a stream", () => {
    const play = "http://cdn.example/play/live.php?stream=1&play_token=x";
    assert.equal(address(`ffmpeg ${play}`), play);
    assert.equal(address("http://cdn.example/a.m3u8"), "http://cdn.example/a.m3u8");
    assert.equal(direct("auto http://cdn.example/1.ts"), "http://cdn.example/1.ts");
    assert.equal(direct("ffrt http://localhost/ch/1234_"), null);
    assert.equal(address("not a link"), null);
    assert.equal(isHls("ffmpeg http://cdn.example/index.m3u8"), true);
    assert.equal(isHls("ffmpeg http://cdn.example/1.ts"), false);
});

test("logos on the portal get its address", () => {
    assert.equal(
        logo("http://host.example/stalker_portal/c/", "/stalker_portal/misc/logos/320/1.png"),
        "http://host.example/stalker_portal/misc/logos/320/1.png",
    );
    assert.equal(logo("http://host.example/c/", "http://cdn.example/1.png"), "http://cdn.example/1.png");
    assert.equal(logo("http://host.example/c/", " "), null);
});

test("the serial and ids are the same every time for one MAC", async () => {
    const mac = "00:1A:79:AB:CD:EF";
    assert.equal(await serial(mac, digest), await serial(mac, digest));
    assert.equal((await serial(mac, digest)).length, 13);
    assert.equal((await deviceId(mac, digest)).length, 64);
    assert.equal(cookie(mac), "mac=00%3A1A%3A79%3AAB%3ACD%3AEF; stb_lang=en; timezone=UTC");
    assert.equal(await sha256Hex(mac, digest), await sha256Hex(mac, digest));
});

test("guide times in seconds or milliseconds", () => {
    assert.equal(millis(1700000000), 1700000000000);
    assert.equal(millis(1700000000000), 1700000000000);
});

test("show stand-ins round trip", () => {
    const url = showStandInUrl("series", "9", "cmd", [1, 2, 3]);
    assert.deepEqual(standIn(url), { type: "series", id: "9", cmd: "cmd", episodes: [1, 2, 3] });
    assert.equal(guideId({ id: "8", name: "Night", cmd: "x", logo: null, genre: "", xmltvId: null, adult: true }), "stalker:8");
});

test("stalkerLogin and handoff accept a MAC portal", () => {
    const login = stalkerLogin("portal.example/c/", "001a79abcdef", "", "Home");
    assert.deepEqual(login, {
        kind: "stalker",
        portal: "http://portal.example",
        mac: "00:1A:79:AB:CD:EF",
        guideUrl: "",
        name: "Home",
    });
    assert.equal(playlistName(login!), "Home");
    assert.equal(stalkerLogin("portal.example", "bad"), null);
    const fromPhone = fromHandoff(
        JSON.stringify({
            playlists: [
                { server: "http://p.example", username: "00:1A:79:AB:CD:EF", password: "", playlistUrl: "stalker:", name: "Box" },
                { server: "http://x.example", username: "u", password: "p", playlistUrl: "" },
                { server: "", username: "", password: "", playlistUrl: "file:/tmp/a.m3u" },
            ],
        }),
    );
    assert.equal(fromPhone.length, 2);
    assert.equal(fromPhone[0].kind, "stalker");
    assert.equal(samePlaylist(fromPhone[0], login!), false);
    assert.equal(samePlaylist(fromPhone[0], stalkerLogin("http://p.example", "00:1A:79:AB:CD:EF")!), true);
});

function portalFetch(knownMac = true) {
    let handshakes = 0;
    return fakeFetch((u) => {
        if (!u.pathname.endsWith("/portal.php")) return { status: 404, body: "" };
        const action = u.searchParams.get("action");
        if (action === "handshake") {
            handshakes++;
            return { status: 200, body: knownMac ? { js: { token: `T${handshakes}` } } : { js: {} } };
        }
        if (action === "get_profile") return { status: 200, body: { js: { id: "1", blocked: "0" } } };
        if (action === "get_genres")
            return {
                status: 200,
                body: {
                    js: [
                        { id: "1", title: "US| NEWS" },
                        { id: "2", title: "SPORTS" },
                    ],
                },
            };
        if (action === "get_all_channels")
            return {
                status: 200,
                body: {
                    js: {
                        total_items: 2,
                        data: [
                            {
                                id: "10",
                                name: "CNN",
                                cmd: "ffrt http://localhost/ch/10_",
                                logo: "/misc/10.png",
                                tv_genre_id: "1",
                                xmltv_id: "cnn.us",
                            },
                            { id: "11", name: "Sports 1", cmd: "ffmpeg http://cdn.example/11.m3u8", logo: "", tv_genre_id: "2" },
                        ],
                    },
                },
            };
        if (action === "create_link") return { status: 200, body: { js: { cmd: "ffmpeg http://cdn.example/play/10.ts?play_token=abc" } } };
        if (action === "get_categories")
            return {
                status: 200,
                body: {
                    js: [
                        { id: "*", title: "All" },
                        { id: "5", title: "EN | ACTION" },
                    ],
                },
            };
        if (action === "get_ordered_list") {
            const type = u.searchParams.get("type");
            if (type === "series") return { status: 200, body: { js: { total_items: 0, max_page_items: 14, data: [] } } };
            return {
                status: 200,
                body: {
                    js: {
                        total_items: 1,
                        max_page_items: 14,
                        data: [{ id: "100", name: "Film", cmd: "ffmpeg http://localhost/vod/100", screenshot_uri: "", is_series: "0" }],
                    },
                },
            };
        }
        if (action === "get_epg_info")
            return {
                status: 200,
                body: {
                    js: {
                        data: {
                            "10": [{ name: "News", descr: "Headlines", start_timestamp: 1700000000, stop_timestamp: 1700003600 }],
                        },
                    },
                },
            };
        return { status: 404, body: "" };
    });
}

test("portal signs in, lists channels and resolves a stream", async () => {
    const fetch = portalFetch();
    const portal = new StalkerPortal(fetch, "http://portal.example:8080/c/", "00:1A:79:AB:CD:EF", digest);
    assert.equal(await portal.signIn(), true);
    const channels = await portal.channels();
    assert.equal(channels.length, 2);
    assert.equal(channels[0].name, "CNN");
    assert.equal(channels[0].genre, "US| NEWS");
    const stream = await portal.streamFor(parse(link("itv", "10", channels[0].cmd))!);
    assert.equal(stream, "http://cdn.example/play/10.ts?play_token=abc");
});

test("a season name uses the first number, so a disc or part is not the season", () => {
    assert.equal(seasonNumber("Season 2", 0), 2);
    assert.equal(seasonNumber("S03", 0), 3);
    assert.equal(seasonNumber("Season 2 Disc 1", 0), 2);
    assert.equal(seasonNumber("Specials", 1), 2);
});

test("a refused MAC fails sign-in", async () => {
    const portal = new StalkerPortal(portalFetch(false), "http://portal.example:8080/c/", "00:1A:79:AB:CD:EF", digest);
    assert.equal(await portal.signIn(), false);
});

test("a bad MAC on channels is a login error", async () => {
    await assert.rejects(
        async () => {
            const p = new StalkerPortal(portalFetch(false), "http://p.example", "00:1A:79:00:00:01", digest);
            await p.channels();
        },
        (e: unknown) => e instanceof StalkerError && e.reason === "login",
    );
});
