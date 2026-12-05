import assert from "node:assert/strict";
import { test } from "node:test";
import { mediaLogin } from "./login.ts";
import {
    checkMediaLogin,
    isMediaLink,
    loadMediaPlaylist,
    mediaLink,
    parseMediaLink,
    parseMediaShow,
    redactMedia,
    resolveMediaUrl,
    showStandInUrl,
} from "./mediaserver.ts";
import { fakeFetch } from "./test-fetch.ts";

test("stored media links and show stand-ins round-trip", () => {
    const url = mediaLink("jellyfin", "abc 1");
    assert.equal(isMediaLink(url), true);
    assert.deepEqual(parseMediaLink(url), { product: "jellyfin", id: "abc 1" });
    assert.equal(parseMediaLink("http://example.com/stream"), null);
    const standIn = showStandInUrl("plex", "42");
    assert.deepEqual(parseMediaShow(standIn), { product: "plex", id: "42" });
});

test("media login needs a server and password, and a username except for Plex", () => {
    assert.equal(mediaLogin("plex", "192.168.1.20:32400", "", "token-1")?.product, "plex");
    assert.equal(mediaLogin("jellyfin", "http://jf.local:8096", "ada", "secret")?.server, "http://jf.local:8096");
    assert.equal(mediaLogin("jellyfin", "jf.local", "", "secret"), null);
    assert.equal(mediaLogin("emby", "emby.local", "ada", ""), null);
});

test("redactMedia scrubs the token, user and server", () => {
    const login = mediaLogin("plex", "http://plex.local:32400", "", "secret-token")!;
    assert.equal(redactMedia("http://plex.local:32400/?X-Plex-Token=secret-token", login), "[server]/?X-Plex-Token=[password]");
});

test("Jellyfin AuthenticateByName, Live TV and stream resolution", async () => {
    const login = mediaLogin("jellyfin", "http://jf.local:8096", "ada", "pw")!;
    const fetch = fakeFetch((url, init) => {
        if (url.pathname.endsWith("/Users/AuthenticateByName") && init.method === "POST") {
            return { body: { AccessToken: "tok", User: { Id: "u1" } } };
        }
        if (url.pathname.endsWith("/LiveTv/Channels")) {
            return {
                body: {
                    Items: [{ Id: "c1", Name: "News", ChannelType: "TV", ChannelNumber: "7" }],
                },
            };
        }
        if (url.pathname.endsWith("/Users/u1/Items") && url.searchParams.get("IncludeItemTypes") === "Movie") {
            return { body: { Items: [{ Id: "m1", Name: "Dune", ProductionYear: 2021, Genres: ["Sci-Fi"] }] } };
        }
        if (url.pathname.endsWith("/Users/u1/Items") && url.searchParams.get("IncludeItemTypes") === "Series") {
            return { body: { Items: [{ Id: "s1", Name: "The Bear", Genres: ["Drama"] }] } };
        }
        return { status: 404, body: "no" };
    });
    assert.equal(await checkMediaLogin(fetch, login), true);
    const steps: string[] = [];
    const items: { kind: string; url: string; name: string }[] = [];
    const result = await loadMediaPlaylist(fetch, login, {
        onStep: (s) => steps.push(s.id),
        onItems: (batch) => {
            for (const i of batch) items.push({ kind: i.kind, url: i.url, name: i.name });
        },
    });
    assert.deepEqual(steps, ["login", "live", "movies", "shows"]);
    assert.equal(result.live, 1);
    assert.equal(result.movies, 1);
    assert.equal(result.shows, 1);
    assert.equal(items[0]?.kind, "live");
    assert.match(items[0]!.url, /^jellyfin:\/\/item\//);
    assert.equal(items[2]?.url.startsWith("jellyfin-show:"), true);
    const stream = await resolveMediaUrl(fetch, login, items[0]!.url);
    assert.equal(stream, "http://jf.local:8096/Videos/c1/stream?static=true&api_key=tok");
});

test("Plex sign-in refuses a bad token, and accepts /identity", async () => {
    const login = mediaLogin("plex", "http://plex.local:32400", "", "bad")!;
    const refused = fakeFetch(() => ({ status: 401, body: "no" }));
    assert.equal(await checkMediaLogin(refused, login), false);
    const ok = fakeFetch((url) => {
        if (url.pathname === "/identity") return { body: { MediaContainer: { machineIdentifier: "x" } } };
        if (url.pathname === "/livetv/channels") return { body: { MediaContainer: { Metadata: [] } } };
        if (url.pathname === "/library/sections") return { body: { MediaContainer: { Directory: [] } } };
        return { status: 404, body: "no" };
    });
    assert.equal(await checkMediaLogin(ok, login), true);
    await assert.rejects(
        () =>
            loadMediaPlaylist(ok, login, {
                onStep: () => undefined,
                onItems: () => undefined,
            }),
        (error: Error & { reason?: string }) => error.reason === "empty",
    );
});
