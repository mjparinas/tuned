import type { Fetch } from "@tuned/shared/platform";
import { pbkdf2Sync } from "node:crypto";
import { showFavouriteId } from "@tuned/shared/favourites";
import { searchText } from "@tuned/shared/search";
import { fnv64 } from "@tuned/shared/stableid";
import { AppModel, CONTINUE, FAVOURITES, RECENT, UP_NEXT_MS, hasPremium, type Found } from "../src/app/model";
import { prefsToTvSettings } from "../src/app/backup";
import type { Http } from "../src/core/http";
import { memoryStore } from "../src/core/storage";
import { t } from "../src/ui/strings";

function foundName(f: Found): string {
    if (f.kind === "live") return f.channel.name;
    if (f.kind === "guide") return f.title;
    return f.title.name;
}

function http(routes: Record<string, (body: any) => { status: number; body: any } | Promise<never>>): Http {
    const answer = async (url: string, body?: any) => {
        const path = new URL(url).pathname;
        const route = routes[path];
        if (!route) throw new Error(`no route ${path}`);
        return route(body);
    };
    return {
        getJson: (url) => answer(url),
        postJson: (url, body) => answer(url, body),
        text: async () => {
            throw new Error("no text");
        },
    };
}

/** The same routes as `fetch`, which the account and relay calls use. */
const fetchFrom =
    (h: Http): Fetch =>
    async (url, init) => {
        const bodyText = typeof init?.body === "string" ? init.body : "{}";
        const answer = init?.method === "POST" ? await h.postJson(url, JSON.parse(bodyText)) : await h.getJson(url);
        return {
            ok: answer.status >= 200 && answer.status < 300,
            status: answer.status,
            headers: { get: () => null },
            text: async () => JSON.stringify(answer.body),
            json: async () => answer.body,
        };
    };

const services = (h: Http, store = memoryStore()) => ({
    store,
    http: h,
    fetch: fetchFrom(h),
    random: (n: number) => new Uint8Array(n).fill(7),
    player: { open: async () => {}, close: async () => {} },
    deviceName: "Test stick",
    site: "https://tuned.example",
});

describe("the Tuned account on Vega", () => {
    it("signs in with the website's link as a vega TV and takes a Premium seat", async () => {
        const asked: any[] = [];
        const model = new AppModel(
            services(
                http({
                    "/api/auth/token": (b) => (
                        asked.push(b),
                        { status: 200, body: { status: "ok", token: "tok", email: "a@example.com" } }
                    ),
                    "/api/account/seat": () => ({ status: 200, body: { seat: "active" } }),
                    "/api/backup": () => ({ status: 404, body: { status: "none" } }),
                }),
            ),
        );
        expect(await model.accountLinked("link")).toBe(true);
        expect(asked[0]).toMatchObject({ link: "link", kind: "tv", build: "vega", name: "Test stick", device: "07".repeat(16) });
        expect(model.state.account).toMatchObject({ email: "a@example.com", premium: true, seat: "active" });
        expect(hasPremium(model.state.account)).toBe(true);
    });

    it("keeps Premium through an outage, and only full locks", async () => {
        let up = true;
        let seat = "active";
        const model = new AppModel(
            services(
                http({
                    "/api/auth/token": () => ({ status: 200, body: { status: "ok", token: "tok", email: "" } }),
                    "/api/account/seat": () => (up ? { status: 200, body: { seat } } : Promise.reject(new Error("offline"))),
                    "/api/backup": () => ({ status: 404, body: null }),
                }),
            ),
        );
        await model.accountLinked("link");
        up = false;
        await model.checkAccount();
        expect(hasPremium(model.state.account)).toBe(true);
        expect(model.state.accountCheck).toMatchObject({ busy: false, result: { ok: false } });
        up = true;
        seat = "full";
        await model.checkAccount();
        expect(hasPremium(model.state.account)).toBe(false);
    });

    it("restores the playlist from the account's backup on the welcome screen", async () => {
        const model = new AppModel(
            services(
                http({
                    "/api/auth/token": () => ({ status: 200, body: { status: "ok", token: "tok", email: "" } }),
                    "/api/account/seat": () => ({ status: 200, body: { seat: "none" } }),
                    // Real /api/backup body: envelope with the sync copy inside `copy` (accounts.md).
                    "/api/backup": () => ({
                        status: 200,
                        body: {
                            fingerprint: "f",
                            changedAt: 1,
                            copy: {
                                version: 3,
                                playlists: [{ server: "http://tv.example", username: "u", password: "p", playlistUrl: "" }],
                            },
                        },
                    }),
                    "/player_api.php": () => ({ status: 200, body: { user_info: { auth: 0 } } }),
                }),
            ),
        );
        await model.accountLinked("link");
        expect(model.state.login).toMatchObject({ kind: "xtream", server: "http://tv.example" });
        expect(model.state.route).toBe("loading");
        expect(model.state.loading.error).toMatch(/didn't accept/);
    });

    it("signs out back to how it was installed", async () => {
        const store = memoryStore();
        const model = new AppModel(
            services(
                http({
                    "/api/auth/token": () => ({ status: 200, body: { status: "ok", token: "tok", email: "" } }),
                    "/api/account/seat": () => ({ status: 200, body: { seat: "active" } }),
                    "/api/backup": () => ({ status: 404, body: null }),
                    "/api/auth/signout": () => ({ status: 200, body: { status: "ok" } }),
                }),
                store,
            ),
        );
        await model.accountLinked("link");
        await model.saved.saveLogin({ kind: "link", playlistUrl: "http://x.example/a.m3u" });
        await model.signOut();
        expect(await store.keys()).toEqual([]);
        expect(model.state).toMatchObject({ route: "signin", login: null, account: null });
    });
});

describe("Movies and Shows on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [{ category_id: "1", category_name: "News" }],
        get_live_streams: [{ stream_id: 5, name: "One", category_id: "1" }],
        get_vod_categories: [{ category_id: "2", category_name: "Action" }],
        get_vod_streams: [{ stream_id: 7, name: "Fast Water", category_id: "2", container_extension: "mkv" }],
        get_series_categories: [{ category_id: "3", category_name: "Drama" }],
        get_series: [{ series_id: 4, name: "Harbour Street", category_id: "3" }],
        get_series_info: {
            episodes: { "1": [{ id: "41", season: 1, episode_num: 1, title: "Harbour Street - S01E01 - A Ship Comes In" }] },
        },
    };
    const xtream = (asked: string[] = []): Http => ({
        async getJson(url) {
            const action = new URL(url).searchParams.get("action") ?? "account";
            asked.push(action);
            return { status: 200, body: answers[action] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            const action = new URL(url).searchParams.get("action") ?? "";
            asked.push(action);
            return JSON.stringify(answers[action]);
        },
    });

    it("shows Live TV first, then gets movies and shows in the background and keeps them", async () => {
        const asked: string[] = [];
        const store = memoryStore();
        const model = new AppModel({ ...services(xtream(asked), store), player: { open: async () => {}, close: async () => {} } });
        await model.useLogin(login);
        // For you is Home (home.md); Live TV's channels are what it draws first.
        expect(model.state.route).toBe("forYou");
        await new Promise((r) => setTimeout(r, 0));
        await until(() => !!model.state.library);
        expect(asked.indexOf("get_live_streams")).toBeLessThan(asked.indexOf("get_vod_streams"));
        expect(model.state.library!.movies[0]).toMatchObject({ name: "Fast Water", url: "http://tv.example/movie/u/p/7.mkv" });
        expect(model.state.libraryLoad.result).toMatchObject({ ok: true });

        const again = new AppModel({ ...services(xtream(), store), player: { open: async () => {}, close: async () => {} } });
        await again.boot();
        await again.openBrowse("shows");
        expect(again.state.route).toBe("shows");
        expect(again.visibleTitles("shows").map((t) => t.name)).toEqual(["Harbour Street"]);
    });

    it("opens a show with its episodes' real names and plays one, one connection, picking up where it was left", async () => {
        const open: (string | number | undefined)[][] = [];
        let at = 0;
        const player = {
            open: async (url: string, startAt?: number) => void open.push([url, startAt]),
            close: async () => {},
            position: () => ({ at, length: 2400 }),
        };
        const model = new AppModel({ ...services(xtream()), player });
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const show = model.visibleTitles("shows")[0];
        await model.openTitle(show);
        const [episode] = model.episodesOf(show)!;
        expect(episode).toMatchObject({ name: "A Ship Comes In", url: "http://tv.example/series/u/p/41.mp4" });

        await model.playVod({ id: episode.id, title: show.name, url: episode.url });
        at = 600;
        await model.stopPlaying();
        expect(model.state.route).toBe("title");
        expect(model.state.positions[episode.id]).toBe(600);
        await model.playVod({ id: episode.id, title: show.name, url: episode.url }, model.state.positions[episode.id]);
        expect(open).toEqual([
            ["http://tv.example/series/u/p/41.mp4", undefined],
            ["http://tv.example/series/u/p/41.mp4", 600],
        ]);
        expect(model.stream.open).toBe(1);
        at = 2390;
        await model.stopPlaying();
        expect(model.state.positions[episode.id]).toBeUndefined();
    });

    it("queues the next episode and skips the intro with Settings' length", async () => {
        const open: string[] = [];
        let at = 10;
        const length = 600;
        const player = {
            open: async (url: string) => void open.push(url),
            close: async () => {},
            position: () => ({ at, length }),
            seekTo: (seconds: number) => {
                at = seconds;
            },
            setPlaybackRate: () => true,
        };
        const model = new AppModel({ ...services(xtream()), player });
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const show = model.visibleTitles("shows")[0];
        await model.openTitle(show);
        const first = model.episodesOf(show)![0];
        const queue = [
            { id: first.id, titleId: show.id, title: show.name, url: first.url },
            { id: "e42", titleId: show.id, title: show.name, url: "http://tv.example/series/u/p/42.mp4" },
        ];
        await model.playVod({ ...queue[0], queue });
        expect(model.nextEpisodeVisible(540, 600)).toBe(true);
        expect(model.skipIntroVisible(5, 600, false)).toBe(true);
        model.skipIntro();
        expect(at).toBe(85);
        await model.playNextEpisode();
        expect(model.state.vod?.id).toBe(queue[1].id);
        expect(open.at(-1)).toBe(queue[1].url);
        expect(model.stream.open).toBe(1);
        await model.setPrefs({ skipIntroMs: 0, autoPlayNext: false });
        expect(model.state.prefs.skipIntroMs).toBe(0);
        expect(model.skipIntroVisible(5, 600, false)).toBe(false);
        model.bumpSpeed();
        expect(model.state.vodSpeed).toBe(1.25);
    });

    it("counts down to the next episode when one ends with auto-play on, with Play now and Cancel", async () => {
        const open: string[] = [];
        const player = {
            open: async (url: string) => void open.push(url),
            close: async () => {},
            position: () => ({ at: 600, length: 600 }),
        };
        const model = new AppModel({ ...services(xtream()), player });
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const show = model.visibleTitles("shows")[0];
        await model.openTitle(show);
        const first = model.episodesOf(show)![0];
        const queue = [
            { id: first.id, titleId: show.id, title: show.name, url: first.url },
            {
                id: "e42",
                titleId: show.id,
                title: show.name,
                subtitle: "Season 1, episode 2: Low Tide",
                url: "http://tv.example/series/u/p/42.mp4",
            },
        ];
        await model.playVod({ ...queue[0], queue });
        const before = Date.now();
        await model.streamEnded();
        // The countdown shows the next episode's real name; nothing new opens until it runs out or Play now.
        expect(model.state.upNext?.title).toBe("Season 1, episode 2: Low Tide");
        expect(model.state.upNext!.startsAt).toBeGreaterThanOrEqual(before + UP_NEXT_MS);
        expect(model.state.vod?.id).toBe(first.id);
        expect(open).toHaveLength(1);
        await model.playUpNextNow();
        expect(model.state.upNext).toBeNull();
        expect(model.state.vod?.id).toBe("e42");
        expect(open.at(-1)).toBe(queue[1].url);
        expect(model.stream.open).toBe(1);

        // Cancel closes the player, as auto-play off would.
        await model.playVod({ ...queue[0], queue });
        await model.streamEnded();
        expect(model.state.upNext).not.toBeNull();
        await model.cancelUpNext();
        expect(model.state.upNext).toBeNull();
        expect(model.state.vod).toBeNull();
        expect(model.state.route).not.toBe("player");

        // Auto-play off leaves at the end, with no countdown.
        await model.setPrefs({ autoPlayNext: false });
        await model.playVod({ ...queue[0], queue });
        await model.streamEnded();
        expect(model.state.upNext).toBeNull();
        expect(model.state.vod).toBeNull();
    });

    it("offers Skip recap after the intro and never fights Skip intro", async () => {
        let at = 5;
        const length = 600;
        const player = {
            open: async () => {},
            close: async () => {},
            position: () => ({ at, length }),
            seekTo: (seconds: number) => {
                at = seconds;
            },
        };
        const model = new AppModel({ ...services(xtream()), player });
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const show = model.visibleTitles("shows")[0];
        await model.openTitle(show);
        const first = model.episodesOf(show)![0];
        await model.playVod({ id: first.id, titleId: show.id, title: show.name, url: first.url, queue: [] });
        // Default intro ends at 85 s; recap starts at 100 s (intro + 15 s).
        expect(model.skipIntroVisible(5, 600, false)).toBe(true);
        expect(model.skipIntroInWindow(5, 600, false)).toBe(true);
        expect(model.skipRecapVisible(5, 600, false)).toBe(false);
        expect(model.skipRecapVisible(110, 600, false)).toBe(true);
        expect(model.skipIntroVisible(110, 600, false)).toBe(false);
        expect(model.skipIntroInWindow(110, 600, false)).toBe(false);
        at = 110;
        model.skipRecap();
        expect(at).toBe(175);
        // A mid-open seek by hand ends the button for this episode (lesson.skipped).
        at = 100;
        model.noteSeek(100, 160);
        expect(model.skipRecapVisible(110, 600, false)).toBe(false);
        await model.setPrefs({ skipRecapMs: 0 });
        expect(model.state.prefs.skipRecapMs).toBe(0);
    });

    it("offers Skip credits for Settings' length, then the length learned from Next by hand", async () => {
        let at = 10;
        const length = 600;
        const player = {
            open: async () => {},
            close: async () => {},
            position: () => ({ at, length }),
            seekTo: (seconds: number) => {
                at = seconds;
            },
        };
        const model = new AppModel({ ...services(xtream()), player });
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const show = model.visibleTitles("shows")[0];
        await model.openTitle(show);
        const first = model.episodesOf(show)![0];
        const queue = [
            { id: first.id, titleId: show.id, title: show.name, url: first.url },
            { id: "e42", titleId: show.id, title: show.name, url: "http://tv.example/series/u/p/42.mp4" },
            { id: "e43", titleId: show.id, title: show.name, url: "http://tv.example/series/u/p/43.mp4" },
        ];
        await model.playVod({ ...queue[0], queue });
        // Settings' 30 s: nothing at 50 s left, the button at 25 s left, and not while paused.
        expect(model.skipCreditsVisible(550, 600, false, false)).toBe(false);
        expect(model.skipCreditsVisible(575, 600, false, false)).toBe(true);
        expect(model.skipCreditsVisible(575, 600, true, false)).toBe(false);
        // With the controls up near the end, Next episode is the button.
        expect(model.skipCreditsVisible(575, 600, false, true)).toBe(false);
        // Next by hand with 50 s left teaches this show's credits.
        at = 550;
        await model.playNextEpisode();
        expect(model.state.vod?.id).toBe("e42");
        expect(model.skipCreditsVisible(550, 600, false, false)).toBe(true);
        expect(model.skipCreditsVisible(540, 600, false, false)).toBe(false);
        // The button starts the next episode on the one connection, and teaches nothing.
        at = 590;
        model.skipCredits();
        await until(() => model.state.vod?.id === "e43");
        expect(model.stream.open).toBe(1);
        // The last episode has nothing to skip to.
        expect(model.skipCreditsVisible(575, 600, false, false)).toBe(false);
        await model.setPrefs({ skipCreditsMs: 0 });
        expect(model.state.prefs.skipCreditsMs).toBe(0);
    });

    it("says when a show's episodes couldn't be read, with Try again", async () => {
        const broken = xtream();
        const model = new AppModel({ ...services(broken), player: { open: async () => {}, close: async () => {} } });
        await model.useLogin(login);
        await until(() => !!model.state.library);
        broken.getJson = async () => {
            throw new Error("offline");
        };
        await model.openTitle(model.visibleTitles("shows")[0]);
        expect(model.state.episodesLoad).toMatchObject({ busy: false, failed: true });
    });
});

async function until(check: () => boolean): Promise<void> {
    for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 0));
    if (!check()) throw new Error("never happened");
}

describe("search, favourites and TMDB details on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [{ category_id: "1", category_name: "News" }],
        get_live_streams: [
            { stream_id: 5, name: "Télé-Québec", category_id: "1" },
            { stream_id: 6, name: "Harbour News", category_id: "1" },
        ],
        get_vod_categories: [{ category_id: "2", category_name: "Drama" }],
        get_vod_streams: [{ stream_id: 7, name: "EN | Paper Boats (2025)", category_id: "2" }],
        get_series_categories: [{ category_id: "3", category_name: "Drama" }],
        get_series: [{ series_id: 4, name: "Harbour Street", category_id: "3" }],
        get_series_info: { episodes: { "1": [{ id: "41", season: 1, episode_num: 1, title: "Harbour Street S01E01" }] } },
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };
    const tmdbAsked: string[] = [];
    let tmdbUp = true;
    const tmdbFetch: Fetch = async (url) => {
        const u = new URL(url);
        tmdbAsked.push(u.pathname);
        const body: unknown = !tmdbUp
            ? null
            : u.pathname === "/3/search/movie"
              ? { results: [{ id: 9 }] }
              : u.pathname === "/3/movie/9"
                ? {
                      id: 9,
                      title: "Paper Boats",
                      overview: "Two friends.",
                      runtime: 112,
                      genres: [{ name: "Drama" }],
                      vote_average: 7.8,
                      videos: { results: [{ site: "YouTube", type: "Trailer", key: "dQw4w9WgXcQ", official: true }] },
                  }
                : u.pathname === "/3/search/tv"
                  ? { results: [{ id: 44 }] }
                  : u.pathname === "/3/tv/44"
                    ? { id: 44, name: "Harbour Street" }
                    : u.pathname === "/3/tv/44/season/1"
                      ? { episodes: [{ episode_number: 1, name: "A Ship Comes In", still_path: "/still.jpg" }] }
                      : null;
        return {
            ok: tmdbUp && body !== null,
            status: tmdbUp ? 200 : 503,
            headers: { get: () => null },
            text: async () => JSON.stringify(body),
            json: async () => body,
        };
    };
    const make = (store = memoryStore()) =>
        new AppModel({
            ...services(xtream, store),
            fetch: tmdbFetch,
            tmdbKey: "k",
            player: { open: async () => {}, close: async () => {} },
        });

    it("finds channels, movies and shows without accents or punctuation, channels first", async () => {
        const model = make();
        await model.useLogin(login);
        await until(() => !!model.state.library);
        model.setQuery("tele que");
        expect(model.results().map(foundName)).toEqual(["Télé-Québec"]);
        model.setQuery("harbour");
        expect(model.results().map((f) => f.kind)).toEqual(["live", "show"]);
        model.setQuery("  ");
        expect(model.results()).toEqual([]);
    });

    it("opens on For you with favourites in the hero and shelves, and Back and Open on follow Settings", async () => {
        const model = make();
        await model.useLogin(login);
        expect(model.state.route).toBe("forYou");
        await until(() => !!model.state.library);
        await model.toggleFavourite("m7", "Paper Boats");
        await model.toggleFavourite("6", "Harbour News");
        const shelves = model.forYouShelves();
        expect(shelves.favouriteMovies.map((x) => x.id)).toEqual(["m7"]);
        expect(shelves.channels.map((c) => c.name)).toEqual(["Harbour News"]);
        expect(shelves.hero[0]).toMatchObject({ item: { id: "m7" }, badge: "favourite" });

        // A channel started from a shelf comes back to For you, through the one connection.
        await model.play(model.state.lineup!.channels[1]!);
        expect(model.state.route).toBe("player");
        await model.stopPlaying();
        expect(model.state.route).toBe("forYou");
        expect(model.stream.open).toBe(0);

        expect(model.backRoute()).toBeNull();
        model.go("movies");
        expect(model.backRoute()).toBe("forYou");
        await model.setPrefs({ startTab: "LIVE" });
        expect(model.homeRoute()).toBe("live");
        expect(model.backRoute()).toBe("live");
        model.go("live");
        expect(model.backRoute()).toBeNull();
        await model.setPrefs({ startTab: "LAST" });
        model.go("shows");
        expect(model.homeRoute()).toBe("shows");
    });

    it("keeps favourites across a restart, shows them as their own category, and says what a star did", async () => {
        const store = memoryStore();
        const model = make(store);
        await model.useLogin(login);
        await until(() => !!model.state.library);
        await model.toggleFavourite("6", "Harbour News");
        expect(model.state.notice).toEqual({ on: true, name: "Harbour News" });
        await model.toggleFavourite("m7", "Paper Boats");
        model.pickCategory(FAVOURITES);
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["Harbour News"]);

        const again = make(store);
        await again.boot();
        expect([...again.state.favourites].sort()).toEqual(["6", "m7"]);
        await again.openBrowse("movies");
        again.pickBrowseCategory("movies", FAVOURITES);
        expect(again.visibleTitles("movies").map((x) => x.id)).toEqual(["m7"]);
        await again.signOut();
        expect(again.state.favourites.size).toBe(0);
    });

    it("records Recent channels newest first and reorders Favourites with up and down", async () => {
        const store = memoryStore();
        const model = make(store);
        await model.useLogin(login);
        await until(() => !!model.state.lineup);
        const a = model.state.lineup!.channels[0]!;
        const b = model.state.lineup!.channels[1]!;
        await model.play(a);
        await model.play(b);
        expect(model.state.recent.map((w) => w.id)).toEqual([b.id, a.id]);
        model.pickCategory(RECENT);
        expect(model.visibleChannels().map((c) => c.id)).toEqual([b.id, a.id]);

        await model.toggleFavourite(a.id, a.name);
        await model.toggleFavourite(b.id, b.name);
        model.pickCategory(FAVOURITES);
        expect(model.visibleChannels().map((c) => c.id)).toEqual([a.id, b.id]);
        await model.moveFavouriteChannel(1, -1);
        expect(model.visibleChannels().map((c) => c.id)).toEqual([b.id, a.id]);

        const again = make(store);
        await again.boot();
        expect(again.state.recent.map((w) => w.id)).toEqual([b.id, a.id]);
        again.pickCategory(FAVOURITES);
        expect(again.visibleChannels().map((c) => c.id)).toEqual([b.id, a.id]);
    });

    it("fills a page from TMDB, with real episode names, and keeps the playlist's own when TMDB is down", async () => {
        const model = make();
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const movie = model.visibleTitles("movies")[0];
        await model.openTitle(movie);
        await until(() => !model.state.detailsLoad.busy && movie.id in model.state.details);
        expect(model.state.details[movie.id]).toMatchObject({
            overview: "Two friends.",
            runtime: 112,
            genres: ["Drama"],
            trailer: "dQw4w9WgXcQ",
        });
        model.openTrailer(model.state.details[movie.id]!.trailer!);
        expect(model.state.route).toBe("trailer");
        expect(model.state.trailer).toBe("dQw4w9WgXcQ");
        model.closeTrailer();
        expect(model.state.route).toBe("title");
        expect(model.state.trailer).toBeNull();

        const show = model.visibleTitles("shows")[0];
        await model.openTitle(show);
        await until(() => !model.state.detailsLoad.busy && show.id in model.state.details);
        await model.loadSeason(show, 1);
        await until(() => Object.keys(model.state.seasons).length > 0);
        const [episode] = model.episodesOf(show)!;
        expect(episode.name).toBeNull();
        expect(model.episodeName(show, episode)).toBe("A Ship Comes In");
        expect(model.episodeInfo(show, episode)?.still).toBe("https://image.tmdb.org/t/p/w300/still.jpg");

        // A stick that can't reach TMDB says so and keeps the playlist's own details.
        const asked = tmdbAsked.length;
        const fresh = make();
        await fresh.useLogin(login);
        tmdbUp = false;
        await until(() => !!fresh.state.library);
        await fresh.openTitle(fresh.visibleTitles("movies")[0]);
        await until(() => !fresh.state.detailsLoad.busy && fresh.state.detailsLoad.id !== null);
        expect(fresh.state.detailsLoad.failed).toBe(true);
        expect(tmdbAsked.length).toBeGreaterThan(asked);
        tmdbUp = true;
    });
});

describe("sorting, hiding adult and 24/7, and Continue Watching on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [
            { category_id: "1", category_name: "News" },
            { category_id: "9", category_name: "XXX | Adults" },
        ],
        get_live_streams: [
            { stream_id: 5, name: "Harbour News", category_id: "1" },
            { stream_id: 6, name: "24/7 Harbour Street", category_id: "1" },
            { stream_id: 8, name: "Late", category_id: "9" },
            { stream_id: 12, name: "After Dark", category_id: "1", is_adult: "1.0" },
        ],
        get_vod_categories: [{ category_id: "2", category_name: "Drama" }],
        get_vod_streams: [
            { stream_id: 7, name: "Paper Boats", category_id: "2", year: "2019", rating: "6", added: "1700000300" },
            { stream_id: 10, name: "A Quiet Bay", category_id: "2", year: "2024", rating: "8.5", added: "1700000100" },
            { stream_id: 11, name: "Lighthouse", category_id: "2", year: "2021", rating: "0", added: "1700000200" },
        ],
        get_series_categories: [{ category_id: "3", category_name: "Drama" }],
        get_series: [{ series_id: 4, name: "Harbour Street", category_id: "3", last_modified: "1700000000" }],
        get_series_info: { episodes: { "1": [{ id: "41", season: 1, episode_num: 1, title: "Harbour Street S01E01" }] } },
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };

    it("hides adult categories by default and 24/7 channels when asked, everywhere, and keeps the choice", async () => {
        const store = memoryStore();
        const model = new AppModel(services(xtream, store));
        await model.boot();
        await model.useLogin(login);
        await until(() => !!model.state.library);
        expect(model.state.prefs).toMatchObject({ hideAdult: true, hide247: false, channelNumbers: true });
        expect(model.shownCategories("live").map((c) => c.name)).toEqual(["News"]);
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["Harbour News", "24/7 Harbour Street"]);
        expect(model.shownChannels().map((c) => c.name)).not.toContain("After Dark");

        await model.setPrefs({ hide247: true });
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["Harbour News"]);
        model.setQuery("harbour");
        expect(model.results().map(foundName)).toEqual(["Harbour News", "Harbour Street"]);

        await model.setPrefs({ hideAdult: false, hide247: false });
        expect(model.visibleChannels().map((c) => c.name)).toContain("After Dark");
        model.pickCategory("9");
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["Late"]);
        await model.setPrefs({ hideAdult: true });
        expect(model.state.category).toBeNull();

        const again = new AppModel(services(xtream, store));
        await again.boot();
        expect(again.state.prefs).toMatchObject({ hideAdult: true, hide247: false });
    });

    it("keeps the channel numbers setting and jumps by number among what's shown", async () => {
        const store = memoryStore();
        const opened: string[] = [];
        const model = new AppModel({
            ...services(xtream, store),
            player: {
                open: async (url: string) => void opened.push(url),
                close: async () => {},
            },
        });
        await model.useLogin(login);
        const [news, loop] = model.shownChannels();
        expect(news.number).toBe(1);
        expect(loop.number).toBe(2);
        expect(await model.jumpToNumber("2")).toBe("jumped");
        expect(model.state.channelId).toBe(loop.id);
        expect(await model.jumpToNumber("2")).toBe("same");
        expect(await model.jumpToNumber("99")).toBe("missing");
        expect(await model.jumpToNumber("0")).toBe("none");
        // Adult channel 3 stays out while Hide adult is on.
        expect(await model.jumpToNumber("3")).toBe("missing");
        await model.setPrefs({ channelNumbers: false });
        const again = new AppModel(services(xtream, store));
        await again.boot();
        expect(again.state.prefs.channelNumbers).toBe(false);
        expect(opened.length).toBeGreaterThan(0);
        expect(model.stream.open).toBe(1);
    });

    it("flips back to the previous live channel and never opens two streams", async () => {
        const opened: string[] = [];
        const model = new AppModel({
            ...services(xtream),
            player: {
                open: async (url: string) => void opened.push(url),
                close: async () => {},
            },
        });
        await model.useLogin(login);
        const [news, loop] = model.shownChannels();
        expect(model.canFlipBack()).toBe(false);
        await model.play(news);
        expect(model.canFlipBack()).toBe(false);
        await model.play(loop);
        expect(model.canFlipBack()).toBe(true);
        expect(await model.flipBack()).toBe(true);
        expect(model.state.channelId).toBe(news.id);
        expect(model.canFlipBack()).toBe(true);
        expect(await model.flipBack()).toBe(true);
        expect(model.state.channelId).toBe(loop.id);
        expect(model.stream.open).toBe(1);
        expect(opened.length).toBe(4);
    });

    it("sorts each tab its own way and keeps it", async () => {
        const store = memoryStore();
        const model = new AppModel(services(xtream, store));
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const names = () => model.visibleTitles("movies").map((x) => x.name);
        expect(names()).toEqual(["Paper Boats", "A Quiet Bay", "Lighthouse"]);
        await model.nextSort("movies");
        expect(model.state.prefs.sortMovies).toBe("added");
        expect(names()).toEqual(["Paper Boats", "Lighthouse", "A Quiet Bay"]);
        await model.setPrefs({ sortMovies: "year" });
        expect(names()).toEqual(["A Quiet Bay", "Lighthouse", "Paper Boats"]);
        await model.setPrefs({ sortMovies: "rating" });
        expect(names()).toEqual(["A Quiet Bay", "Paper Boats", "Lighthouse"]);
        await model.setPrefs({ sortMovies: "title" });
        expect(names()).toEqual(["Lighthouse", "Paper Boats", "A Quiet Bay"]);
        expect(model.state.prefs.sortShows).toBe("provider");

        const again = new AppModel(services(xtream, store));
        await again.boot();
        expect(again.state.prefs.sortMovies).toBe("title");
    });

    it("puts a half-watched movie or episode in Continue watching, and takes it out once finished", async () => {
        let at = 0;
        const player = { open: async () => {}, close: async () => {}, position: () => ({ at, length: 2400 }) };
        const store = memoryStore();
        const model = new AppModel({ ...services(xtream, store), player });
        await model.useLogin(login);
        await until(() => !!model.state.library);
        const show = model.visibleTitles("shows")[0];
        await model.openTitle(show);
        const [episode] = model.episodesOf(show)!;
        await model.playVod({ id: episode.id, titleId: show.id, title: show.name, url: episode.url });
        at = 600;
        await model.stopPlaying();
        expect(model.continueTitles("shows").map((x) => x.name)).toEqual(["Harbour Street"]);
        model.pickBrowseCategory("shows", CONTINUE);
        expect(model.visibleTitles("shows").map((x) => x.name)).toEqual(["Harbour Street"]);

        const again = new AppModel({ ...services(xtream, store), player });
        await again.boot();
        await again.openBrowse("shows");
        expect(again.state.positions[episode.id]).toBe(600);
        expect(again.continueTitles("shows").map((x) => x.name)).toEqual(["Harbour Street"]);

        await model.playVod({ id: episode.id, titleId: show.id, title: show.name, url: episode.url }, 600);
        at = 2390;
        await model.stopPlaying();
        expect(model.continueTitles("shows")).toEqual([]);
        expect(model.state.positions[episode.id]).toBeUndefined();
    });

    it("carries over where movies were left before Continue watching", async () => {
        const store = memoryStore();
        await store.set("tuned:positions", JSON.stringify({ m10: 900, e41: 300 }));
        const model = new AppModel(services(xtream, store));
        await model.useLogin(login);
        await until(() => !!model.state.library);
        await model.openBrowse("movies");
        expect(model.continueTitles("movies").map((x) => x.name)).toEqual(["A Quiet Bay"]);
    });
});

describe("Settings › Countries and languages on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [
            { category_id: "1", category_name: "US| News" },
            { category_id: "2", category_name: "FR| Info" },
            { category_id: "3", category_name: "Sports" },
        ],
        get_live_streams: [
            { stream_id: 5, name: "Harbour News", category_id: "1" },
            { stream_id: 6, name: "Le Port", category_id: "2" },
            { stream_id: 7, name: "Harbour Sports", category_id: "3" },
        ],
        get_vod_categories: [{ category_id: "4", category_name: "EN - Action" }],
        get_vod_streams: [{ stream_id: 8, name: "Harbour Chase", category_id: "4", year: "2020", rating: "7", added: "1700000000" }],
        get_series_categories: [],
        get_series: [],
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };

    it("hides a country, No country and English films with their countries, everywhere, and keeps the choice", async () => {
        const store = memoryStore();
        const model = new AppModel(services(xtream, store));
        await model.boot();
        await model.useLogin(login);
        await until(() => !!model.state.library);
        expect(Object.fromEntries(model.regionCounts())).toEqual({ US: 1, FR: 1, none: 1, EN: 1 });

        await model.setPrefs({ hiddenRegions: ["FR", "none"] });
        expect(model.shownChannels().map((c) => c.name)).toEqual(["Harbour News"]);
        expect(model.shownTitles("movies").map((x) => x.name)).toEqual(["Harbour Chase"]);
        model.setQuery("le port");
        expect(model.results()).toEqual([]);

        // EN follows the English-speaking countries: with the United States off, films filed under "EN" go too.
        await model.setPrefs({ hiddenRegions: ["US"] });
        expect(model.shownChannels().map((c) => c.name)).toEqual(["Le Port", "Harbour Sports"]);
        expect(model.shownTitles("movies")).toEqual([]);

        const again = new AppModel(services(xtream, store));
        await again.boot();
        expect(again.state.prefs.hiddenRegions).toEqual(["US"]);
    });
});

describe("more than one playlist on Vega", () => {
    const one = { kind: "xtream" as const, server: "http://one.example", username: "u", password: "p" };
    const two = { kind: "link" as const, playlistUrl: "http://two.example/list.m3u", name: "Two" };
    const m3u = '#EXTM3U\n#EXTINF:-1 group-title="Kids",Two Kids\nhttp://two.example/live/1.ts\n';
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [{ category_id: "1", category_name: "News" }],
        get_live_streams: [{ stream_id: 5, name: "One News", category_id: "1" }],
        get_vod_categories: [],
        get_vod_streams: [],
        get_series_categories: [],
        get_series: [],
    };
    const both = (premium: boolean): Http => ({
        async getJson(url) {
            const u = new URL(url);
            if (u.pathname === "/api/account/seat") return { status: 200, body: { seat: premium ? "active" : "none" } };
            if (u.pathname === "/api/auth/token") return { status: 200, body: { status: "ok", token: "tok", email: "" } };
            return { status: 200, body: answers[u.searchParams.get("action") ?? "account"] };
        },
        async postJson(url) {
            const u = new URL(url);
            if (u.pathname === "/api/auth/token") return { status: 200, body: { status: "ok", token: "tok", email: "" } };
            if (u.pathname === "/api/account/seat") return { status: 200, body: { seat: premium ? "active" : "none" } };
            return { status: 500, body: null };
        },
        async text(url) {
            if (url.startsWith("http://two.example")) return m3u;
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    });

    it("adds a second playlist with Premium, switches between them with each one's favourites, and removes one", async () => {
        const store = memoryStore();
        const model = new AppModel(services(both(true), store));
        await model.boot();
        await model.useLogin(one);
        await model.toggleFavourite("5", "One News");
        await model.accountLinked("link");
        expect(hasPremium(model.state.account)).toBe(true);

        model.startAdding();
        expect(model.state).toMatchObject({ route: "signin", adding: true });
        await model.useLogin(two);
        expect(model.state.route).toBe("forYou");
        expect(model.state.adding).toBe(false);
        expect(model.state.playlists.map((p) => p.name)).toEqual(["one.example", "Two"]);
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["Two Kids"]);
        expect(model.state.favourites.size).toBe(0);

        await model.switchPlaylist(model.state.playlists[0].id);
        expect(model.state.playlistId).toBe("current");
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["One News"]);
        expect([...model.state.favourites]).toEqual(["5"]);

        // A restart opens the one last used, with every playlist still there.
        const again = new AppModel(services(both(true), store));
        await again.boot();
        expect(again.state.playlists).toHaveLength(2);
        expect(again.state.playlistId).toBe("current");
        expect(again.state.lineup?.channels.map((c) => c.name)).toEqual(["One News"]);

        const second = model.state.playlists[1].id;
        await model.removePlaylist("current");
        expect(model.state.playlists).toHaveLength(2);
        await model.removePlaylist(second);
        expect(model.state.playlists.map((p) => p.name)).toEqual(["one.example"]);
    });

    it("paints a cached playlist before the network answers, and keeps it when refresh fails", async () => {
        let release: (() => void) | null = null;
        let holdRefresh = false;
        const slow = both(true);
        const text = slow.text;
        slow.text = async (url, options) => {
            if (holdRefresh && url.includes("get_live_streams")) {
                await new Promise<void>((r) => {
                    release = r;
                });
                throw new Error("offline");
            }
            return text(url, options);
        };
        const store = memoryStore();
        const model = new AppModel(services(slow, store));
        await model.boot();
        await model.useLogin(one);
        await model.accountLinked("link");
        await model.useLogin(two);
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["Two Kids"]);

        holdRefresh = true;
        await model.switchPlaylist("current");
        expect(model.state.route).toBe("forYou");
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["One News"]);
        expect(model.state.refresh.busy).toBe(true);
        for (let i = 0; i < 40 && !release; i++) await new Promise((r) => setTimeout(r, 5));
        expect(release).toBeTruthy();
        release!();
        for (let i = 0; i < 40 && model.state.refresh.busy; i++) await new Promise((r) => setTimeout(r, 5));
        expect(model.state.refresh.busy).toBe(false);
        expect(model.state.refresh.result?.ok).toBe(false);
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["One News"]);
    });

    it("keeps only the playlist picked without Premium, and the same login reopens rather than adding", async () => {
        const model = new AppModel(services(both(false)));
        await model.boot();
        await model.useLogin(one, [two]);
        expect(model.state.playlists).toHaveLength(1);
        await model.useLogin({ ...one, server: "http://one.example/" });
        expect(model.state.playlists).toHaveLength(1);
    });

    it("never lets an old playlist's download land on the next one", async () => {
        let release: () => void = () => {};
        const slow = both(true);
        const getJson = slow.getJson;
        let hold = true;
        slow.getJson = async (url) => {
            if (hold && url.includes("get_live_streams")) await new Promise<void>((r) => (release = r));
            return getJson(url);
        };
        const store = memoryStore();
        const model = new AppModel(services(slow, store));
        await model.boot();
        const first = model.useLogin(one);
        await new Promise((r) => setTimeout(r, 5));
        hold = false;
        await model.useLogin(two);
        release();
        await first;
        expect(model.state.lineup?.channels.map((c) => c.name)).toEqual(["Two Kids"]);
        expect(model.state.playlistId).not.toBe("current");
    });
});

describe("the guide grid, catch-up and reminders on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const b64 = (s: string) => Buffer.from(s).toString("base64");
    const now = Date.now();
    const sec = (ms: number) => String(Math.floor(ms / 1000));
    const hour = 3600_000;
    const asked: string[] = [];
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" }, server_info: { timezone: "UTC" } },
        get_live_categories: [{ category_id: "1", category_name: "News" }],
        get_live_streams: [
            { stream_id: 5, name: "Harbour News", category_id: "1", tv_archive: 1, tv_archive_duration: 2 },
            { stream_id: 6, name: "Quiet Channel", category_id: "1" },
        ],
        get_vod_categories: [],
        get_vod_streams: [],
        get_series_categories: [],
        get_series: [],
    };
    const table = {
        epg_listings: [
            { title: b64("Morning"), start_timestamp: sec(now - 3 * hour), stop_timestamp: sec(now - 2 * hour) },
            { title: b64("Now"), start_timestamp: sec(now - hour / 2), stop_timestamp: sec(now + hour / 2) },
            { title: b64("Later"), start_timestamp: sec(now + hour), stop_timestamp: sec(now + 2 * hour) },
            { title: b64("Next week"), start_timestamp: sec(now + 7 * 24 * hour), stop_timestamp: sec(now + 7 * 24 * hour + hour) },
        ],
    };
    const xtream: Http = {
        async getJson(url) {
            const u = new URL(url);
            const action = u.searchParams.get("action") ?? "account";
            asked.push(action === "get_simple_data_table" ? `table:${u.searchParams.get("stream_id")}` : action);
            if (action === "get_simple_data_table")
                return { status: 200, body: u.searchParams.get("stream_id") === "5" ? table : { epg_listings: [] } };
            return { status: 200, body: answers[action] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };

    it("reads the guide for the rows on screen only, once, and keeps the window the grid shows", async () => {
        const model = new AppModel(services(xtream));
        await model.useLogin(login);
        expect(model.state.lineup?.timezone).toBe("UTC");
        const [news, quiet] = model.visibleChannels();
        asked.length = 0;
        await model.loadGridRows([news]);
        await model.loadGridRows([news, quiet]);
        expect(asked).toEqual(["table:5", "table:6"]);
        expect(model.state.grid[news.id].map((p) => p.title)).toEqual(["Morning", "Now", "Later"]);
        expect(model.state.grid[quiet.id]).toEqual([]);
        await model.setPrefs({ liveGrid: true });
        expect(model.state.prefs.liveGrid).toBe(true);
    });

    it("loads short EPG for visible Live TV list rows and picks now and next", async () => {
        const short: Http = {
            async getJson(url) {
                const u = new URL(url);
                const action = u.searchParams.get("action") ?? "account";
                asked.push(action === "get_short_epg" ? `short:${u.searchParams.get("stream_id")}` : action);
                if (action === "get_short_epg") {
                    if (u.searchParams.get("stream_id") === "5") {
                        return {
                            status: 200,
                            body: {
                                epg_listings: [
                                    { title: b64("Now"), start_timestamp: sec(now - hour / 2), stop_timestamp: sec(now + hour / 2) },
                                    { title: b64("Later"), start_timestamp: sec(now + hour), stop_timestamp: sec(now + 2 * hour) },
                                ],
                            },
                        };
                    }
                    return { status: 200, body: { epg_listings: [] } };
                }
                return { status: 200, body: answers[action] };
            },
            async postJson() {
                return { status: 500, body: null };
            },
            async text(url) {
                return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
            },
        };
        const model = new AppModel(services(short));
        await model.useLogin(login);
        const [news, quiet] = model.visibleChannels();
        asked.length = 0;
        expect(model.listNowNext(news.id, now)).toEqual({ now: null, next: null, known: false });
        await model.loadListRows([news]);
        await model.loadListRows([news, quiet]);
        expect(asked).toEqual(["short:5", "short:6"]);
        expect(model.listNowNext(news.id, now)).toEqual({ now: "Now", next: "Later", known: true });
        expect(model.listNowShare(news.id, now)).not.toBeNull();
        expect(model.listNowShare(quiet.id, now)).toBeNull();
        expect(model.listNowNext(quiet.id, now)).toEqual({ now: null, next: null, known: true });
        // After the current programme ends, next becomes now without another request.
        expect(model.listNowNext(news.id, now + hour + 1)).toEqual({ now: "Later", next: null, known: true });
    });

    it("seeds the list's now and next from the grid when short EPG was not needed", async () => {
        const model = new AppModel(services(xtream));
        await model.useLogin(login);
        const [news] = model.visibleChannels();
        await model.loadGridRows([news]);
        asked.length = 0;
        await model.loadListRows([news]);
        expect(asked).toEqual([]);
        expect(model.listNowNext(news.id, now)).toEqual({ now: "Now", next: "Later", known: true });
    });

    it("finds a programme by title in the guide already on the stick, and opens the grid on a later one", async () => {
        const model = new AppModel(services(xtream));
        await model.useLogin(login);
        const [news] = model.visibleChannels();
        await model.loadGridRows([news]);
        model.setQuery("lat");
        const hits = model.results().filter((r) => r.kind === "guide");
        expect(hits.map((h) => (h.kind === "guide" ? h.title : ""))).toEqual(["Later"]);
        expect(hits[0]).toMatchObject({ kind: "guide", channel: { id: news.id } });
        await model.openGuideHit(hits[0] as Extract<(typeof hits)[number], { kind: "guide" }>);
        expect(model.state.route).toBe("live");
        expect(model.state.prefs.liveGrid).toBe(true);
        expect(model.state.guideFocus).toEqual({ channelId: news.id, start: hits[0].kind === "guide" ? hits[0].start : 0 });
        model.setQuery("now");
        const onNow = model.results().find((r) => r.kind === "guide");
        expect(onNow).toMatchObject({ kind: "guide", title: "Now" });
    });

    it("warms Xtream guides for search without scrolling the grid, and searches short EPG meanwhile", async () => {
        const sports: Record<string, unknown> = {
            ...answers,
            get_live_streams: [
                { stream_id: 5, name: "Harbour News", category_id: "1", tv_archive: 1, tv_archive_duration: 2 },
                { stream_id: 6, name: "Quiet Channel", category_id: "1" },
                { stream_id: 7, name: "City News", category_id: "1" },
            ],
        };
        const tables: Record<string, unknown> = {
            "5": table,
            "7": {
                epg_listings: [{ title: b64("City Later"), start_timestamp: sec(now + hour), stop_timestamp: sec(now + 2 * hour) }],
            },
        };
        const http: Http = {
            async getJson(url) {
                const u = new URL(url);
                const action = u.searchParams.get("action") ?? "account";
                if (action === "get_simple_data_table") {
                    const id = u.searchParams.get("stream_id") ?? "";
                    asked.push(`table:${id}`);
                    return { status: 200, body: tables[id] ?? { epg_listings: [] } };
                }
                if (action === "get_short_epg") {
                    asked.push(`short:${u.searchParams.get("stream_id")}`);
                    return {
                        status: 200,
                        body: {
                            epg_listings: [
                                { title: b64("Quiet Now"), start_timestamp: sec(now - hour / 2), stop_timestamp: sec(now + hour / 2) },
                            ],
                        },
                    };
                }
                return { status: 200, body: sports[action] };
            },
            async postJson() {
                return { status: 500, body: null };
            },
            async text(url) {
                return JSON.stringify(sports[new URL(url).searchParams.get("action") ?? ""]);
            },
        };
        const model = new AppModel(services(http));
        await model.useLogin(login);
        const quiet = model.visibleChannels().find((c) => c.name === "Quiet Channel")!;
        asked.length = 0;
        await model.loadListRows([quiet]);
        expect(asked).toEqual(["short:6"]);
        model.setQuery("quiet now");
        expect(
            model
                .results()
                .filter((r) => r.kind === "guide")
                .map((r) => (r.kind === "guide" ? r.title : "")),
        ).toEqual(["Quiet Now"]);
        asked.length = 0;
        await model.openSearch();
        await until(() => !model.state.searchGuideLoad.busy && !!model.state.searchGuideLoad.result);
        expect(asked.sort()).toEqual(["table:5", "table:6", "table:7"]);
        expect(model.state.searchGuideLoad).toMatchObject({ busy: false, result: { ok: true } });
        model.setQuery("city lat");
        expect(
            model
                .results()
                .filter((r) => r.kind === "guide")
                .map((r) => (r.kind === "guide" ? r.title : "")),
        ).toEqual(["City Later"]);
        // A second open asks nothing again for channels already indexed on the stick.
        asked.length = 0;
        await model.openSearch();
        await until(() => !model.state.searchGuideLoad.busy);
        expect(asked).toEqual([]);
    });

    it("indexes beyond 500 channels and 2 days ahead on disk without bloating grid, survives restart, and waits for quietStart", async () => {
        const count = 520;
        const targetId = 515;
        const day5Start = sec(now + 5 * 24 * hour);
        const day5Stop = sec(now + 5 * 24 * hour + hour);
        const streams = Array.from({ length: count }, (_, i) => ({
            stream_id: i + 1,
            name: `Channel ${i + 1}`,
            category_id: "1",
        }));
        const asked: string[] = [];
        const http: Http = {
            async getJson(url) {
                const u = new URL(url);
                const action = u.searchParams.get("action") ?? "account";
                if (action === "get_live_streams") return { status: 200, body: streams };
                if (action === "get_live_categories") return { status: 200, body: [{ category_id: "1", category_name: "All" }] };
                if (action === "get_simple_data_table") {
                    const id = u.searchParams.get("stream_id") ?? "";
                    asked.push(id);
                    if (id === String(targetId)) {
                        return {
                            status: 200,
                            body: {
                                epg_listings: [{ title: b64("Day Five Finals"), start_timestamp: day5Start, stop_timestamp: day5Stop }],
                            },
                        };
                    }
                    return { status: 200, body: { epg_listings: [] } };
                }
                return { status: 200, body: answers[action] };
            },
            async postJson() {
                return { status: 500, body: null };
            },
            async text(url) {
                const action = new URL(url).searchParams.get("action") ?? "";
                if (action === "get_live_streams") return JSON.stringify(streams);
                if (action === "get_live_categories") return JSON.stringify([{ category_id: "1", category_name: "All" }]);
                return JSON.stringify(answers[action] ?? []);
            },
        };
        const store = memoryStore();
        const model = new AppModel(services(http, store));
        await model.useLogin(login);
        asked.length = 0;
        await model.loadSearchGuide();
        // Every channel past the old 500-channel cap was indexed, without holding them in memory in state.grid.
        expect(asked).toHaveLength(count);
        expect(Object.keys(model.state.grid)).toHaveLength(0);
        model.setQuery("day five");
        await until(() => model.results().some((r) => r.kind === "guide"));
        expect(model.results().filter((r) => r.kind === "guide")).toMatchObject([
            { kind: "guide", title: "Day Five Finals", channel: { id: String(targetId) } },
        ]);

        const hit = model.results().find((r) => r.kind === "guide")!;
        if (hit.kind !== "guide") throw new Error("Expected a programme");
        await model.openGuideHit(hit);
        expect(model.state.guideFocus).toEqual({ channelId: hit.channel.id, start: hit.start });
        expect(model.state.grid[hit.channel.id]).toContainEqual(expect.objectContaining({ title: hit.title, start: hit.start }));

        // After restart, search finds the day-5 hit from the persisted index with zero provider requests,
        // and background fill waits until quietStart resolves.
        let releaseQuiet!: () => void;
        const quietStart = () => new Promise<void>((resolve) => (releaseQuiet = resolve));
        asked.length = 0;
        const again = new AppModel({ ...services(http, store), quietStart });
        await again.boot();
        expect(asked).toEqual([]);
        again.setQuery("day five");
        await until(() => again.results().some((r) => r.kind === "guide"));
        expect(again.results().filter((r) => r.kind === "guide")).toMatchObject([
            { kind: "guide", title: "Day Five Finals", channel: { id: String(targetId) } },
        ]);
        expect(asked).toEqual([]);
        releaseQuiet();
        await new Promise((r) => setTimeout(r, 20));
        // Fresh shards are not re-fetched on boot.
        expect(asked).toEqual([]);

        // Sign-out clears every guideIndex key from the stick's store.
        await again.signOut();
        expect((await store.keys()).filter((k) => k.includes("guideIndex"))).toEqual([]);
    });

    it("indexes 7 days of an XMLTV link guide for Search while keeping the grid at 2 days", async () => {
        const fmt = (ms: number) => {
            const d = new Date(ms);
            const pad = (n: number) => String(n).padStart(2, "0");
            return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())} +0000`;
        };
        const m3u = `#EXTM3U url-tvg="http://tv.example/guide.xml"\n#EXTINF:-1 tvg-id="ch1" group-title="News",News One\nhttp://tv.example/1.ts\n`;
        const xml = `<tv>
            <programme start="${fmt(now + hour)}" stop="${fmt(now + 2 * hour)}" channel="ch1"><title>Today Show</title></programme>
            <programme start="${fmt(now + 5 * 24 * hour)}" stop="${fmt(now + 5 * 24 * hour + hour)}" channel="ch1"><title>Friday Special</title></programme>
        </tv>`;
        const http: Http = {
            async getJson() {
                return { status: 404, body: null };
            },
            async postJson() {
                return { status: 404, body: null };
            },
            async text(url) {
                return url.includes("guide.xml") ? xml : m3u;
            },
        };
        const model = new AppModel(services(http));
        await model.useLogin({ kind: "link", playlistUrl: "http://tv.example/list.m3u" });
        await model.loadLinkGuide();
        // Grid stays clipped to 2 days (only Today Show); Search finds Friday Special (day 5) via GuideIndex.
        const [ch] = model.visibleChannels();
        expect(model.state.grid[ch.id].map((p) => p.title)).toEqual(["Today Show"]);
        model.setQuery("friday spec");
        await until(() => model.results().some((r) => r.kind === "guide"));
        expect(
            model
                .results()
                .filter((r) => r.kind === "guide")
                .map((r) => (r.kind === "guide" ? r.title : "")),
        ).toEqual(["Friday Special"]);
    });

    it("plays a past programme from its recording through the one connection, and keeps no position for it", async () => {
        const opened: string[] = [];
        const player = {
            open: async (url: string) => void opened.push(url),
            close: async () => {},
            position: () => ({ at: 600, length: 3600 }),
        };
        const model = new AppModel({ ...services(xtream), player });
        await model.useLogin(login);
        model.go("live");
        const [news, quiet] = model.visibleChannels();
        await model.loadGridRows([news, quiet]);
        const morning = model.state.grid[news.id][0];
        expect(await model.playReplay(quiet, morning)).toBe(false);
        expect(await model.playReplay(news, morning)).toBe(true);
        expect(opened[0]).toMatch(/^http:\/\/tv\.example\/timeshift\/u\/p\/60\/\d{4}-\d\d-\d\d:\d\d-\d\d\/5\.ts$/);
        expect(model.state.vod).toMatchObject({ title: "Morning", subtitle: "Harbour News", replay: true });
        expect(model.stream.open).toBe(1);
        await model.stopPlaying();
        expect(model.state.route).toBe("live");
        expect(model.state.positions).toEqual({});
    });

    it("sets a reminder for a programme to come, tells once when it starts, and Watch plays its channel", async () => {
        jest.useFakeTimers({ now });
        try {
            const played: string[] = [];
            const player = { open: async (url: string) => void played.push(url), close: async () => {} };
            const store = memoryStore();
            const model = new AppModel({ ...services(xtream, store), player });
            await model.useLogin(login);
            const [news] = model.visibleChannels();
            await model.loadGridRows([news]);
            const later = model.state.grid[news.id][2];
            await model.toggleReminder(news, later);
            expect(model.state.reminders).toHaveLength(1);
            expect(model.state.notice?.text).toContain("Later");

            // It's kept across a restart.
            const again = new AppModel({ ...services(xtream, store), player });
            await again.boot();
            expect(again.state.reminders.map((r) => r.title)).toEqual(["Later"]);

            await jest.advanceTimersByTimeAsync(hour + 1000);
            expect(model.state.due).toMatchObject({ title: "Later", channelName: "Harbour News" });
            await model.watchDue();
            expect(model.state.due).toBeNull();
            expect(model.state.route).toBe("player");
            expect(played.at(-1)).toBe(news.url);
            expect(model.state.reminders).toHaveLength(0);
            again.dismissDue();
        } finally {
            jest.useRealTimers();
        }
    });

    it("reads a link's guide once, with progress, keeping only its channels, and says when it fails", async () => {
        const t0 = new Date(now - 30 * 60_000);
        const t1 = new Date(now + 30 * 60_000);
        const stamp = (d: Date) => d.toISOString().replace(/[-:T]/g, "").slice(0, 14) + " +0000";
        let guideUp = true;
        const xml =
            '<?xml version="1.0"?><tv><channel id="news"><display-name>News</display-name></channel>' +
            `<programme channel="news" start="${stamp(t0)}" stop="${stamp(t1)}"><title>Evening News</title><desc>Today.</desc></programme>` +
            `<programme channel="other" start="${stamp(t0)}" stop="${stamp(t1)}"><title>Not ours</title></programme></tv>`;
        const m3u = '#EXTM3U url-tvg="http://guide.example/epg.xml"\n#EXTINF:-1 tvg-id="news",News\nhttp://tv.example/live/1.ts\n';
        const progress: number[] = [];
        const link: Http = {
            async getJson() {
                return { status: 500, body: null };
            },
            async postJson() {
                return { status: 500, body: null };
            },
            async text(url, options) {
                if (url.startsWith("http://guide.example")) {
                    if (!guideUp) throw new Error("offline");
                    options?.onProgress?.({ loaded: xml.length, total: xml.length });
                    return xml;
                }
                return m3u;
            },
        };
        const model = new AppModel(services(link));
        await model.useLogin({ kind: "link", playlistUrl: "http://tv.example/list.m3u" });
        model.subscribe(() => model.state.gridLoad.progress?.loaded && progress.push(model.state.gridLoad.progress.loaded));
        const [news] = model.visibleChannels();
        await model.loadGridRows([news]);
        expect(model.state.grid[news.id]).toEqual([
            {
                start: t0.getTime() - (t0.getTime() % 1000),
                stop: t1.getTime() - (t1.getTime() % 1000),
                title: "Evening News",
                desc: "Today.",
            },
        ]);
        expect(progress.length).toBeGreaterThan(0);
        expect(model.state.gridLoad).toMatchObject({ busy: false, result: { ok: true } });

        guideUp = false;
        await model.loadLinkGuide(true);
        expect(model.state.gridLoad).toMatchObject({ busy: false, result: { ok: false } });
    });
});

describe("local M3U file playlists on Vega", () => {
    it("stores a copy, loads channels from it, and refreshes without the network", async () => {
        const m3u =
            '#EXTM3U url-tvg="http://guide.example/epg.xml"\n#EXTINF:-1 tvg-id="news" group-title="News",News\nhttp://tv.example/live/1.ts\n';
        const store = memoryStore();
        const model = new AppModel(
            services(
                http({
                    "/api/auth/token": () => ({ status: 200, body: { status: "ok", token: "tok", email: "" } }),
                    "/api/account/seat": () => ({ status: 200, body: { seat: "none" } }),
                    "/api/backup": () => ({ status: 404, body: null }),
                }),
                store,
            ),
        );
        await model.usePlaylistFile(m3u, "", "Home file");
        expect(model.state.login).toMatchObject({ kind: "file", name: "Home file" });
        expect(model.state.lineup?.channels).toEqual([expect.objectContaining({ name: "News", url: "http://tv.example/live/1.ts" })]);
        expect(model.state.lineup?.guideUrl).toBe("http://guide.example/epg.xml");
        const id = model.state.login && model.state.login.kind === "file" ? model.state.login.storageId : "";
        expect(await store.get(`tuned:playlist-file:${id}`)).toContain("#EXTM3U");

        await expect(model.usePlaylistFile("not a playlist")).rejects.toThrow(/bad playlist file/i);

        await model.refreshNow();
        expect(model.state.lineup?.channels[0]?.name).toBe("News");
        expect(model.state.refresh).toMatchObject({ busy: false, result: { ok: true } });
    });
});

describe("live events and auto-tune on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const b64 = (s: string) => Buffer.from(s).toString("base64");
    const now = Date.now();
    const sec = (ms: number) => String(Math.floor(ms / 1000));
    const hour = 3600_000;
    const asked: string[] = [];
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" }, server_info: { timezone: "UTC" } },
        get_live_categories: [
            { category_id: "1", category_name: "Sports" },
            { category_id: "2", category_name: "PPV" },
            { category_id: "3", category_name: "News" },
        ],
        get_live_streams: [
            { stream_id: 10, name: "US| ESPN", category_id: "1" },
            { stream_id: 11, name: "CA| TSN 1", category_id: "1" },
            { stream_id: 12, name: "PPV 1: UFC 312", category_id: "2" },
            { stream_id: 13, name: "ES| PPV 2: UFC 312", category_id: "2" },
            { stream_id: 14, name: "CNN", category_id: "3" },
        ],
        get_vod_categories: [],
        get_vod_streams: [],
        get_series_categories: [],
        get_series: [],
    };
    const listing = (title: string, from: number, to: number) => ({
        title: b64(title),
        start_timestamp: sec(from),
        stop_timestamp: sec(to),
    });
    const tables: Record<string, unknown> = {
        "10": {
            epg_listings: [
                listing("Leafs vs. Canucks", now - hour, now + 2 * hour),
                listing("Raptors vs. Celtics", now + 3 * hour, now + 5 * hour),
            ],
        },
        "11": { epg_listings: [listing("LIVE: Leafs vs. Canucks", now - hour, now + 2 * hour)] },
    };
    const xtream: Http = {
        async getJson(url) {
            const u = new URL(url);
            const action = u.searchParams.get("action") ?? "account";
            if (action === "get_simple_data_table") {
                const id = u.searchParams.get("stream_id") ?? "";
                asked.push(`table:${id}`);
                return { status: 200, body: tables[id] ?? { epg_listings: [] } };
            }
            return { status: 200, body: answers[action] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };
    const idOf = (model: AppModel, name: string) => model.state.lineup!.channels.find((c) => c.name === name)!.id;

    it("lists events from the sports channels' guides and their names, reading only sports channels", async () => {
        const model = new AppModel(services(xtream));
        await model.useLogin(login);
        asked.length = 0;
        await model.openEvents();
        expect(model.state.route).toBe("events");
        expect(asked.sort()).toEqual(["table:10", "table:11", "table:12", "table:13"]);
        expect(model.state.eventsLoad).toMatchObject({ busy: false, result: { ok: true } });
        const [game, ufc, later] = model.state.events;
        expect(game).toMatchObject({ title: "Leafs vs. Canucks", channels: [idOf(model, "US| ESPN"), idOf(model, "CA| TSN 1")] });
        expect(ufc).toMatchObject({ title: "UFC 312", timeKnown: false });
        expect(ufc.channels).toHaveLength(2);
        expect(later.title).toBe("Raptors vs. Celtics");
        // A second visit reads nothing again.
        asked.length = 0;
        await model.openEvents();
        expect(asked).toEqual([]);
    });

    it("auto-tunes one channel at a time, best first, moving on when one fails and remembering what worked", async () => {
        let open = 0;
        let most = 0;
        const opened: string[] = [];
        const player = {
            open: async (url: string) => {
                opened.push(url);
                most = Math.max(most, ++open);
            },
            close: async () => void open--,
        };
        const model = new AppModel({ ...services(xtream), player });
        await model.useLogin(login);
        await model.openEvents();
        const ufc = model.state.events.find((e) => e.title === "UFC 312")!;
        await model.tuneEvent(ufc.title, ufc.channels);
        // No country first, then the Spanish one.
        expect(model.state.tune).toMatchObject({ title: "UFC 312", at: 0, found: false });
        expect(model.state.tune!.ids).toEqual([idOf(model, "PPV 1: UFC 312"), idOf(model, "ES| PPV 2: UFC 312")]);
        model.playback("failed");
        await until(() => model.state.tune?.at === 1);
        await until(() => opened.length === 2);
        model.playback("playing");
        expect(model.state.tune).toMatchObject({ at: 1, found: true });
        expect(model.health.of(idOf(model, "PPV 1: UFC 312")).deadAt).toBeGreaterThan(0);
        expect(model.health.of(idOf(model, "ES| PPV 2: UFC 312")).okAt).toBeGreaterThan(0);
        // Next stream past the last says none played and lets go of the stream.
        await model.nextStream();
        expect(model.state.tune).toMatchObject({ failed: true });
        expect(open).toBe(0);
        expect(most).toBe(1);
        // Try again starts from the best one, which now goes last for having failed.
        await model.retryTune();
        expect(model.state.tune!.at).toBe(0);
        await model.stopPlaying();
        expect(model.state.tune).toBeNull();
        expect(model.state.route).toBe("events");
    });

    it("a later event's bell sets a reminder that auto-tunes it, and nothing found says so", async () => {
        const model = new AppModel(services(xtream));
        await model.useLogin(login);
        await model.openEvents();
        const later = model.state.events.find((e) => e.title === "Raptors vs. Celtics")!;
        await model.toggleEventReminder(later);
        expect(model.hasEventReminder(later)).toBe(true);
        expect(model.state.reminders[0]).toMatchObject({ title: "Raptors vs. Celtics", tune: true });
        (model as unknown as { set(p: object): void }).set({ due: model.state.reminders[0] });
        await model.watchDue();
        expect(model.state.tune).toMatchObject({ title: "Raptors vs. Celtics" });
        expect(model.state.tune!.ids[0]).toBe(idOf(model, "US| ESPN"));
        await model.stopPlaying();
        await model.tuneEvent("Bobsleigh Final");
        expect(model.state.tune).toBeNull();
        expect(model.state.notice?.text).toContain("Bobsleigh Final");
        await model.setPrefs({ tuneWaitS: 12 });
        expect(model.state.prefs.tuneWaitS).toBe(12);
        await model.toggleEventReminder(later);
        expect(model.hasEventReminder(later)).toBe(false);
    });
});

describe("profiles, kids and PINs on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [
            { category_id: "1", category_name: "News" },
            { category_id: "2", category_name: "Kids" },
        ],
        get_live_streams: [
            { stream_id: 5, name: "Harbour News", category_id: "1" },
            { stream_id: 6, name: "Puffin Cartoons", category_id: "2" },
        ],
        get_vod_categories: [{ category_id: "3", category_name: "Drama" }],
        get_vod_streams: [{ stream_id: 7, name: "Paper Boats", category_id: "3" }],
        get_series_categories: [],
        get_series: [],
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson(url) {
            return new URL(url).pathname === "/api/auth/token"
                ? { status: 200, body: { status: "ok", token: "tok", email: "" } }
                : { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };
    const hashed = (pin: string) => {
        const salt = Buffer.alloc(16, 3);
        return `v1:${salt.toString("base64")}:${pbkdf2Sync(pin, salt, 120_000, 32, "sha256").toString("base64")}`;
    };
    // Android's sync copy as the server keeps it, 64-bit ids written as bare numbers.
    const backup = `{"fingerprint":"f","changedAt":1,"copy":{"version":3,"playlists":[],
        "profiles":[
            {"id":7340000000000000001,"name":"Mel","colour":1,"kids":false,"favourites":[
                {"itemId":${fnv64("1|7|Paper Boats")},"position":1},{"itemId":${fnv64("0|5|Harbour News")},"position":0}]},
            {"id":7340000000000000002,"name":"Pip","colour":3,"kids":true,"avatar":"fox","favourites":[]},
            {"id":7340000000000000003,"name":"Sam","colour":5,"kids":false,"pinHash":"${hashed("1234")}","favourites":[]}],
        "settings":{"adult_pin":{"s":"${hashed("4321")}"},"followed_events":{"set":["Leafs"]}}}}`;
    const accountFetch: Fetch = async (url) => {
        const path = new URL(url).pathname;
        const body =
            path === "/api/backup" ? backup : path === "/api/auth/token" ? '{"status":"ok","token":"tok","email":""}' : '{"seat":"active"}';
        return { ok: true, status: 200, headers: { get: () => null }, text: async () => body, json: async () => JSON.parse(body) };
    };
    const make = (store = memoryStore()) => new AppModel({ ...services(xtream, store), fetch: accountFetch });

    it("asks who's watching, starts each profile with the account's favourites, and reads followed teams", async () => {
        const store = memoryStore();
        const model = make(store);
        await model.useLogin(login);
        await model.refreshLibrary();
        await model.accountLinked("link");
        expect(model.state.route).toBe("profiles");
        expect(model.state.profiles.profiles.map((p) => p.name)).toEqual(["Mel", "Pip", "Sam"]);
        expect(model.state.follows).toEqual(["Leafs"]);
        const [mel, pip, sam] = model.state.profiles.profiles;
        expect(mel.id).toBe("7340000000000000001");

        expect(model.lockFor(mel)).toBe("none");
        await model.useProfile(mel.id);
        expect(model.state.route).toBe("forYou");
        expect([...model.state.favourites]).toEqual(["5", "m7"]);
        // Once only: unstarring stays unstarred.
        await model.toggleFavourite("5", "Harbour News");
        await model.useProfile(mel.id);
        expect([...model.state.favourites]).toEqual(["m7"]);

        // Moving into a kids profile never asks; it sees kids channels only, and its own favourites.
        expect(model.lockFor(pip)).toBe("none");
        await model.useProfile(pip.id);
        expect(model.shownChannels().map((c) => c.name)).toEqual(["Puffin Cartoons"]);
        expect(model.shownCategories("live").map((c) => c.name)).toEqual(["Kids"]);
        expect(model.shownTitles("movies")).toEqual([]);
        expect(model.state.favourites.size).toBe(0);

        // Leaving it needs the parental PIN; a profile with its own PIN needs that.
        expect(model.lockFor(mel)).toBe("parental");
        expect(model.lockFor(sam)).toBe("profile");
        expect(await model.checkPin("1111", sam.pinHash)).toBe("wrong");
        expect(await model.checkPin("1234", sam.pinHash)).toBe("ok");
        expect(await model.checkPin("4321", model.state.profiles.parentalPin)).toBe("ok");

        // Opening the app again asks again, the last one used first in line.
        const again = make(store);
        await again.boot();
        expect(again.state.route).toBe("profiles");
        expect(again.currentProfile()?.name).toBe("Pip");
        expect(again.state.follows).toEqual(["Leafs"]);
    }, 20_000);

    it("forgets the profiles when the account signs out", async () => {
        const model = make();
        await model.useLogin(login);
        await model.accountLinked("link");
        await model.useProfile(model.state.profiles.profiles[1].id);
        expect(model.kids()).toBe(true);
        await model.signOutOfAccount().catch(() => undefined);
        expect(model.state.profiles.profiles).toEqual([]);
        expect(model.kids()).toBe(false);
        expect(model.shownChannels().length).toBe(2);
    });
});

describe("channel and group locks on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [
            { category_id: "1", category_name: "News" },
            { category_id: "2", category_name: "Kids" },
        ],
        get_live_streams: [
            { stream_id: 5, name: "Harbour News", category_id: "1", num: 1 },
            { stream_id: 6, name: "City Night", category_id: "1", num: 2 },
            { stream_id: 7, name: "Lake Weather", category_id: "1", num: 3 },
            { stream_id: 8, name: "Puffin Cartoons", category_id: "2", num: 4 },
        ],
        get_vod_categories: [],
        get_vod_streams: [],
        get_series_categories: [],
        get_series: [],
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };
    const hashed = (pin: string) => {
        const salt = Buffer.alloc(16, 3);
        return `v1:${salt.toString("base64")}:${pbkdf2Sync(pin, salt, 120_000, 32, "sha256").toString("base64")}`;
    };
    const city = `c:${fnv64("0|6|City Night")}`;
    // The phone locked City Night: the lock comes with the account's settings, beside the parental PIN.
    const backup = `{"fingerprint":"f","changedAt":1,"copy":{"version":3,"playlists":[],
        "profiles":[
            {"id":7340000000000000001,"name":"Mel","colour":1,"kids":false,"favourites":[]},
            {"id":7340000000000000002,"name":"Pip","colour":3,"kids":true,"favourites":[]}],
        "settings":{"adult_pin":{"s":"${hashed("4321")}"},"locks":{"set":["${city}"]}}}}`;
    const accountFetch: Fetch = async (url) => {
        const path = new URL(url).pathname;
        const body =
            path === "/api/backup" ? backup : path === "/api/auth/token" ? '{"status":"ok","token":"tok","email":""}' : '{"seat":"active"}';
        return { ok: true, status: 200, headers: { get: () => null }, text: async () => body, json: async () => JSON.parse(body) };
    };

    it("asks the parental PIN for a locked channel, which opens every lock until the profile switches, and kids never open", async () => {
        let open = 0;
        let highest = 0;
        const player = {
            open: async () => {
                open += 1;
                highest = Math.max(highest, open);
            },
            close: async () => {
                open = Math.max(0, open - 1);
            },
        };
        const store = memoryStore();
        const model = new AppModel({ ...services(xtream, store), fetch: accountFetch, player });
        await model.useLogin(login);
        await model.accountLinked("link");
        const [mel, pip] = model.state.profiles.profiles;
        await model.useProfile(mel.id);
        expect(model.state.prefs.locks).toEqual([city]);
        const named = (name: string) => model.shownChannels().find((c) => c.name === name)!;
        const [harbour, night, lake] = [named("Harbour News"), named("City Night"), named("Lake Weather")];
        // Locked channels stay in the list, with a padlock.
        expect(model.visibleChannels().map((c) => c.name)).toContain("City Night");
        expect([model.lockMark(harbour), model.lockMark(night)]).toEqual(["none", "locked"]);

        // Up and down and a typed number step past it.
        await model.play(harbour);
        await model.zap(1);
        expect(model.state.channelId).toBe(lake.id);
        await model.zap(-1);
        expect(model.state.channelId).toBe(harbour.id);
        expect(await model.jumpToNumber(String(night.number))).toBe("locked");
        expect(model.state.channelId).toBe(harbour.id);

        // Picking it asks for the PIN and plays nothing; Back leaves it shut.
        await model.play(night);
        expect(model.state.lockAsk).toEqual({ open: true });
        expect(model.state.channelId).toBe(harbour.id);
        model.lockCancelled();
        expect(model.state).toMatchObject({ lockAsk: null, locksOpen: false });

        // The PIN plays it and opens every lock, on the one connection.
        await model.play(night);
        expect(await model.checkPin("4321", model.state.profiles.parentalPin)).toBe("ok");
        await model.lockAnswered();
        expect(model.state).toMatchObject({ channelId: night.id, lockAsk: null, locksOpen: true });
        expect(model.lockMark(night)).toBe("open");
        await model.zap(-1);
        await model.zap(1);
        expect(model.state.channelId).toBe(night.id);
        expect(highest).toBe(1);

        // While open, a lock changes without the PIN.
        await model.setGroupLocked("Kids", true);
        expect(model.state.lockAsk).toBeNull();
        expect(model.state.prefs.locks).toEqual([city, "g:0:Kids"]);

        // Shut again, changing one asks for the PIN, and typing it opens nothing.
        model.relockChannels();
        expect(model.state.locksOpen).toBe(false);
        await model.setChannelLocked(harbour, true);
        expect(model.state.lockAsk).toEqual({ open: false });
        await model.lockAnswered();
        expect(model.state.prefs.locks).toContain(`c:${fnv64("0|5|Harbour News")}`);
        expect(model.state.locksOpen).toBe(false);
        expect(model.lockMark(harbour)).toBe("locked");

        // Switching profile shuts them; a kids profile is refused without being asked, and can't change a lock.
        model.lockSession.unlock();
        await model.stopPlaying();
        await model.useProfile(pip.id);
        expect(model.state.locksOpen).toBe(false);
        const puffin = named("Puffin Cartoons");
        await model.play(puffin);
        expect(model.state).toMatchObject({ lockAsk: null, notice: { text: t.lockRefused } });
        expect(model.state.route).not.toBe("player");
        model.lockSession.unlock();
        expect(model.refused(puffin)).toBe(true);
        await model.setGroupLocked("Kids", false);
        expect(model.state.prefs.locks).toContain("g:0:Kids");
        expect(model.canChangeLocks()).toBe(false);

        // Kept on the stick and in the backup's settings; the stick starts shut.
        expect(prefsToTvSettings(model.state.prefs).locks).toEqual(model.state.prefs.locks);
        const again = new AppModel({ ...services(xtream, store), fetch: accountFetch, player });
        await again.boot();
        expect(again.state.prefs.locks).toEqual(model.state.prefs.locks);
        expect(again.state.locksOpen).toBe(false);
    }, 30_000);
});

describe("your own lists, account Favourites and renamed channels on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [{ category_id: "1", category_name: "News" }],
        get_live_streams: [
            { stream_id: 5, name: "Harbour News", category_id: "1" },
            { stream_id: 6, name: "Puffin Weather", category_id: "1" },
        ],
        get_vod_categories: [{ category_id: "3", category_name: "Drama" }],
        get_vod_streams: [
            { stream_id: 7, name: "Paper Boats", category_id: "3" },
            { stream_id: 8, name: "Quiet Orchard", category_id: "3" },
        ],
        get_series_categories: [{ category_id: "4", category_name: "Shows" }],
        get_series: [{ series_id: 9, name: "Harbour Town", category_id: "4" }],
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };
    const news = fnv64("0|5|Harbour News");
    const weather = fnv64("0|6|Puffin Weather");
    const boats = fnv64("1|7|Paper Boats");
    const orchard = fnv64("1|8|Quiet Orchard");
    const harbourShow = showFavouriteId(searchText("Harbour Town"));
    const start = `{"fingerprint":"f","changedAt":1,"copy":{"version":3,"playlists":[],
        "profiles":[{"id":7340000000000000001,"name":"Mel","colour":1,"kids":false,"favourites":[{"itemId":${orchard},"position":0},{"itemId":${harbourShow},"position":1}],
            "lists":[{"id":7340000000000000099,"name":"Weekend","position":0,"createdAt":1,"items":[
                {"itemId":${weather},"addedAt":2,"position":1},{"itemId":${news},"addedAt":1,"position":0},{"itemId":${boats},"addedAt":3,"position":2}]}]}],
        "channelEdits":[{"itemId":${news},"name":"Harbour 24","logo":"https://logos.example/h.png"}],
        "settings":{}}}`;
    /** The account's backup as the server keeps it: a version, and a PUT that must name it. */
    const server = (premium = true) => {
        const s = { text: start, version: 4, puts: 0, down: false };
        const fetch: Fetch = async (url, init) => {
            const path = new URL(url).pathname;
            const reply = (status: number, body: string, version?: number) => ({
                ok: status < 300,
                status,
                headers: { get: (h: string) => (h === "X-Backup-Version" && version !== undefined ? String(version) : null) },
                text: async () => body,
                json: async () => JSON.parse(body),
            });
            if (path === "/api/backup" && init?.method === "PUT") {
                if (s.down) return reply(503, "{}");
                const wanted = (init.headers as Record<string, string>)["If-Match"];
                if (wanted !== `"${s.version}"`) return reply(409, "{}");
                s.text = typeof init.body === "string" ? init.body : "";
                s.version += 1;
                s.puts += 1;
                return reply(200, "{}");
            }
            if (path === "/api/backup") return reply(200, s.text, s.version);
            if (path === "/api/auth/token") return reply(200, '{"status":"ok","token":"tok","email":""}');
            return reply(200, premium ? '{"seat":"active"}' : '{"seat":"none"}');
        };
        return { s, fetch };
    };
    const ready = async (premium = true) => {
        const { s, fetch } = server(premium);
        const model = new AppModel({ ...services(xtream), fetch });
        await model.useLogin(login);
        await model.refreshLibrary();
        await model.accountLinked("link");
        await model.useProfile("7340000000000000001");
        return { model, s };
    };

    it("shows the account's lists after Favourites, a renamed channel under its new name, and finds it by either", async () => {
        const { model } = await ready();
        expect(model.canUseLists()).toBe(true);
        expect([...model.state.favourites].sort()).toEqual(["m8", "s9"]);
        expect(model.shownChannels().map((c) => c.name)).toEqual(["Harbour 24", "Puffin Weather"]);
        expect(model.shownChannels()[0].logo).toBe("https://logos.example/h.png");
        // Channels in the order they were added; movies in the playlist's.
        const [live] = model.listCategories("live");
        expect(live).toMatchObject({ name: "Weekend", count: 2 });
        model.pickCategory(live.id);
        expect(model.visibleChannels().map((c) => c.name)).toEqual(["Harbour 24", "Puffin Weather"]);
        expect(model.listCategories("movies")).toMatchObject([{ name: "Weekend", count: 1 }]);
        for (const q of ["harbour 24", "harbour news"]) {
            model.setQuery(q);
            expect(model.results().map(foundName)).toEqual(["Harbour 24"]);
        }
    });

    it("adds to a list, makes a new one with the item inside, deletes it, and stars into the account", async () => {
        const { model, s } = await ready();
        const list = model.myLists()[0];
        model.openAddToList("m8", "Quiet Orchard");
        await model.setInList(list.id, true);
        expect(s.puts).toBe(1);
        expect(model.myLists()[0].items).toContain(orchard);
        expect(model.state.listSave).toEqual({ busy: null, problem: null });

        expect(await model.newList("Rainy days")).toBe(true);
        const made = model.myLists().find((l) => l.name === "Rainy days");
        expect(made?.items).toEqual([orchard]);
        expect(s.text).toContain('"Rainy days"');
        // 64-bit ids stay whole in what goes back.
        expect(s.text).toContain(`"itemId":${orchard}`);
        model.closeAddToList();

        expect(await model.deleteList(made!.id)).toBe(true);
        expect(model.myLists().map((l) => l.name)).toEqual(["Weekend"]);

        await model.toggleFavourite("5", "Harbour 24");
        expect([...model.state.favourites].sort()).toEqual(["5", "m8", "s9"]);
        expect(s.text).toContain(`"itemId":${news}`);
        expect(s.puts).toBe(4);
    });

    it("stars a whole show into the account with Android's showFavouriteId, and clears it again", async () => {
        const { model, s } = await ready();
        expect(model.state.favourites.has("s9")).toBe(true);
        model.pickBrowseCategory("shows", FAVOURITES);
        expect(model.visibleTitles("shows").map((t) => t.id)).toEqual(["s9"]);

        await model.toggleFavourite("s9", "Harbour Town");
        expect(model.state.favourites.has("s9")).toBe(false);
        expect(s.text).not.toContain(`"itemId":${harbourShow}`);
        expect(s.puts).toBe(1);

        await model.toggleFavourite("s9", "Harbour Town");
        expect(model.state.favourites.has("s9")).toBe(true);
        expect(s.text).toContain(`"itemId":${harbourShow}`);
        expect(model.favouriteAndroidIdOf("s9")).toBe(harbourShow);
        expect(model.androidIdOf("s9")).toBeNull();
    });

    it("puts a star back and says why when the account didn't take it", async () => {
        const { model, s } = await ready();
        s.down = true;
        await model.toggleFavourite("m8", "Quiet Orchard");
        expect(model.state.favourites.has("m8")).toBe(true);
        expect(model.state.notice?.text).toBeTruthy();
        model.openAddToList("5", "Harbour 24");
        await model.setInList(model.myLists()[0].id, false);
        expect(model.state.listSave.problem).toBe("offline");
        expect(model.myLists()[0].items).toContain(news);
    });

    it("keeps lists to Premium: a free account stars on the stick, and sees no lists", async () => {
        const { model, s } = await ready(false);
        expect(model.canUseLists()).toBe(false);
        expect(model.listCategories("live")).toEqual([]);
        expect(s.puts).toBe(0);
    });
});

describe("Trakt and Simkl on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [{ category_id: "1", category_name: "News" }],
        get_live_streams: [{ stream_id: 5, name: "Harbour News", category_id: "1" }],
        get_vod_categories: [],
        get_vod_streams: [],
        get_series_categories: [],
        get_series: [],
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };
    const make = (backup: string) => {
        const sent: { path: string; body: any }[] = [];
        const polls = ["authorization_pending", "slow_down"];
        const traktPolls = [400, 429];
        const fetch: Fetch = async (url, init) => {
            const u = new URL(url);
            const reply = (status: number, body: unknown) => ({
                ok: status < 300,
                status,
                headers: { get: () => null },
                text: async () => JSON.stringify(body),
                json: async () => body,
            });
            if (u.host === "api.simkl.com") {
                sent.push({
                    path: u.pathname,
                    body: typeof init?.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : init?.body,
                });
                if (u.pathname === "/oauth2/device")
                    return reply(200, {
                        device_code: "d",
                        user_code: "QW7E",
                        verification_uri: "https://simkl.com/pin",
                        expires_in: 900,
                        interval: 1,
                    });
                if (u.pathname === "/oauth2/token") {
                    const error = polls.shift();
                    return error ? reply(400, { error }) : reply(200, { access_token: "a", refresh_token: "r", expires_in: 90 * 86400 });
                }
                if (u.pathname === "/users/settings") return reply(200, { user: { name: "Robin" } });
                return reply(201, {});
            }
            if (u.host === "api.trakt.tv") {
                sent.push({
                    path: `trakt${u.pathname}`,
                    body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
                });
                if (u.pathname === "/oauth/device/code")
                    return reply(200, {
                        device_code: "td",
                        user_code: "TR4K",
                        verification_url: "https://trakt.tv/activate",
                        expires_in: 600,
                        interval: 1,
                    });
                if (u.pathname === "/oauth/device/token") {
                    const status = traktPolls.shift();
                    return status
                        ? reply(status, {})
                        : reply(200, {
                              access_token: "ta",
                              refresh_token: "tr",
                              expires_in: 90 * 86400,
                              created_at: Math.floor(Date.now() / 1000),
                          });
                }
                if (u.pathname === "/users/settings") return reply(200, { user: { username: "robin" } });
                return reply(201, {});
            }
            if (u.pathname === "/api/backup") return { ...reply(200, null), text: async () => backup };
            if (u.pathname === "/api/auth/token") return reply(200, { status: "ok", token: "tok", email: "" });
            return reply(200, { seat: "active" });
        };
        let at = 0;
        const player = { open: async () => {}, close: async () => {}, position: () => ({ at, length: 2000 }) };
        const model = new AppModel({ ...services(xtream), fetch, player, simklId: "cid", traktId: "tid" });
        return { model, sent, seek: (s: number) => (at = s) };
    };
    const noProfiles = '{"fingerprint":"f","changedAt":1,"copy":{"version":3,"playlists":[],"profiles":[],"settings":{}}}';
    const movie = {
        id: "m7",
        titleId: "m7",
        title: "Paper Boats",
        url: "http://tv.example/movie/u/p/7.mp4",
        scrobble: { type: "movie" as const, title: "Paper Boats", year: 2025 },
    };

    afterEach(() => jest.useRealTimers());

    it("connects with a code, then tells Simkl a movie started, paused and stopped", async () => {
        const { model, sent, seek } = make(noProfiles);
        await model.useLogin(login);
        await model.accountLinked("link");
        expect(model.trackerOn("simkl")).toBe(true);
        jest.useFakeTimers();
        const connecting = model.connectTracker("simkl");
        await jest.advanceTimersByTimeAsync(0);
        expect(model.state.trackers.simkl.code?.userCode).toBe("QW7E");
        expect(model.state.trackers.simkl.busy).toBe(true);
        await jest.advanceTimersByTimeAsync(1000); // waiting
        await jest.advanceTimersByTimeAsync(1000); // slow down: the next ask waits 6 s
        await jest.advanceTimersByTimeAsync(5000);
        expect(model.state.trackers.simkl.signedIn).toBe(false);
        await jest.advanceTimersByTimeAsync(1000);
        await connecting;
        jest.useRealTimers();
        expect(model.state.trackers.simkl).toMatchObject({ signedIn: true, user: "Robin", code: null, busy: false, problem: null });

        await model.playVod(movie);
        model.playback("playing");
        seek(500);
        model.pauseChanged(true);
        model.playback("playing"); // the picture coming back after a pause isn't a second start
        seek(1700);
        await model.stopPlaying();
        await until(() => sent.filter((s) => s.path.startsWith("/scrobble")).length === 3);
        expect(sent.filter((s) => s.path.startsWith("/scrobble"))).toEqual([
            { path: "/scrobble/start", body: { movie: { title: "Paper Boats", year: 2025 }, progress: 0 } },
            { path: "/scrobble/pause", body: { movie: { title: "Paper Boats", year: 2025 }, progress: 25 } },
            { path: "/scrobble/stop", body: { movie: { title: "Paper Boats", year: 2025 }, progress: 85 } },
        ]);

        // Scrobble off sends nothing; live TV and catch-up never do.
        await model.setTrackerScrobble("simkl", false);
        await model.playVod(movie);
        model.playback("playing");
        await model.stopPlaying();
        await model.setTrackerScrobble("simkl", true);
        await model.playVod({ ...movie, replay: true });
        model.playback("playing");
        await model.stopPlaying();
        await new Promise((r) => setTimeout(r, 20));
        expect(sent.filter((s) => s.path.startsWith("/scrobble")).length).toBe(3);
    });

    it("Back stops waiting for the code", async () => {
        const { model } = make(noProfiles);
        await model.useLogin(login);
        await model.accountLinked("link");
        jest.useFakeTimers();
        void model.connectTracker("simkl");
        await jest.advanceTimersByTimeAsync(0);
        model.cancelTracker("simkl");
        await jest.advanceTimersByTimeAsync(10_000);
        expect(model.state.trackers.simkl).toMatchObject({ signedIn: false, busy: false, code: null });
    });

    it("connects Trakt beside Simkl, and both are told what plays", async () => {
        const { model, sent, seek } = make(noProfiles);
        await model.useLogin(login);
        await model.accountLinked("link");
        jest.useFakeTimers();
        const connecting = model.connectTracker("trakt");
        await jest.advanceTimersByTimeAsync(0);
        expect(model.state.trackers.trakt.code?.userCode).toBe("TR4K");
        await jest.advanceTimersByTimeAsync(1000); // 400: waiting
        await jest.advanceTimersByTimeAsync(1000); // 429: the next ask waits a second longer
        await jest.advanceTimersByTimeAsync(2000);
        await connecting;
        jest.useRealTimers();
        expect(model.state.trackers.trakt).toMatchObject({ signedIn: true, user: "robin", code: null });
        expect(model.state.trackers.simkl.signedIn).toBe(false);
        await model.playVod(movie);
        model.playback("playing");
        seek(1800);
        await model.stopPlaying();
        await until(() => sent.filter((x) => x.path.startsWith("trakt/scrobble")).length === 2);
        expect(sent.filter((x) => x.path.startsWith("/scrobble"))).toEqual([]);
        expect(sent.find((x) => x.path === "trakt/scrobble/start")?.body).toMatchObject({ movie: { title: "Paper Boats", year: 2025 } });
    });

    it("takes the phone's Trakt and Simkl sign-ins and switches from the account's backup", async () => {
        const backup = `{"fingerprint":"f","changedAt":1,"copy":{"version":3,"playlists":[],"profiles":[],"settings":{},
            "simkl":{"access":"a","refresh":"r","expiresAt":${Date.now() + 30 * 86400_000},"username":"Robin"},"simklScrobble":false,
            "trakt":{"access":"a","refresh":"r","expiresAt":${Date.now() + 30 * 86400_000},"username":"robin"}}}`;
        const { model } = make(backup);
        await model.useLogin(login);
        await model.accountLinked("link");
        await until(() => model.state.trackers.simkl.signedIn && model.state.trackers.trakt.signedIn);
        expect(model.state.trackers.simkl).toMatchObject({ user: "Robin", scrobble: false });
        expect(model.state.trackers.trakt).toMatchObject({ user: "robin", scrobble: true });
    });
});

describe("Continue Watching and resume sync on Vega", () => {
    it("syncs Continue Watching and resume times from and to the account backup", async () => {
        const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
        const answers: Record<string, unknown> = {
            account: { user_info: { auth: 1, status: "Active" } },
            get_live_categories: [{ category_id: "1", category_name: "News" }],
            get_live_streams: [{ stream_id: 5, name: "Harbour News", category_id: "1" }],
            get_vod_categories: [{ category_id: "3", category_name: "Drama" }],
            get_vod_streams: [{ stream_id: 7, name: "Paper Boats", category_id: "3" }],
            get_series_categories: [],
            get_series: [],
        };
        const xtream: Http = {
            async getJson(url) {
                return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
            },
            async postJson() {
                return { status: 500, body: null };
            },
            async text(url) {
                return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
            },
        };
        const boatsId = fnv64("1|7|Paper Boats");
        let savedBackup = `{"fingerprint":"f","changedAt":1,"copy":{"version":3,"playlists":[],
            "profiles":[{"id":7340000000000000001,"name":"Mel","colour":1,"kids":false,"favourites":[],
                "history":[{"itemId":${boatsId},"positionMs":600000,"durationMs":3600000,"watchedAt":5000}]}],
            "settings":{}}}`;
        let version = 1;
        let at = 0;
        const accountFetch: Fetch = async (url, init) => {
            const path = new URL(url).pathname;
            if (path === "/api/backup" && init?.method === "PUT") {
                savedBackup = String(init.body ?? "");
                version++;
                return { ok: true, status: 200, headers: { get: () => String(version) }, text: async () => "{}", json: async () => ({}) };
            }
            const body =
                path === "/api/backup"
                    ? savedBackup
                    : path === "/api/auth/token"
                      ? '{"status":"ok","token":"tok","email":""}'
                      : '{"seat":"active"}';
            return {
                ok: true,
                status: 200,
                headers: { get: (k) => (k.toLowerCase() === "x-backup-version" ? String(version) : null) },
                text: async () => body,
                json: async () => JSON.parse(body),
            };
        };
        const base = services(xtream, memoryStore());
        const model = new AppModel({
            ...base,
            player: { ...base.player, position: () => ({ at, length: 3600 }) },
            fetch: accountFetch,
        });
        await model.useLogin(login);
        await model.refreshLibrary();
        await model.accountLinked("link");
        // Pulled from the backup: Paper Boats at 600s (10 min) is in Continue Watching.
        expect(model.state.positions["m7"]).toBe(600);
        expect(model.state.watching.map((w) => w.id)).toContain("m7");

        // Watching further and stopping pushes the new resume position back to the backup.
        await model.playVod({ id: "m7", title: "Paper Boats", titleId: "m7", url: "http://tv.example/movie/u/p/7.mp4" }, 600);
        at = 1234;
        await model.stopPlaying();
        await until(() => version === 2);
        expect(savedBackup).toContain(`"itemId":${boatsId}`);
        expect(savedBackup).toContain(`"positionMs":1234000`);
    });
});

describe("Continue watching › Edit and Clear all on Vega", () => {
    it("removes a title here and from the account, drops one removed on the phone, and clears the tab", async () => {
        const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
        const answers: Record<string, unknown> = {
            account: { user_info: { auth: 1, status: "Active" } },
            get_live_categories: [],
            get_live_streams: [],
            get_vod_categories: [{ category_id: "3", category_name: "Drama" }],
            get_vod_streams: [
                { stream_id: 7, name: "Paper Boats", category_id: "3" },
                { stream_id: 8, name: "Long Field", category_id: "3" },
                { stream_id: 9, name: "Harbour Town", category_id: "3" },
            ],
            get_series_categories: [],
            get_series: [],
        };
        const xtream: Http = {
            async getJson(url) {
                return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
            },
            async postJson() {
                return { status: 500, body: null };
            },
            async text(url) {
                return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
            },
        };
        const id = (n: number, name: string) => fnv64(`1|${n}|${name}`);
        const row = (n: number, name: string, at: number) =>
            `{"itemId":${id(n, name)},"positionMs":600000,"durationMs":3600000,"watchedAt":${at}}`;
        const backupWith = (rows: string[]) => `{"fingerprint":"f","changedAt":1,"copy":{"version":3,"playlists":[],
            "profiles":[{"id":7340000000000000001,"name":"Mel","colour":1,"kids":false,"favourites":[],
                "history":[${rows.join(",")}]}],"settings":{}}}`;
        let savedBackup = backupWith([row(7, "Paper Boats", 5000), row(8, "Long Field", 4000), row(9, "Harbour Town", 3000)]);
        let version = 1;
        const accountFetch: Fetch = async (url, init) => {
            const path = new URL(url).pathname;
            if (path === "/api/backup" && init?.method === "PUT") {
                savedBackup = String(init.body ?? "");
                version++;
                return { ok: true, status: 200, headers: { get: () => String(version) }, text: async () => "{}", json: async () => ({}) };
            }
            const body =
                path === "/api/backup"
                    ? savedBackup
                    : path === "/api/auth/token"
                      ? '{"status":"ok","token":"tok","email":""}'
                      : '{"seat":"active"}';
            return {
                ok: true,
                status: 200,
                headers: { get: (k) => (k.toLowerCase() === "x-backup-version" ? String(version) : null) },
                text: async () => body,
                json: async () => JSON.parse(body),
            };
        };
        const model = new AppModel({ ...services(xtream, memoryStore()), fetch: accountFetch });
        await model.useLogin(login);
        await model.refreshLibrary();
        await model.accountLinked("link");
        expect(model.continueTitles("movies").map((x) => x.id)).toEqual(["m7", "m8", "m9"]);

        // Edit › Paper Boats: gone here and from the account's history.
        await model.removeFromContinue("m7");
        expect(model.continueTitles("movies").map((x) => x.id)).toEqual(["m8", "m9"]);
        expect(model.state.continueSave).toEqual({ busy: false, problem: null });
        expect(savedBackup).not.toContain(`"itemId":${id(7, "Paper Boats")}`);
        expect(savedBackup).toContain(`"itemId":${id(8, "Long Field")}`);

        // The phone takes Long Field out (Android deletes its row): the stick drops it on its next read.
        savedBackup = backupWith([row(9, "Harbour Town", 3000)]);
        version++;
        await model.refreshProfiles();
        expect(model.continueTitles("movies").map((x) => x.id)).toEqual(["m9"]);

        // Clear all on Movies empties the row and the account's unfinished films.
        await model.clearContinue("movies");
        expect(model.continueTitles("movies")).toEqual([]);
        expect(savedBackup).not.toContain(`"itemId":${id(9, "Harbour Town")}`);
    });
});

describe("lazy M3U episodes on Vega", () => {
    const m3u = [
        "#EXTM3U",
        '#EXTINF:-1 group-title="News",Harbour News',
        "http://tv.example/live/1.ts",
        '#EXTINF:-1 group-title="XXX | Adults",Late',
        "http://tv.example/live/2.ts",
        '#EXTINF:-1 group-title="Comedy",24/7 Friends',
        "http://tv.example/live/3.ts",
        '#EXTINF:-1 group-title="Drama",Harbour Street S01E02 The Night Shift',
        "http://tv.example/series/12.mp4",
        '#EXTINF:-1 group-title="Drama",Harbour Street S01E01',
        "http://tv.example/series/11.mp4",
        "",
    ].join("\n");

    it("skips hidden categories at import and loads a show's episodes from the stick, not the network", async () => {
        let texts = 0;
        const h: Http = {
            async getJson() {
                throw new Error("episodes must not be fetched");
            },
            async postJson() {
                return { status: 500, body: null };
            },
            async text() {
                texts += 1;
                return m3u;
            },
        };
        const model = new AppModel(services(h, memoryStore()));
        await model.useLogin({ kind: "link", playlistUrl: "http://tv.example/list.m3u", name: "Home" });
        expect(model.state.lineup?.channels.map((c) => c.name)).toEqual(["Harbour News", "24/7 Friends"]);
        await model.openBrowse("shows");
        const show = model.visibleTitles("shows")[0];
        expect(show.name).toBe("Harbour Street");
        expect(show.episodes).toBeUndefined();
        expect(model.state.library?.shows.every((s) => !s.episodes?.length)).toBe(true);
        const fetched = texts;
        await model.openTitle(show);
        expect(texts).toBe(fetched);
        expect(model.episodesOf(show)?.map((e) => [e.season, e.episode, e.name])).toEqual([
            [1, 1, null],
            [1, 2, "The Night Shift"],
        ]);
    });
});

describe("last channel and mini-guide tune on Vega", () => {
    const login = { kind: "xtream" as const, server: "http://tv.example", username: "u", password: "p" };
    const answers: Record<string, unknown> = {
        account: { user_info: { auth: 1, status: "Active" } },
        get_live_categories: [{ category_id: "1", category_name: "News" }],
        get_live_streams: [
            { stream_id: 5, name: "Harbour News", category_id: "1" },
            { stream_id: 6, name: "City Night", category_id: "1" },
        ],
        get_vod_categories: [],
        get_vod_streams: [],
        get_series_categories: [],
        get_series: [],
    };
    const xtream: Http = {
        async getJson(url) {
            return { status: 200, body: answers[new URL(url).searchParams.get("action") ?? "account"] };
        },
        async postJson() {
            return { status: 500, body: null };
        },
        async text(url) {
            return JSON.stringify(answers[new URL(url).searchParams.get("action") ?? ""]);
        },
    };

    it("remembers the last channel per playlist, starts on it when the setting is on, and flips back without a second stream", async () => {
        let open = 0;
        let highest = 0;
        const player = {
            open: async () => {
                open += 1;
                highest = Math.max(highest, open);
            },
            close: async () => {
                open = Math.max(0, open - 1);
            },
        };
        const store = memoryStore();
        const model = new AppModel({ ...services(xtream, store), player });
        await model.useLogin(login);
        await until(() => (model.state.lineup?.channels.length ?? 0) >= 2);
        const [first, second] = model.visibleChannels();
        expect(first && second).toBeTruthy();
        await model.play(first);
        await model.play(second);
        expect(model.trail.previousId).toBe(first.id);
        expect(highest).toBe(1);

        await model.flipBack();
        expect(model.state.channelId).toBe(first.id);
        expect(highest).toBe(1);

        await model.setPrefs({ startOnLastChannel: true });
        await model.stopPlaying();

        const again = new AppModel({ ...services(xtream, store), player });
        await again.boot();
        // Setting on and no Who's watching: boot auto-starts the last watched channel.
        await until(() => again.state.route === "player");
        expect(again.state.channelId).toBe(first.id);
        expect(highest).toBe(1);
    });

    it("waits for Who's watching before starting on the last channel", async () => {
        const store = memoryStore();
        const model = new AppModel(services(xtream, store));
        await model.useLogin(login);
        await until(() => (model.state.lineup?.channels.length ?? 0) >= 1);
        const [first] = model.visibleChannels();
        await model.play(first);
        await model.stopPlaying();
        await model.setPrefs({ startOnLastChannel: true });
        // Two profiles and none picked yet: start-on-last must wait (StartUp.startsOnLastChannel on Android).
        (model as unknown as { set: (p: object) => void; picked: boolean }).set({
            profiles: {
                profiles: [
                    { id: "a", name: "Ada", kids: false, pinHash: null, avatar: null },
                    { id: "b", name: "Bea", kids: false, pinHash: null, avatar: null },
                ],
                parentalPin: null,
            },
        });
        (model as unknown as { picked: boolean }).picked = false;
        expect(await model.maybeStartLastChannel()).toBe(false);
        expect(model.state.route).not.toBe("player");
    });
});
