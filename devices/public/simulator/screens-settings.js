// The simulator's Settings (docs/decisions/website.md#the-simulator-2026-12-14): the pages of the app's Settings
// (ui/settings/SettingsScreen.kt) with their rows, Settings search, and the screens a row opens.
import { ACCENTS, CHANNEL, CHANNELS, PLAYLISTS, PROFILES } from "./data.js";
import { GROUPS } from "./model.js";
import { avatar, btn, esc, ic, logo, premiumPill, switchMark } from "./ui.js";
import { topBar } from "./screens-browse.js";

const tv = (s) => s.device === "tv";

/** Settings' pages, as SettingsPage lists them: title, summary, icon, badge colour and section. */
export const PAGES = [
    ["playlists", "Playlists and account", "Your playlists, backup and sign out", "playlist", 210, "Account"],
    ["profiles", "Profiles and parental controls", "Who's watching, adult categories and the PIN", "people", 210, "Account"],
    ["channels", "Channels and lists", "Start screen, guide view, numbers, and hidden countries and groups", "tv", 265, "Watching"],
    ["guide", "Guide and refresh", "When the playlist and guide download, VPN, guide days and reminders", "calendar", 265, "Watching"],
    ["playback", "Playback", "Audio, resume, skip intro, rewind and the player controls", "play", 265, "Watching"],
    ["remote", "Remote", "Double-press Play/Pause and live D-pad shortcuts", "remote", 265, "Watching"],
    ["reliability", "When a channel fails", "Reconnecting, backup copies, auto-tune and channel health", "shield", 150, "Reliability"],
    ["appearance", "Appearance", "Theme, colours, pure black, warm next screens and TV screen calibration", "palette", 330, "Look"],
    ["about", "Updates and advanced", "Updates, user agent, Help and logs", "info", 30, "About"],
];

const T = (key, title, sub, o = {}) => ({ type: "toggle", key, title, sub, ...o });
const C = (key, title, options, o = {}) => ({ type: "choice", key, title, options, ...o });
const N = (key, title, unit, step, min, max, o = {}) => ({ type: "step", key, title, unit, step, min, max, ...o });
const L = (go, title, sub, o = {}) => ({ type: "link", go, title, sub, ...o });
const A = (act, title, sub, o = {}) => ({ type: "action", act, title, sub, ...o });

/** Each page's rows. A key with a dot is a nested field (captions.size); the rest are in state.settings. */
export const ROWS = {
    playlists: [
        { type: "playlists" },
        A("sheet:switcher", "Switch playlist", "Jump back to a recent one without downloading it again"),
        A("refreshNow", "Refresh now", "Last refreshed 2 h ago", { t: "row-refresh" }),
        L("account", "Tuned account", "Signed in as Sam · backup saved 2 h ago", { t: "row-account", premium: true }),
        L("export", "Export as M3U", "With your channel edits and guide fixes"),
        A("sheet:addPlaylist", "Add a playlist", "Xtream, M3U, MAC portal, Plex, Jellyfin or Emby", { premium: true }),
        A("sheet:signOut", "Sign out", "Resets the app to how it was installed", { t: "row-signout" }),
    ],
    profiles: [
        L("profiles", "Who's watching", "Sam, Riley and Kids", { premium: true }),
        A(
            "toast:The parental PIN is set. It guards adult categories, locked channels and Settings on a kids profile.",
            "Parental PIN",
            "Set",
        ),
        T("adult", "Show adult categories", "Needs the parental PIN"),
        A(
            "toast:Locked channels: Fight Night PPV 1. Lock more from a channel's menu.",
            "Locked channels and groups",
            "1 locked · synced with your Tuned account",
        ),
        A("toast:Kids profiles see kids' channels and family films and shows only, and can't open Settings.", "Kids profiles", "Kids"),
    ],
    channels: [
        C("openOn", "Open on", ["For you", "Live TV", "Favourites", "Movies", "Shows", "Where you left off"], {
            top: true,
            t: "row-openon",
        }),
        T("deviceStart", "Only on this device", "Your phone and TV can each open on their own screen"),
        C("guideView", "Live TV guide view", ["List", "Now and next", "Grid"], { def: "List" }),
        T("numbers", "Channel numbers", "Show numbers and type one on the remote"),
        L("regions", "Countries and languages", "Hide what you never watch"),
        L("orderGroups", "Order groups", "Pinned groups first, then your order"),
        L("mergeGroups", "Merge duplicate groups", "One name for duplicate Live TV groups", { premium: true }),
        A("toast:Hidden channels: none. Hide one from its menu; Undo brings it back.", "Hidden channels", "None"),
        L("tidy", "Tidy channel names", "Rules only, no AI. You approve each rename.", { premium: true }),
        L("lists", "Your lists", "Game night, Weekend films", { premium: true }),
        L("homeRows", "Home rows", "Show, hide and reorder For you's rows", { t: "row-homerows" }),
        L("carousels", "Home carousels", "TMDB Discover, Trakt lists and collections"),
        L("favGenres", "Favourite genres", "For Because you like shelves"),
        C("layoutPref", "Poster layout", ["Compact", "Comfortable", "Spacious"], { def: "Comfortable" }),
    ],
    guide: [
        N("refreshHours", "Refresh the playlist every", "h", 6, 6, 48),
        T("wifiOnly", "Only on Wi-Fi", "Background refreshes wait for Wi-Fi"),
        N("guideDays", "Guide days to keep", "days", 1, 1, 14),
        N("reminderLead", "Remind me before a programme", "min", 5, 0, 30),
        L("guideFixes", "Guide fixes", "Move a channel's times, extra guide links, pick an entry"),
        { type: "vpn" },
        T("requireVpn", "Play only with a VPN", "Tuned never embeds a VPN client; it checks yours is up", { t: "row-vpn" }),
        T("notices", "New episode notices", "A quiet notice after a refresh, while the app is closed"),
    ],
    playback: [
        { type: "langs" },
        L("captionSettings", "Captions", "Size, font, colours, edges and presets", { t: "row-captions" }),
        T("resumePrompt", "Ask before resuming", "Or always pick up where you left off"),
        T("skipIntro", "Skip intro button", "Learns each show's intro"),
        T("skipRecap", "Skip recap button", "Learns from your manual skips"),
        T("skipCredits", "Skip credits", "Next episode when the credits start"),
        N("seekStep", "Seek step", "s", 5, 5, 30),
        C("liveStart", "How live TV starts", ["Wait for the buffer", "Start sooner"]),
        T("changePause", "Pause between live channels", "A short pause before the next channel opens"),
        T("vibrate", "Vibrate on channel change", "A subtle tick on a phone"),
        T("surround", "Dolby and DTS through Tuned", "Surround sound on devices that lack the decoders"),
        T("matchFrameRate", "Match frame rate", "The TV switches to the video's frame rate"),
    ],
    remote: [
        C("doublePlay", "Double-press Play/Pause", ["Nothing", "Last channel", "Guide", "Captions"], { def: "Last channel" }),
        C("dpadLR", "Left and right on live TV", ["Change channel", "Rewind and forward"], { def: "Change channel" }),
        C("dpadUD", "Up and down on live TV", ["Mini guide", "Change channel"], { def: "Mini guide" }),
        { type: "note", text: "Each device keeps its own map." },
    ],
    reliability: [
        T("reconnect", "Reconnect on its own", "A dropped stream comes back by itself"),
        T("backups", "Use backup copies", "Switch to another copy when a channel dies, one at a time"),
        T("autoTune", "Auto-tune live events", "Tune tries a game's channels until one plays"),
        L("health", "Channel health", "Find channels that never play", { t: "row-health" }),
    ],
    appearance: [
        C("theme", "Theme", ["System", "Light", "Dark"], { t: "row-theme" }),
        { type: "accent" },
        T("pureBlack", "Pure black", "True black in dark mode, for OLED screens", { premium: true, t: "row-pureblack" }),
        T("lighter", "Lighter mode", "A lighter look for slow TV boxes"),
        T("warm", "Warm next screens", "Get the next screen ready before you need it"),
        T("featured", "Show Featured on For you", ""),
        T("autoSlide", "Slide Featured automatically", "Or only when you swipe"),
        L("calibrate", "Calibrate TV screen", "Move and stretch the edges so nothing is cut off", { tvOnly: true, t: "row-calibrate" }),
    ],
    about: [
        A("checkUpdate", "Check for updates", "Version 2.4.0", { t: "row-update" }),
        A("sheet:whatsNew", "What's new", "This version's changes"),
        L("premium", "Tuned Premium", "What Premium unlocks", { t: "row-premium" }),
        L("trakt", "Trakt and Simkl", "Scrobble and import watched history", { premium: true }),
        L("help", "Help", "How-to guides and common snags"),
        L("languages", "Language", "From your device: English"),
        C("userAgent", "User agent", ["Tuned", "VLC", "Custom"], { def: "Tuned" }),
        A("toast:The log is on this device only, with logins scrubbed out.", "Developer log", "Errors and what the app was doing"),
        A("toast:Thanks. Your report and the log (logins scrubbed) were sent.", "Report a problem", "Sends the log, never your login"),
    ],
};

const get = (s, key) =>
    key === "openOn"
        ? s.openOn
        : key === "theme"
          ? { dark: "Dark", light: "Light", system: "System" }[s.theme]
          : key === "layoutPref"
            ? s.layout
            : key === "pureBlack"
              ? s.pureBlack
              : key === "lighter"
                ? s.lighter
                : s.settings[key];

function row(s, r, page, n) {
    const k = r.t ?? `row-${page}-${n}`;
    const prem = r.premium ? premiumPill() : "";
    const sub = (x) => (x ? `<small>${esc(x)}</small>` : "");
    switch (r.type) {
        case "toggle": {
            const on = !!get(s, r.key);
            return btn("toggle", r.key, `<span class="row-text"><b>${esc(r.title)} ${prem}</b>${sub(r.sub)}</span>${switchMark(on)}`, {
                t: k,
                cls: "set-row",
                checked: String(on),
            });
        }
        case "choice": {
            const v = get(s, r.key) ?? r.def ?? r.options[0];
            return `<div class="set-row choice"><span class="row-text"><b>${esc(r.title)}</b></span><span class="seg" role="group" aria-label="${esc(r.title)}">${r.options.map((o) => btn("choose", `${r.key}=${o}`, esc(o), { pressed: String(o === v), k: `${k}-${o}`, t: `${k}-${o.replace(/\W/g, "")}` })).join("")}</span></div>`;
        }
        case "step": {
            const v = s.settings[r.key];
            return `<div class="set-row"><span class="row-text"><b>${esc(r.title)}</b></span><span class="stepper" role="group" aria-label="${esc(r.title)}">${btn("step", `${r.key}:${-r.step}:${r.min}:${r.max}`, ic("minus", 18), { label: `Less: ${r.title}`, cls: "icon-btn", k: `${k}-m` })}<span>${v} ${r.unit}</span>${btn("step", `${r.key}:${r.step}:${r.min}:${r.max}`, ic("plus", 18), { label: `More: ${r.title}`, cls: "icon-btn", k: `${k}-p`, t: `${k}-plus` })}</span></div>`;
        }
        case "link":
            if (r.tvOnly && s.device === "phone") return "";
            return btn("go", r.go, `<span class="row-text"><b>${esc(r.title)} ${prem}</b>${sub(r.sub)}</span>${ic("chevron")}`, {
                t: k,
                cls: "set-row",
            });
        case "action":
            return btn(
                "rowAction",
                r.act,
                `<span class="row-text"><b>${esc(r.title)} ${prem}</b>${r.act === "refreshNow" && s.refresh ? refreshLine(s) : r.act === "checkUpdate" && s.update ? updateLine(s) : sub(r.sub)}</span>${r.act === "refreshNow" && s.refresh ? btn("cancelRefresh", null, "Cancel", { cls: "text-btn small", t: "refresh-cancel" }) : ""}`,
                { t: k, cls: "set-row" },
            );
        case "playlists":
            return `<div class="pl-cards">${PLAYLISTS.map((p) => btn("switchPlaylist", p.id, `<span class="row-icon${p.id === s.playlist ? " accent" : ""}">${ic(p.kind === "Jellyfin" ? "tv" : "playlist")}</span><span class="row-text"><b>${esc(p.name)}${p.id === s.playlist ? ' <span class="s-pill">Watching</span>' : ""}</b><small>${esc(p.kind)} · ${esc(p.detail)} · ${p.channels} channels, ${p.films} films, ${p.shows} shows</small></span>`, { cls: "set-row", k: `pl-${p.id}`, t: `playlist-${p.id}` })).join("")}</div>`;
        case "vpn":
            return `<div class="set-row"><span class="row-icon">${ic("shield")}</span><span class="row-text"><b>VPN</b><small>No VPN connected. Tuned shows a quiet key on Home and the player when one is.</small></span>${btn("toast", "Opened Android's VPN settings.", "Open", { cls: "text-btn small", k: "vpn-open" })}</div>`;
        case "accent":
            return `<div class="set-row choice"><span class="row-text"><b>Accent colour ${premiumPill()}</b></span><span class="swatches" role="group" aria-label="Accent colour">${ACCENTS.map(([name, dark, light], i) => btn("accent", i, s.accent === i ? ic("check", 16) : "", { label: name, pressed: String(s.accent === i), k: `acc-${i}`, t: `accent-${i}`, cls: "swatch", style: `--sw:${s.theme === "light" ? light : dark}` })).join("")}</span></div>`;
        case "langs":
            return `<div class="set-row"><span class="row-text"><b>Audio and caption languages</b><small>In your order; the first one a stream has wins</small><span class="rank">${["English", "Français", "Español"].map((x, i) => `<span class="mini-chip">${i + 1}. ${x}</span>`).join("")}</span></span></div>`;
        case "note":
            return `<p class="muted small pad-x">${esc(r.text)}</p>`;
        default:
            return "";
    }
}

function refreshLine(s) {
    const t = s.refresh.t;
    const steps = ["Live TV channels", "Movies and shows", "TV guide"];
    const i = Math.min(2, Math.floor(t / 34));
    const pct = Math.min(100, Math.round(((t % 34) / 34) * 100));
    return `<small>${i + 1} of 3 · ${steps[i]} · ${pct}% · about ${Math.max(1, Math.round((100 - t) / 8))} s left</small><span class="bar"><span style="width:${t}%"></span></span>`;
}
function updateLine(s) {
    const t = s.update.t;
    if (t >= 100) return `<small>Tuned 2.5.0 is ready. Restarting in a moment…</small>`;
    return `<small>Downloading Tuned 2.5.0 · ${(14.2 * (t / 100)).toFixed(1)} MB of 14.2 MB · about ${Math.max(1, Math.round((100 - t) / 10))} s left</small><span class="bar"><span style="width:${t}%"></span></span>`;
}

export function pageBody(s, id) {
    return `<div class="set-list">${(ROWS[id] ?? []).map((r, n) => row(s, r, id, n)).join("")}</div>`;
}

/** Settings' first screen: its pages by section, and search across every row. */
export function settings(s) {
    const q = (s.params.q ?? "").trim().toLowerCase();
    const pages = PAGES.filter(([id]) => id !== "remote" || tv(s));
    let list;
    if (q) {
        const hits = [];
        for (const [id, title] of pages)
            for (const [n, r] of (ROWS[id] ?? []).entries())
                if (r.title && `${r.title} ${r.sub ?? ""}`.toLowerCase().includes(q))
                    hits.push(
                        btn(
                            "go",
                            `settingsPage:${id}`,
                            `<span class="row-text"><b>${esc(r.title)}</b><small>${esc(title)}</small></span>${ic("chevron")}`,
                            { cls: "set-row", k: `hit-${id}-${n}`, t: `hit-${id}-${n}` },
                        ),
                    );
        list = hits.length ? hits.join("") : `<div class="empty">${ic("search", 32)}<p>No setting matches “${esc(q)}”.</p></div>`;
    } else {
        const sections = [...new Set(pages.map((p) => p[5]))];
        list = sections
            .map(
                (sec) =>
                    `<p class="section-label">${sec}</p><div class="set-list">${pages
                        .filter((p) => p[5] === sec)
                        .map(([id, title, sub, icon, hue]) =>
                            btn(
                                "go",
                                `settingsPage:${id}`,
                                `<span class="set-badge" style="--h:${hue}">${ic(icon, 20)}</span><span class="row-text"><b>${title}</b><small>${sub}</small></span>${ic("chevron")}`,
                                { t: `sp-${id}`, cls: `set-row${s.params.shown === id ? " sel" : ""}` },
                            ),
                        )
                        .join("")}</div>`,
            )
            .join("");
    }
    const search = `<label class="search-input" for="sim-sq"><span class="visually-hidden">Search settings</span>${ic("search")}<input id="sim-sq" type="search" data-t="settings-search" data-k="settings-search" data-a="settingsQuery" placeholder="Search settings" value="${esc(s.params.q ?? "")}" autocomplete="off"></label>`;
    const left = `${topBar(s, "Settings")}<div class="pad-x">${search}</div><div class="scroll pad" data-scroll>${list}<p class="muted small center">Tuned 2.4.0 · ${s.premium ? "Premium" : "Free"}</p></div>`;
    return left;
}

export function settingsPage(s) {
    const id = s.params.page;
    const page = PAGES.find((p) => p[0] === id) ?? PAGES[0];
    return `${topBar(s, page[1])}<div class="scroll pad" data-scroll>${pageBody(s, page[0])}</div>`;
}

// ---------------------------------------------------------------- Screens a row opens

const simple = (s, title, body) => `${topBar(s, title)}<div class="scroll pad" data-scroll>${body}</div>`;
const toggleRow = (a, v, title, sub, on, k) =>
    btn(a, v, `<span class="row-text"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span>${switchMark(on)}`, {
        cls: "set-row",
        checked: String(on),
        k,
        t: k,
    });

export function account(s) {
    return simple(
        s,
        "Tuned account",
        `<div class="account-card">${avatar(PROFILES[0], 56)}<div><b>Sam Example</b><small>Signed in with Google · Premium</small></div></div>
<div class="set-list">
${btn("toast", "Backed up: playlists, profiles, favourites, lists, progress and settings.", `<span class="row-text"><b>Back up now</b><small>Saved 2 h ago from this phone</small></span>${ic("refresh")}`, { cls: "set-row", t: "backup-now" })}
${btn("toast", "Devices: this phone, Living room TV. 2 of 3 seats used.", `<span class="row-text"><b>Devices</b><small>2 of 3 seats</small></span>${ic("chevron")}`, { cls: "set-row", k: "acc-devices" })}
${btn("toast", "At tunedplayer.com/account/playlists you can add and edit playlists and settings. The app joins them with its own.", `<span class="row-text"><b>Playlists and settings on the web</b><small>tunedplayer.com/account</small></span>${ic("globe")}`, { cls: "set-row", k: "acc-web" })}
${btn("toast", "Channels and guide on the web: Live TV, Movies and Shows from this app's copy, with a click that opens VLC.", `<span class="row-text"><b>Channels and guide on the web</b><small>tunedplayer.com/account/channels</small></span>${ic("globe")}`, { cls: "set-row", k: "acc-ch" })}
${btn("toast", "Watch in the browser is limited and not on by default.", `<span class="row-text"><b>Watch in the browser</b><small>Where browser playback is enabled</small></span>${ic("globe")}`, { cls: "set-row", k: "acc-watch" })}
</div>
<p class="muted small">Sign in with Google or Apple and every device keeps the same playlists and settings. If a first download fails, Live TV can fill from the account's copy.</p>`,
    );
}

export function exportScreen(s) {
    return simple(
        s,
        "Export as M3U",
        `<div class="set-list">${toggleRow("toast", "Renamed channels and logos included.", "Renamed channels and logos", "", true, "ex-1")}${toggleRow("toast", "Hidden groups left out.", "Leave out hidden groups", "", true, "ex-2")}${toggleRow("toast", "Guide fixes included.", "Guide fixes", "", true, "ex-3")}</div>
<p class="s-note">${ic("lock", 16)} The file includes your login in each link. Keep it private.</p>
${btn("toast", "Saved Living room.m3u (14 channels) to Downloads.", `${ic("download", 18)} Save M3U`, { cls: "filled wide-btn", t: "export-save" })}`,
    );
}

export function regions(s) {
    const countries = [
        ["Canada", true],
        ["United Kingdom", true],
        ["France", false],
        ["United States", true],
        ["Germany", false],
    ];
    return simple(
        s,
        "Countries and languages",
        `<p class="muted small">Hidden countries and languages leave Live TV, Movies and Shows on this profile.</p><p class="section-label">Countries</p><div class="set-list">${countries.map(([c, on], i) => toggleRow("toast", `${c} ${on ? "hidden" : "shown"}.`, c, on ? "Shown" : "Hidden", on, `rg-${i}`)).join("")}</div><p class="section-label">Languages</p><div class="set-list">${["English", "Français", "Español"].map((l, i) => toggleRow("toast", `${l} toggled.`, l, "", i < 2, `lg-${i}`)).join("")}</div>`,
    );
}

export function orderGroups(s) {
    const order = s.params.order ?? GROUPS;
    return simple(
        s,
        "Order groups",
        `<p class="muted small">Pinned groups come first. Move a group up or down.</p><ol class="order">${order
            .map(
                (g, i) =>
                    `<li><span class="row-text"><b>${esc(g)}</b>${i < 2 ? "<small>Pinned</small>" : ""}</span>${btn("moveGroup", `${i}:-1`, ic("up", 22), { label: `Move ${g} up`, cls: "icon-btn", k: `og-u-${i}`, t: `og-up-${i}`, disabled: i === 0 })}${btn("moveGroup", `${i}:1`, ic("down", 22), { label: `Move ${g} down`, cls: "icon-btn", k: `og-d-${i}`, disabled: i === order.length - 1 })}</li>`,
            )
            .join("")}</ol>`,
    );
}

export function mergeGroups(s) {
    const done = s.params.merged;
    return simple(
        s,
        "Merge duplicate groups",
        `<p class="muted small">Brings duplicate groups under one name. Your provider's playlist doesn't change.</p>
<div class="s-card">${done ? `<p>${ic("check", 18)} <b>UK | News</b> now holds both groups.</p>` : `<p><b>UK | News</b> and <b>UK NEWS</b> look like the same group.</p>${btn("mergeNow", null, "Merge into UK | News", { cls: "filled small", t: "merge-now" })}`}</div>`,
    );
}

export function guideFixes(s) {
    const off = s.params.offset ?? 0;
    return simple(
        s,
        "Guide fixes",
        `<div class="s-card"><div class="pane-head">${logo(CHANNEL[7], 40)}<span class="row-text"><b>Thames One</b><small>Its guide runs an hour early</small></span></div>
<div class="stepper" role="group" aria-label="Move Thames One's times">${btn("guideOffset", -30, ic("minus", 18), { label: "30 minutes earlier", cls: "icon-btn", k: "go-m" })}<span>${off > 0 ? "+" : ""}${off} min</span>${btn("guideOffset", 30, ic("plus", 18), { label: "30 minutes later", cls: "icon-btn", k: "go-p", t: "offset-plus" })}</div>
${btn("toast", "Picked the guide entry “thames.one.uk” for Thames One.", "Pick its guide entry", { cls: "tonal small", k: "go-pick" })}</div>
${btn("toast", "Extra guide link added. It downloads with the next refresh.", `${ic("plus", 18)} Add an extra guide link`, { cls: "text-btn", k: "go-add" })}`,
    );
}

export function homeRows(s) {
    const rows = Object.entries(s.homeRows);
    return simple(
        s,
        "Home rows",
        `<p class="muted small">For this profile. Turn rows off to make room for your favourites.</p><div class="set-list">${rows.map(([name, on], i) => toggleRow("homeRow", name, name, "", on, `hr-${i}`)).join("")}${toggleRow("toggle", "featured", "Featured", "The big picture at the top", s.settings.featured, "hr-featured")}${toggleRow("toggle", "autoSlide", "Slide Featured automatically", "", s.settings.autoSlide, "hr-slide")}</div>`,
    );
}

export function carousels(s) {
    const items = [
        ["TMDB Discover", "Highly rated dramas from the 2020s, in your playlist", false],
        ["Public Trakt list", "Paste a list's link", false],
        ["Collection", "Your own titles with your own cover", false],
        ["Live events shelf", "Only hockey, only teams you follow", false],
        ["Personal Trakt lists", "Your watchlist and lists", true],
    ];
    return simple(
        s,
        "Home carousels",
        `<p class="muted small">Only titles in your playlist appear.</p><div class="set-list">${items.map(([t, sub, prem], i) => btn("toast", `Added a ${t} carousel to For you.`, `<span class="row-icon">${ic("plus")}</span><span class="row-text"><b>${t} ${prem ? premiumPill() : ""}</b><small>${sub}</small></span>`, { cls: "set-row", k: `car-${i}`, t: `car-${i}` })).join("")}</div>`,
    );
}

export function favGenres(s) {
    const g = s.params.g ?? ["Drama", "Mystery"];
    const all = ["Action", "Comedy", "Documentary", "Drama", "Family", "Mystery", "Romance", "Science fiction", "Thriller", "Western"];
    return simple(
        s,
        "Favourite genres",
        `<p class="muted small">For Because you like shelves on this profile.</p><div class="chips s-wrap">${all.map((x) => btn("favGenre", x, x, { cls: `chip${g.includes(x) ? " on" : ""}`, pressed: String(g.includes(x)), k: `fg-${x}` })).join("")}</div>`,
    );
}

export function lists(s) {
    return simple(
        s,
        "Your lists",
        `<div class="set-list">${btn("liveChipGo", "favs", `<span class="row-icon accent">${ic("heart")}</span><span class="row-text"><b>Favourites</b><small>Free · ${[...s.favs].length} items</small></span>`, { cls: "set-row", k: "ls-favs" })}${Object.entries(
            s.lists,
        )
            .map(([n, items]) =>
                btn(
                    "liveChipGo",
                    `list:${n}`,
                    `<span class="row-icon">${ic("list")}</span><span class="row-text"><b>${esc(n)} ${premiumPill()}</b><small>${items.length} items</small></span>`,
                    { cls: "set-row", k: `ls-${n}` },
                ),
            )
            .join(
                "",
            )}${btn("newList", null, `<span class="row-icon">${ic("plus")}</span><span class="row-text"><b>New list</b></span>`, { cls: "set-row", t: "new-list" })}</div><p class="muted small">Also on the website, and on the Samsung and Vega TV apps.</p>`,
    );
}

export function tidy(s) {
    const done = s.params.done ?? [];
    const sug = [
        ["|UK| THAMES ONE FHD", "Thames One"],
        ["CA: MAPLE NEWS 24 HD", "Maple News 24"],
        ["UK ▸ HARBOUR NEWS ᴴᴰ", "Harbour News HD"],
    ];
    return simple(
        s,
        "Tidy channel names",
        `<p class="muted small">Suggestions from country tags and quality marks, by rules only, no AI. Approve one or apply them all.</p><ul class="tidy">${sug
            .map(
                ([from, to], i) =>
                    `<li><span class="row-text"><small><s>${esc(from)}</s></small><b>${esc(to)}</b></span>${done.includes(i) ? `<span class="s-pill">${ic("check", 12)} Renamed</span>` : btn("tidyOne", i, "Approve", { cls: "tonal small", t: `tidy-${i}` })}</li>`,
            )
            .join("")}</ul>${btn("tidyAll", null, "Apply all", { cls: "filled wide-btn", t: "tidy-all" })}`,
    );
}

export function health(s) {
    const t = s.scan?.t ?? 100;
    const checked = Math.min(CHANNELS.length, Math.round((t / 100) * CHANNELS.length));
    return simple(
        s,
        "Channel health",
        t < 100
            ? `<div class="s-card"><p class="waiting"><span class="s-spinner" aria-hidden="true"></span><b>Checking channel ${checked} of ${CHANNELS.length}</b></p><span class="bar"><span style="width:${t}%"></span></span><p class="muted small">One connection at a time · about ${Math.max(1, Math.round((100 - t) / 7))} s left. Stops and waits while anything plays.</p></div>`
            : `<div class="s-card"><p><b>${ic("check", 18)} Done. 2 channels never played.</b></p><ul class="s-plain"><li>Prairie Public · no picture after 3 tries</li><li>Fight Night PPV 1 · off air</li></ul><p class="muted small">They're hidden from Live TV. Your internet was fine throughout, so nothing was blamed on it. Radio channels are never hidden.</p>${btn("scanAgain", null, "Scan again", { cls: "tonal small", t: "scan-again" })}</div>`,
    );
}

export function captionSettings(s) {
    const c = s.captions;
    const seg = (key, opts) =>
        `<span class="seg" role="group" aria-label="${key}">${opts.map((o) => btn("captionStyle", `${key}=${o}`, o, { pressed: String(c[key] === o), k: `cs-${key}-${o}`, t: `cs-${key}-${o.replace(/\W/g, "")}` })).join("")}</span>`;
    return simple(
        s,
        "Captions",
        `<div class="caption-preview" style="--h:200"><span class="caption-line ${c.size.toLowerCase()} ${c.colour.toLowerCase()} ${c.edge === "Outline" ? "outline" : ""}">The lighthouse has been dark for three nights.</span></div>
<p class="section-label">Presets</p><div class="chips s-wrap">${["Classic", "Large and yellow", "Cinema", "My style"].map((p, i) => btn("captionPreset", p, p, { cls: "chip", k: `cp-${i}`, t: `cp-${i}` })).join("")}</div>
<div class="set-list"><div class="set-row choice"><span class="row-text"><b>Size</b></span>${seg("size", ["Small", "Medium", "Large"])}</div><div class="set-row choice"><span class="row-text"><b>Colour</b></span>${seg("colour", ["White", "Yellow", "Cyan"])}</div><div class="set-row choice"><span class="row-text"><b>Edge</b></span>${seg("edge", ["None", "Drop shadow", "Outline"])}</div></div>
${btn("toast", "Saved as My style.", `${ic("plus", 18)} Save this style`, { cls: "text-btn", k: "cs-save" })}`,
    );
}

export function trakt(s) {
    const t = s.params.import;
    return simple(
        s,
        "Trakt and Simkl",
        `<div class="s-card"><p><b>Trakt</b> ${premiumPill()}</p><p class="muted small">On trakt.tv/activate, type</p><p class="code">7C4D-K29Q</p><p class="muted small">Scrobbles films and episodes as you watch.</p></div>
<div class="s-card"><p><b>Simkl</b> ${premiumPill()}</p><p class="muted small">Your history and watching now on Simkl, from every device.</p>${btn("toast", "On simkl.com/pin, type 4JH2K.", "Sign in with a code", { cls: "tonal small", k: "simkl" })}</div>
${btn("importHistory", null, t != null ? (t >= 100 ? `${ic("check", 18)} Imported 214 watched films and episodes` : `Importing… ${t}%`) : `${ic("download", 18)} Import watched history`, { cls: "filled wide-btn", t: "import-history" })}`,
    );
}

export function help(s) {
    const items = [
        ["Add a playlist", "Settings › Playlists and account › Add a playlist, then pick the kind your provider sent."],
        ["Channels won't play", "Try another copy with the Quality button, or run Channel health. Tuned never makes a second connection."],
        ["The guide is empty", "Settings › Guide fixes can pick a channel's entry or add another guide link."],
        ["Sign in on a TV", "On the TV's welcome screen pick Sign in with your phone, and scan the code."],
    ];
    const open = s.params.open;
    return simple(
        s,
        "Help",
        `<div class="set-list">${items.map(([q, a], i) => `${btn("helpOpen", i, `<span class="row-text"><b>${q}</b>${open === i ? `<small>${a}</small>` : ""}</span>${ic(open === i ? "up" : "down")}`, { cls: "set-row", k: `help-${i}`, t: `help-${i}` })}`).join("")}</div><p class="muted small">More in the guides at tunedplayer.com/blog/guides.</p>`,
    );
}

export function languages(s) {
    const langs = [
        "English",
        "Español",
        "Português",
        "Français",
        "Deutsch",
        "Italiano",
        "Türkçe",
        "Русский",
        "Polski",
        "العربية",
        "हिन्दी",
        "中文",
    ];
    return simple(
        s,
        "Language",
        `<p class="muted small">Tuned speaks your device's language. There's no picker to fiddle with; change Android's language and Tuned follows.</p><ul class="s-plain cols">${langs.map((l) => `<li lang="${{ English: "en", Español: "es", Português: "pt", Français: "fr", Deutsch: "de", Italiano: "it", Türkçe: "tr", Русский: "ru", Polski: "pl", العربية: "ar", हिन्दी: "hi", 中文: "zh" }[l]}">${l}</li>`).join("")}</ul><p class="muted small">Arabic lays out right to left.</p>`,
    );
}

export function premium(s) {
    const items = [
        "Several playlists",
        "Profiles, kids profiles and PINs",
        "Your own lists and renamed channels",
        "Pause, rewind and record live TV",
        "Follow teams and get alerts",
        "Trakt and Simkl",
        "Themes and accent colours",
        "The Tuned account on every device",
    ];
    return simple(
        s,
        "Tuned Premium",
        `<img src="/icon.svg" alt="" width="56" height="56"><p class="h2">Everything, unlocked</p><ul class="checks-list">${items.map((x) => `<li>${ic("check", 18)}${x}</li>`).join("")}</ul><p class="muted small">Yearly or once, at the prices Google Play shows. No ads either way. No pop-ups, banners or countdowns.</p>${btn("togglePremium", null, s.premium ? "Practice as a free user" : "Practice with Premium", { cls: "filled wide-btn", t: "premium-toggle" })}`,
    );
}

/** Calibrate the TV screen: move and stretch the overscan margin so nothing is cut off. */
export function calibrate(s) {
    const c = s.calibrate;
    return `<div class="calibrate"><div class="cal-frame" style="transform:translate(${c.x}px,${c.y}px) scale(${c.scale / 100})" aria-hidden="true"><span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span></div>
<div class="cal-panel"><p class="h2">Calibrate TV screen</p><p class="muted small">Line the corners up with your TV's edges.</p>
<div class="cal-keys">${btn("cal", "y:-2", ic("up"), { label: "Move up", cls: "icon-btn", k: "cal-u" })}${btn("cal", "x:-2", `<span style="transform:rotate(90deg);display:inline-flex">${ic("down")}</span>`, { label: "Move left", cls: "icon-btn", k: "cal-l" })}${btn("cal", "x:2", `<span style="transform:rotate(-90deg);display:inline-flex">${ic("down")}</span>`, { label: "Move right", cls: "icon-btn", k: "cal-r" })}${btn("cal", "y:2", ic("down"), { label: "Move down", cls: "icon-btn", k: "cal-d" })}</div>
<div class="stepper" role="group" aria-label="Size">${btn("cal", "s:-1", ic("minus", 18), { label: "Smaller", cls: "icon-btn", t: "cal-smaller" })}<span>${c.scale}%</span>${btn("cal", "s:1", ic("plus", 18), { label: "Bigger", cls: "icon-btn", k: "cal-bigger" })}</div>
${btn("back", null, "Done", { cls: "filled small", t: "cal-done" })}</div></div>`;
}
