// Every place the simulator can jump to (docs/decisions/website.md#the-simulator-2026-12-14). The feature list under the
// simulator gives each feature one of these ids (devices/site/simulator.mjs); a test checks every feature has one and
// every id is here. Each takes the state and sets it up for that screen. No DOM here.

const signedIn = (s) => {
    if (!s.profile) s.profile = "sam";
    s.sheet = null;
    s.player = null;
    s.loading = null;
    s.stack = [];
    s.params = {};
};
const home = (s, tab) => {
    signedIn(s);
    s.screen = "home";
    s.tab = tab;
};
const open = (s, screen, params = {}, back = ["home"]) => {
    signedIn(s);
    s.stack = back.map((b) => (typeof b === "string" ? { screen: b, params: {} } : b));
    s.screen = screen;
    s.params = params;
};
const settingsPage = (s, page) => open(s, "settingsPage", { page }, ["home", "settings"]);
const play = (s, player) => {
    signedIn(s);
    s.screen = "home";
    s.tab = player.kind === "live" || player.kind === "radio" ? "live" : s.tab;
    s.player = {
        controls: true,
        panel: null,
        paused: false,
        pos: 0,
        dur: 0,
        behind: 0,
        quality: "FHD",
        fit: "Fit",
        locked: false,
        sleep: null,
        speed: 1,
        recording: false,
        reconnect: null,
        error: null,
        card: false,
        skip: null,
        seekPreview: false,
        ...player,
    };
};
const live = (s, id = 4, extra = {}) => play(s, { kind: "live", id, ...extra });
const episode = (s, extra = {}) => play(s, { kind: "episode", id: "s1", season: 0, ep: 1, pos: 95, dur: 2490, ...extra });

export const GO = {
    welcome: (s) => {
        signedIn(s);
        s.profile = null;
        s.screen = "welcome";
    },
    "add-xtream": (s) => open(s, "add", { kind: "xtream" }, ["welcome"]),
    "add-m3u": (s) => open(s, "add", { kind: "m3u" }, ["welcome"]),
    "add-mac": (s) => open(s, "add", { kind: "mac" }, ["welcome"]),
    "add-server": (s) => open(s, "add", { kind: "server" }, ["welcome"]),
    loading: (s) => {
        open(s, "loading", {}, []);
        s.loading = { t: 0 };
    },
    profiles: (s) => {
        signedIn(s);
        s.screen = "profiles";
    },
    pin: (s) => {
        signedIn(s);
        s.screen = "profiles";
        s.pinFor = "riley";
        s.pin = "";
        s.sheet = { kind: "pin" };
    },
    "profile-menu": (s) => {
        home(s, "foryou");
        s.sheet = { kind: "profileMenu" };
    },
    foryou: (s) => home(s, "foryou"),
    "foryou-because": (s) => {
        home(s, "foryou");
        s.params = { scrollTo: "because" };
    },
    "foryou-new": (s) => {
        home(s, "foryou");
        s.params = { scrollTo: "new" };
    },
    "foryou-timeofday": (s) => {
        home(s, "foryou");
        s.params = { scrollTo: "timeofday" };
    },
    continue: (s) => home(s, "shows"),
    live: (s) => home(s, "live"),
    "live-filters": (s) => {
        home(s, "live");
        s.sheet = { kind: "filters" };
    },
    "channel-menu": (s) => {
        home(s, "live");
        s.sheet = { kind: "channelMenu", id: 3 };
    },
    "multi-select": (s) => {
        home(s, "live");
        s.params = { select: [2, 7] };
    },
    "list-picker": (s) => {
        home(s, "live");
        s.sheet = { kind: "listPicker", item: "c7" };
    },
    rename: (s) => {
        home(s, "live");
        s.sheet = { kind: "rename", id: 9 };
    },
    timeline: (s) => open(s, "timeline"),
    guide: (s) => open(s, "guide"),
    "guide-programme": (s) => {
        open(s, "guide");
        s.sheet = { kind: "programme", ch: 2, i: 1 };
    },
    "guide-empty": (s) => open(s, "guide", { day: 9 }),
    catchup: (s) => open(s, "catchup", { ch: 1 }),
    "search-guide": (s) => open(s, "search", { q: "hockey" }),
    "search-all": (s) => {
        open(s, "search", { q: "harbour" });
        s.searchAll = true;
    },
    events: (s) => open(s, "events"),
    "events-follow": (s) => open(s, "events", { follow: true }),
    "match-sheet": (s) => {
        open(s, "events");
        s.sheet = { kind: "match", id: "e1" };
    },
    "tune-done": (s) => {
        live(s, 4);
        s.player.controls = false;
        s.sheet = { kind: "tuneSaved", id: 4 };
    },
    movies: (s) => home(s, "movies"),
    "movies-sort": (s) => {
        home(s, "movies");
        s.sheet = { kind: "sort" };
    },
    "movies-genres": (s) => {
        home(s, "movies");
        s.sheet = { kind: "genres" };
    },
    "movies-layout": (s) => {
        home(s, "movies");
        s.sheet = { kind: "layout" };
    },
    shows: (s) => home(s, "shows"),
    title: (s) => open(s, "title", { id: "f3" }, ["home"]),
    "title-similar": (s) => open(s, "title", { id: "f1", scrollTo: "similar" }),
    "source-picker": (s) => {
        open(s, "title", { id: "f3" });
        s.sheet = { kind: "sources", id: "f3" };
    },
    show: (s) => open(s, "show", { id: "s1" }),
    person: (s) => open(s, "person", { id: "p1" }, ["home", "title"]),
    downloads: (s) => open(s, "downloads"),
    "downloads-wait": (s) => {
        open(s, "downloads");
        s.mini = { kind: "live", id: 1 };
    },
    player: (s) => live(s, 1, { controls: false }),
    "player-live-rewind": (s) => live(s, 4, { behind: 240 }),
    "player-record": (s) => live(s, 4, { recording: true }),
    "player-reconnect": (s) => live(s, 7, { reconnect: { copy: 2, of: 3 } }),
    "player-captions": (s) => episode(s, { panel: "captions" }),
    "player-subsearch": (s) => episode(s, { panel: "subsearch" }),
    "player-audio": (s) => episode(s, { panel: "audio" }),
    "player-quality": (s) => live(s, 5, { panel: "quality", quality: "4K" }),
    "player-sleep": (s) => live(s, 2, { panel: "sleep" }),
    "player-speed": (s) => episode(s, { panel: "speed" }),
    "player-fit": (s) => live(s, 11, { panel: "fit" }),
    "player-gestures": (s) => live(s, 7, { controls: false, gestures: true }),
    "player-intro": (s) => episode(s, { pos: 62, controls: false, skip: "intro" }),
    "player-recap": (s) => episode(s, { pos: 8, controls: false, skip: "recap" }),
    "player-seek": (s) => episode(s, { seekPreview: true, pos: 1240 }),
    "player-error": (s) =>
        live(s, 9, {
            error: "This channel isn't playing right now. The provider sent back an error (403). Try again later or pick another copy.",
        }),
    "player-channel-card": (s) => live(s, 6, { controls: false, card: true }),
    "player-radio": (s) => play(s, { kind: "radio", id: 13 }),
    cast: (s) => {
        live(s, 4);
        s.player.panel = "cast";
    },
    "cast-remote": (s) => {
        open(s, "castRemote");
        s.cast = { device: "c1", kind: "live", id: 4, paused: false, volume: 60 };
    },
    mini: (s) => {
        home(s, "foryou");
        s.mini = { kind: "live", id: 4 };
    },
    "one-stream": (s) => {
        live(s, 1);
        s.player.controls = false;
        s.sheet = { kind: "oneStream" };
    },
    settings: (s) => open(s, "settings"),
    playlists: (s) => settingsPage(s, "playlists"),
    "playlist-switcher": (s) => {
        home(s, "foryou");
        s.sheet = { kind: "switcher" };
    },
    refresh: (s) => {
        settingsPage(s, "playlists");
        s.refresh = { t: 3 };
    },
    account: (s) => open(s, "account", {}, ["home", "settings", { screen: "settingsPage", params: { page: "playlists" } }]),
    export: (s) => open(s, "export", {}, ["home", "settings"]),
    regions: (s) => open(s, "regions", {}, ["home", "settings"]),
    "order-groups": (s) => open(s, "orderGroups", {}, ["home", "settings"]),
    "merge-groups": (s) => open(s, "mergeGroups", {}, ["home", "settings"]),
    "guide-fixes": (s) => open(s, "guideFixes", {}, ["home", "settings"]),
    "home-rows": (s) => open(s, "homeRows", {}, ["home", "settings"]),
    "home-carousels": (s) => open(s, "carousels", {}, ["home", "settings"]),
    "fav-genres": (s) => open(s, "favGenres", {}, ["home", "settings"]),
    lists: (s) => open(s, "lists", {}, ["home", "settings"]),
    tidy: (s) => open(s, "tidy", {}, ["home", "settings"]),
    "channel-health": (s) => {
        open(s, "health", {}, ["home", "settings"]);
        s.scan = { t: 0 };
    },
    "caption-settings": (s) => open(s, "captionSettings", {}, ["home", "settings"]),
    trakt: (s) => open(s, "trakt", {}, ["home", "settings"]),
    "settings-guide": (s) => settingsPage(s, "guide"),
    "settings-channels": (s) => settingsPage(s, "channels"),
    "settings-playback": (s) => settingsPage(s, "playback"),
    "settings-remote": (s) => settingsPage(s, "remote"),
    "settings-appearance": (s) => settingsPage(s, "appearance"),
    vpn: (s) => settingsPage(s, "guide"),
    updates: (s) => {
        settingsPage(s, "about");
        s.update = { t: 0 };
    },
    help: (s) => open(s, "help", {}, ["home", "settings"]),
    languages: (s) => open(s, "languages", {}, ["home", "settings"]),
    a11y: (s) => {
        home(s, "live");
        s.bigText = true;
    },
    widgets: (s) => {
        signedIn(s);
        s.device = "phone";
        s.screen = "launcher";
    },
    tablet: (s) => {
        s.device = "tablet";
        home(s, "live");
    },
    tv: (s) => {
        s.device = "tv";
        home(s, "live");
    },
    "tv-signin": (s) => {
        s.device = "tv";
        open(s, "tvSignin", {}, ["welcome"]);
        s.profile = null;
    },
    "tv-search": (s) => {
        s.device = "tv";
        open(s, "search", { q: "" });
    },
    "tv-show": (s) => {
        s.device = "tv";
        open(s, "show", { id: "s1" });
    },
    "tv-numbers": (s) => {
        s.device = "tv";
        live(s, 4, { controls: false, dial: "7" });
    },
    calibrate: (s) => {
        s.device = "tv";
        open(s, "calibrate", {}, ["home", "settings", { screen: "settingsPage", params: { page: "appearance" } }]);
    },
};
