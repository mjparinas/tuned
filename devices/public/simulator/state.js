// The simulator's state (docs/decisions/website.md#the-simulator-2026-12-14): one plain object the screens are drawn
// from. No DOM here, so the website's tests can load it and go.js.

/** A practice device that has just been installed: the welcome screen, Premium on, dark theme. */
export function freshState(device = "phone") {
    return {
        device,
        screen: "welcome",
        params: {},
        stack: [],
        tab: "foryou",
        profile: null,
        incognito: false,
        premium: true,
        theme: "dark",
        accent: 0,
        pureBlack: false,
        lighter: false,
        playlist: "pl1",
        favs: new Set(["c1", "c4", "s1", "f3"]),
        watched: new Set(["s1:0:0"]),
        reminders: new Set(),
        follows: new Set(["Riverton Otters"]),
        hidden: new Set(),
        locked: new Set(["c12"]),
        lists: { "Game night": ["c4", "c14", "c5"], "Weekend films": ["f1", "f5"] },
        renamed: {},
        progress: { f1: 0.42, "s1:0:1": 0.65 },
        liveChip: "all",
        quick: new Set(),
        sort: "Newest",
        genres: new Set(),
        lang: "All languages",
        layout: "Comfortable",
        query: "",
        searchAll: false,
        voice: false,
        season: 0,
        selected: 1,
        sheet: null,
        toast: null,
        player: null,
        mini: null,
        cast: null,
        downloads: [
            { id: "s1:1:0", title: "Harbour Town · Breakwater", pct: 100, speed: 0, state: "saved", size: 812 },
            { id: "f2", title: "North of Nowhere", pct: 38, speed: 6.4, state: "downloading", size: 1460 },
        ],
        recordings: [{ title: "Riverton Hockey Hour", channel: 3, state: "Saved · 1 h 30 min" }],
        rules: [],
        loading: null,
        tune: null,
        refresh: null,
        scan: null,
        update: null,
        openOn: "For you",
        homeRows: {
            "Continue watching": true,
            "Live events": true,
            Favourites: true,
            "New for you": true,
            "Recently added": true,
            "Because you watched": true,
        },
        captions: { size: "Medium", colour: "White", edge: "Drop shadow", offset: 0, on: false },
        audio: { lang: "English", delay: 0 },
        settings: {
            wifiOnly: true,
            refreshHours: 12,
            guideDays: 3,
            reminderLead: 5,
            numbers: true,
            requireVpn: false,
            skipIntro: true,
            skipRecap: true,
            skipCredits: true,
            resumePrompt: true,
            seekStep: 10,
            liveStart: "Start sooner",
            changePause: false,
            vibrate: true,
            reconnect: true,
            backups: true,
            autoTune: true,
            matchFrameRate: true,
            surround: true,
            adult: false,
            warm: true,
            featured: true,
            autoSlide: true,
            notices: true,
        },
        calibrate: { x: 0, y: 0, scale: 100 },
        tvFocus: null,
        pin: "",
        pinFor: null,
    };
}

/** A copy for "Show me" to go back to, Sets and nested objects included. */
export function cloneState(s) {
    const out = {};
    for (const [k, v] of Object.entries(s)) {
        if (v instanceof Set) out[k] = new Set(v);
        else if (Array.isArray(v)) out[k] = v.map((x) => (x && typeof x === "object" ? { ...x } : x));
        else if (v && typeof v === "object") out[k] = structuredClone(v);
        else out[k] = v;
    }
    return out;
}
