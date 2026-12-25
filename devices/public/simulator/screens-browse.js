// The simulator's browsing screens (docs/decisions/website.md#the-simulator-2026-12-14): the welcome screen and adding a
// playlist, Who's watching, For you, Live TV, Movies, Shows, title and actor pages, the guide, live events, search,
// downloads and the phone's home screen. Each is a function from the state to HTML; app.js draws and wires them.
import { CHANNEL, CHANNELS, EVENTS, FILM, FILMS, PEOPLE, PLAYLISTS, PROFILES, SHOW, SHOWS } from "./data.js";
import {
    GROUPS,
    allGenres,
    base,
    continueWatching,
    eventChannels,
    liveList,
    next,
    onNow,
    programmes,
    search,
    sortTitles,
    visibleChannels,
} from "./model.js";
import { avatar, badge, btn, clock, esc, face, ic, initials, logo, poster, premiumPill } from "./ui.js";

const tv = (s) => s.device === "tv";
const wide = (s) => s.device !== "phone";
const chName = (s, c) => s.renamed[`c${c.id}`] ?? c.name;
const profile = (s) => PROFILES.find((p) => p.id === s.profile) ?? PROFILES[0];

/** A screen's top bar with Back, as BackTopBar draws it; on a TV, Tuned's mark sits on the right. */
export function topBar(s, title, extra = "") {
    return `<div class="topbar">${btn("back", null, ic("back"), { label: "Back", t: "back", cls: "icon-btn" })}<span class="topbar-title">${esc(title)}</span>${extra}${tv(s) ? `<span class="tvbrand"><img src="/icon.svg" alt="Tuned" width="22" height="22"></span>` : ""}</div>`;
}

// ---------------------------------------------------------------- Onboarding

export function welcome(s) {
    const kinds = [
        ["xtream", "Xtream Codes login", "Server, username and password", "add-xtream"],
        ["m3u", "M3U link or file", "Any M3U or M3U8 link, with its XMLTV guide", "add-m3u"],
        ["mac", "MAC portal", "A Stalker portal and your MAC address", "add-mac"],
        ["server", "Plex, Jellyfin or Emby", "Your own home media server", "add-server"],
    ];
    return `<div class="s-welcome scroll">
<img class="s-welcome-mark" src="/icon.svg" alt="" width="72" height="72">
<p class="h1">Welcome to Tuned</p>
<p class="muted center">Add the playlist from your TV provider. Tuned doesn't sell or include any channels.</p>
<div class="stack">
${kinds.map(([k, title, sub, t]) => btn("add", k, `<span class="row-icon">${ic(k === "server" ? "tv" : k === "mac" ? "remote" : "playlist")}</span><span class="row-text"><b>${title}</b><small>${sub}</small></span>${ic("chevron")}`, { t, cls: "card-row" })).join("\n")}
${tv(s) ? btn("go", "tvSignin", `<span class="row-icon accent">${ic("phone")}</span><span class="row-text"><b>Sign in with your phone</b><small>Scan a code and type your playlist on the phone</small></span>${ic("chevron")}`, { t: "tv-signin", cls: "card-row" }) : ""}
${btn("restore", null, `${ic("refresh", 18)} Restore from your Tuned account`, { t: "restore", cls: "text-btn" })}
</div>
</div>`;
}

export function addPlaylist(s) {
    const kind = s.params.kind ?? "xtream";
    const field = (id, label, value, type = "text") =>
        `<label class="field" for="sim-${id}"><span>${label}</span><input id="sim-${id}" type="${type}" value="${esc(value)}" autocomplete="off" spellcheck="false"></label>`;
    const forms = {
        xtream: [
            "Xtream Codes login",
            field("name", "Name", "Living room") +
                field("server", "Server", "http://provider.example:8080") +
                field("user", "Username", "sam") +
                field("pass", "Password", "practice", "password"),
        ],
        m3u: [
            "M3U link or file",
            field("name", "Name", "Cottage") +
                field("url", "Playlist link", "http://lists.example/get.php?type=m3u_plus") +
                field("epg", "Guide link (XMLTV), optional", "http://lists.example/xmltv.php") +
                btn(
                    "toast",
                    "Opened the file picker. Tuned keeps a copy of the file on this device.",
                    `${ic("playlist", 18)} Choose a file instead`,
                    { cls: "text-btn", t: "add-file" },
                ),
        ],
        mac: [
            "MAC portal",
            field("portal", "Portal address", "http://portal.example/c/") + field("mac", "MAC address", "00:1A:79:4C:2E:91"),
        ],
        server: [
            "Plex, Jellyfin or Emby",
            `<div class="seg" role="group" aria-label="Server">${["Plex", "Jellyfin", "Emby"].map((x, i) => btn("toast", `${x} picked.`, x, { pressed: i === 1, k: `srv-${x}` })).join("")}</div>` +
                field("srv", "Server address", "http://192.168.1.20:8096") +
                field("srvuser", "Username", "sam") +
                field("srvpass", "Password", "practice", "password"),
        ],
    }[kind];
    return `${topBar(s, forms[0])}<div class="scroll pad form">
${forms[1]}
<p class="s-note">${ic("lock", 16)} Your login is kept encrypted on this device until you sign out, and never logged.</p>
${btn("addSubmit", kind, "Add playlist", { t: "add-submit", cls: "filled wide-btn" })}
</div>`;
}

/** The first download: numbered steps, bytes of the full size and about how long is left (Melvin, 2026-11-20). */
export function loading(s) {
    const t = s.loading?.t ?? 0;
    const steps = [
        ["Signing in", 6, ""],
        ["Live TV channels", 40, "31.0 MB"],
        ["Movies and shows", 72, "18.6 MB"],
        ["TV guide, 3 days", 100, "22.4 MB"],
    ];
    let start = 0;
    const rows = steps.map(([label, end, size], i) => {
        const done = t >= end;
        const active = !done && t >= start;
        const pct = active ? (t - start) / (end - start) : done ? 1 : 0;
        const total = parseFloat(size);
        const left = Math.max(1, Math.round((1 - pct) * (end - start) * 0.4));
        const detail = done
            ? "Done"
            : active && size
              ? `${(total * pct).toFixed(1)} MB of ${size} · about ${left} s left`
              : active
                ? "Checking your login…"
                : "Waiting";
        start = end;
        return `<li class="${done ? "done" : active ? "active" : ""}"><span class="step-n">${done ? ic("check", 16) : i + 1}</span><span class="row-text"><b>${label}</b><small>${detail}</small>${active ? `<span class="bar"><span style="width:${Math.round(pct * 100)}%"></span></span>` : ""}</span></li>`;
    });
    return `<div class="loading scroll pad">
<img src="/icon.svg" alt="" width="56" height="56">
<p class="h2">Getting Living room ready</p>
<p class="muted">Step ${Math.min(4, steps.findIndex(([, end]) => t < end) + 1 || 4)} of 4. Channels show as soon as they arrive.</p>
<ol class="s-steps">${rows.join("")}</ol>
${t >= 100 ? btn("loadingDone", null, "Start watching", { t: "loading-done", cls: "filled wide-btn" }) : btn("toast", "Cancelled. Nothing was half-saved; the playlist stays as it was.", "Cancel", { cls: "text-btn", k: "cancel-load" })}
</div>`;
}

/** Sign in on the TV with your phone: a code and a QR code, so nothing is typed with the remote. */
export function tvSignin(s) {
    let seed = 7;
    const cells = [];
    for (let y = 0; y < 21; y++)
        for (let x = 0; x < 21; x++) {
            seed = (seed * 9301 + 49297) % 233280;
            const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
            const on = finder
                ? x % 6 === 0 || y % 6 === 0 || (x % 14 > 1 && x % 14 < 5 && y % 14 > 1 && y % 14 < 5) || x === 20 || y === 20
                : seed / 233280 > 0.5;
            if (on && !(finder && (x === 7 || y === 7 || x === 13 || y === 13)))
                cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
        }
    return `${topBar(s, "Sign in with your phone")}<div class="tvsignin">
<svg class="qr" viewBox="-1 -1 23 23" width="190" height="190" role="img" aria-label="A practice QR code"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/><g fill="#121018">${cells.join("")}</g></svg>
<div>
<p class="h2">Scan with your phone's camera</p>
<p class="muted">Or go to <b>tunedplayer.com/tv</b> and type</p>
<p class="code">KQ7M-2XPD</p>
<p class="muted small">Type your playlist on the phone. It arrives here, encrypted, and the code expires in 10 minutes.</p>
<p class="waiting"><span class="s-spinner" aria-hidden="true"></span>Waiting for your phone…</p>
${btn("phoneSent", null, `${ic("phone", 18)} Send from the phone (practice)`, { t: "phone-sent", cls: "tonal" })}
</div>
</div>`;
}

export function profiles(s) {
    return `<div class="profiles">
<p class="h1">Who's watching?</p>
<div class="profile-row">
${PROFILES.map((p) => btn("pickProfile", p.id, `${avatar(p, tv(s) ? 96 : 76)}<span>${p.name}</span>${p.pin ? `<small>${ic("lock", 12)} PIN</small>` : p.kids ? "<small>Kids</small>" : "<small>&nbsp;</small>"}`, { t: `profile-${p.id}`, cls: "profile" })).join("")}
${btn("toast", "Profiles are Premium: up to six, each with its own favourites, history and picture.", `<span class="avatar add" aria-hidden="true">${ic("plus", 32)}</span><span>Add profile</span><small>&nbsp;</small>`, { t: "profile-add", cls: "profile" })}
</div>
</div>`;
}

// ---------------------------------------------------------------- Home chrome

const TABS = [
    ["foryou", "For you", "home"],
    ["live", "Live TV", "tv"],
    ["movies", "Movies", "movie"],
    ["shows", "Shows", "shows"],
];

/** The bottom bar on a phone; on a tablet and a TV the same tabs run down a rail. */
export function nav(s) {
    const kids = s.profile === "kids";
    const tabBtn = ([id, label, icon]) =>
        btn("tab", id, `<span class="nav-pill">${ic(icon)}</span><span class="nav-label">${label}</span>`, {
            t: `nav-${id}`,
            cls: `nav-item${s.screen === "home" && s.tab === id ? " on" : ""}`,
            current: s.screen === "home" && s.tab === id ? "page" : null,
        });
    if (!wide(s)) {
        return `<nav class="bottom-nav" aria-label="Tuned">${TABS.map(tabBtn).join("")}${kids ? "" : btn("go", "settings", `<span class="nav-pill">${ic("settings")}</span><span class="nav-label">Settings</span>`, { t: "nav-settings", cls: "nav-item" })}</nav>`;
    }
    const p = profile(s);
    return `<nav class="rail" aria-label="Tuned">
${tv(s) ? `<span class="tvbrand stacked"><img src="/icon.svg" alt="" width="28" height="28">Tuned</span>` : ""}
${tv(s) ? btn("go", "search", `<span class="nav-pill">${ic("search")}</span><span class="nav-label">Search</span>`, { t: "nav-search", cls: "nav-item" }) : ""}
${TABS.map(tabBtn).join("")}
${tv(s) ? "" : btn("go", "downloads", `<span class="nav-pill">${ic("download")}</span><span class="nav-label">Downloads</span>`, { t: "nav-downloads", cls: `nav-item${s.screen === "downloads" ? " on" : ""}` })}
${kids ? "" : btn("go", "settings", `<span class="nav-pill">${ic("settings")}</span><span class="nav-label">Settings</span>`, { t: "nav-settings", cls: "nav-item" })}
${tv(s) ? btn("go", "profiles", `<span class="nav-pill">${avatar(p, 26)}</span><span class="nav-label">${p.name}</span>`, { t: "nav-profile", cls: "nav-item" }) : ""}
</nav>`;
}

/** The search row at the top of a tab, with the profile's menu beside it on a phone and a tablet. */
function searchRow(s, label, extra = "") {
    const p = profile(s);
    return `<div class="search-row">
${btn("go", "search", `${ic("search")}<span>${label}</span>`, { t: "search-open", cls: "search-field" })}
${extra}
${tv(s) ? "" : btn("sheet", "profileMenu", avatar(p, 30), { t: "profile-menu", cls: `icon-btn avatar-btn${s.incognito ? " incognito" : ""}`, label: `${p.name}'s profile menu` })}
</div>`;
}

const shelf = (title, items, o = {}) =>
    items.length
        ? `<section class="shelf" ${o.id ? `data-shelf="${o.id}"` : ""} aria-label="${esc(title)}"><div class="shelf-head"><span class="shelf-title">${title}</span>${o.more ?? ""}</div><div class="shelf-row">${items.join("")}</div></section>`
        : "";

function titleCard(s, item, kind, o = {}) {
    const id = item.id;
    return btn(
        "open",
        `${kind}:${id}`,
        `${poster(item, { fav: s.favs.has(id), progress: o.progress, label: o.label, wide: o.wide })}${o.caption ? `<span class="card-caption">${esc(o.caption)}</span>` : ""}`,
        {
            t: o.t ?? `poster-${id}`,
            k: o.k ?? `${o.shelf ?? ""}${id}`,
            cls: "poster-btn",
            label: o.label ?? item.title,
        },
    );
}

function channelTile(s, c, o = {}) {
    const now = onNow(c);
    return btn(
        "playLive",
        c.id,
        `${logo(c, 44)}<span class="tile-text"><b>${esc(chName(s, c))}</b><small>${esc(now?.title ?? "No guide")}</small></span>`,
        {
            t: o.t ?? `favch-${c.id}`,
            k: `${o.shelf ?? "ch"}${c.id}`,
            cls: "channel-tile",
        },
    );
}

// ---------------------------------------------------------------- For you

function forYou(s) {
    const kids = s.profile === "kids";
    const featured = kids ? [FILM.f8, SHOW.s4] : [FILM.f3, SHOW.s1, FILM.f1];
    const i = (s.params.hero ?? 0) % featured.length;
    const f = featured[i];
    const isShow = !!f.seasons;
    const rows = s.homeRows;
    const hero = s.settings.featured
        ? `<section class="s-hero" style="--a:${f.art[0]};--b:${f.art[1]}" aria-label="Featured">
<div class="hero-art" aria-hidden="true"></div>
<div class="hero-text">
<span class="s-eyebrow">Featured</span>
<span class="hero-title">${esc(f.title)}</span>
<span class="hero-meta">${f.genres.join(", ")} · ${f.year}${f.mins ? ` · ${Math.floor(f.mins / 60)} h ${f.mins % 60} min` : ""} · ${f.age}</span>
<span class="hero-actions">${btn("play", isShow ? `ep:${f.id}:0:1` : `film:${f.id}`, `${ic("play", 18)} Play`, { t: "hero-play", cls: "filled" })}${btn("open", `${isShow ? "show" : "film"}:${f.id}`, `${ic("info", 18)} More info`, { t: "hero-info", cls: "tonal" })}</span>
<span class="dots">${featured.map((x, n) => btn("hero", n, "", { cls: n === i ? "on" : "", label: `Featured ${n + 1} of ${featured.length}: ${x.title}`, k: `dot${n}`, t: `hero-dot-${n}` })).join("")}</span>
</div>
</section>`
        : "";
    const cw = continueWatching(s).map((x, n) =>
        btn(
            "play",
            x.kind === "film" ? `film:${x.id}` : `ep:${x.id}:${x.season}:${x.ep}`,
            `${poster(x.item, { progress: x.progress, label: x.label, wide: true, rating: false })}`,
            {
                t: `cw-${n}`,
                k: `cw${n}`,
                cls: "poster-btn wide",
                label: `Resume ${x.label}`,
            },
        ),
    );
    const events = kids
        ? []
        : EVENTS.filter((e) => e.live).map((e) =>
              btn(
                  "open",
                  `event:${e.id}`,
                  `<span class="event-mini">${badge(e.home, e.hues[0], 34)}${badge(e.away, e.hues[1], 34)}</span><span class="tile-text"><b>${esc(e.home)} v ${esc(e.away)}</b><small><span class="live-dot" aria-hidden="true"></span>${esc(e.when)}</small></span>`,
                  {
                      t: `event-${e.id}`,
                      k: `ev${e.id}`,
                      cls: "event-tile",
                  },
              ),
          );
    const favCh = visibleChannels(s)
        .filter((c) => s.favs.has(`c${c.id}`))
        .map((c) => channelTile(s, c, { shelf: "fav" }));
    const fresh = kids
        ? []
        : SHOWS.filter((x) => x.newEpisodes).map((x) =>
              titleCard(s, x, "show", {
                  t: `new-${x.id}`,
                  shelf: "new",
                  caption: `${x.newEpisodes} new episode${x.newEpisodes > 1 ? "s" : ""}`,
              }),
          );
    const because = kids
        ? []
        : [SHOW.s3, SHOW.s2, FILM.f1, FILM.f5].map((x) =>
              titleCard(s, x, x.seasons ? "show" : "film", { shelf: "bw", t: `because-${x.id}` }),
          );
    const more = kids ? [] : [FILM.f1, FILM.f3, FILM.f5, FILM.f4].map((x) => titleCard(s, x, "film", { shelf: "mw", t: `more-${x.id}` }));
    const hour = new Date().getHours();
    const part = hour < 12 ? "this morning" : hour < 17 ? "this afternoon" : hour < 22 ? "this evening" : "late night";
    const tod = visibleChannels(s)
        .filter((c) => onNow(c))
        .slice(0, 6)
        .map((c) => channelTile(s, c, { shelf: "tod", t: `tod-${c.id}` }));
    const added = sortTitles({ ...s, sort: "Newest", genres: new Set(), lang: "All languages" }, FILMS).map((x) =>
        titleCard(s, x, "film", { shelf: "ra" }),
    );
    return `${searchRow(s, "Search everything", wide(s) ? "" : btn("go", "downloads", ic("download"), { t: "downloads-open", cls: "icon-btn", label: "Downloads" }))}
<div class="scroll home-scroll" data-scroll>
${hero}
${rows["Continue watching"] ? shelf("Continue watching", cw, { more: btn("toast", "Edit: remove titles from Continue watching, or clear them all.", "Edit", { cls: "text-btn small", k: "cw-edit" }) }) : ""}
${rows["Live events"] ? shelf("Live events", events, { more: btn("go", "events", "See all", { t: "events-all", cls: "text-btn small" }) }) : ""}
${rows.Favourites ? shelf("Favourite channels", favCh) : ""}
${rows["New for you"] ? shelf("New for you", fresh, { id: "new" }) : ""}
${rows["Because you watched"] ? shelf("Because you watched Harbour Town", because, { id: "because" }) : ""}
${kids ? "" : shelf("More with Ada Moreau", more, { id: "more" })}
${shelf(`Channels for ${part}`, tod, { id: "timeofday" })}
${rows["Recently added"] ? shelf("Recently added", added) : ""}
<p class="foot-note">No ads. Ever.</p>
</div>`;
}

// ---------------------------------------------------------------- Live TV

function chip(a, v, label, o = {}) {
    return btn(a, v, `${o.icon ? ic(o.icon, 16) : ""}${label}${o.count ? `<span class="s-count">${o.count}</span>` : ""}`, {
        t: o.t,
        k: o.k ?? `chip-${v}`,
        cls: `chip${o.on ? " on" : ""}`,
        pressed: o.on ? "true" : "false",
    });
}

function liveChips(s) {
    const lists = s.premium ? Object.keys(s.lists) : [];
    const groupChips = GROUPS.filter((g) => !(s.profile === "kids" && g !== "Kids"));
    return [
        s.profile === "kids" ? "" : chip("go", "events", "Live events", { icon: "trophy", t: "chip-events", k: "chip-events" }),
        chip("sheet", "filters", "Filters", {
            icon: "tune",
            t: "chip-filters",
            k: "chip-filters",
            on: s.quick.size > 0,
            count: s.quick.size || 0,
        }),
        chip("liveChip", "all", "All", { on: s.liveChip === "all", t: "chip-all" }),
        chip("liveChip", "favs", "Favourites", { icon: "heart", on: s.liveChip === "favs", t: "chip-favs" }),
        chip("liveChip", "recent", "Recent", { icon: "history", on: s.liveChip === "recent", t: "chip-recent" }),
        ...lists.map((l) =>
            chip("liveChip", `list:${l}`, l, { icon: "list", on: s.liveChip === `list:${l}`, t: `chip-list-${l.replace(/\s/g, "")}` }),
        ),
        ...groupChips.map((g) =>
            chip("liveChip", `group:${g}`, esc(g), { on: s.liveChip === `group:${g}`, t: `chip-group-${g.replace(/\W/g, "")}` }),
        ),
    ].join("");
}

function channelRow(s, c) {
    const now = onNow(c);
    const selecting = s.params.select;
    const locked = s.locked.has(`c${c.id}`);
    const fav = s.favs.has(`c${c.id}`);
    const chips = [c.q, c.topic]
        .filter(Boolean)
        .map((x) => `<span class="mini-chip">${x}</span>`)
        .join("");
    const pct = now ? Math.round(now.pct * 100) : 0;
    const main = `${selecting ? `<span class="check${selecting.includes(c.id) ? " on" : ""}" aria-hidden="true">${ic("check", 14)}</span>` : ""}${logo(c, 44)}<span class="row-text"><b>${s.settings.numbers ? `<span class="s-num">${c.id}</span>` : ""}${esc(chName(s, c))}${locked ? ` ${ic("lock", 14)}` : ""}</b><small>${locked ? "Locked" : esc(now?.title ?? (c.radio ? "Radio" : "No guide for this channel"))}</small><span class="sim-now" aria-hidden="true"><span style="width:${pct}%"></span><span style="width:${100 - pct}%"></span></span>${chips ? `<span class="chips-line">${chips}</span>` : ""}</span>`;
    return `<div class="ch-row${s.selected === c.id && wide(s) ? " sel" : ""}" style="--h:${c.hue}">
${btn(selecting ? "toggleSelect" : "playLive", c.id, main, { t: `ch-${c.id}`, cls: "ch-main", hold: `channelMenu:${c.id}`, label: `${c.id}. ${chName(s, c)}${now ? `, now ${now.title}` : ""}`, pressed: selecting ? String(selecting.includes(c.id)) : null })}
${btn("fav", `c${c.id}`, ic(fav ? "heart" : "heartLine"), { t: `fav-c${c.id}`, cls: `icon-btn heart${fav ? " on" : ""}`, label: fav ? `Remove ${chName(s, c)} from Favourites` : `Add ${chName(s, c)} to Favourites`, pressed: String(fav) })}
${btn("chGuide", c.id, ic("list"), { t: `chguide-${c.id}`, cls: "icon-btn", label: `${chName(s, c)}'s guide` })}
</div>`;
}

/** A channel's programmes: beside the list on a tablet and a TV, its own screen on a phone. */
export function channelGuideBody(s, c, o = {}) {
    const now = new Date();
    const list = programmes(c, now);
    if (!list.length)
        return `<div class="empty">${ic("calendar", 36)}<p>No guide for this channel.</p><p class="muted small">Settings › Guide fixes can pick a guide entry for it.</p></div>`;
    return `<div class="pane-head">${logo(c, 48)}<span class="row-text"><b>${esc(chName(s, c))}</b><small>${esc(c.group)}${c.catchup ? " · Catch-up" : ""}</small></span>${o.play === false ? "" : btn("playLive", c.id, `${ic("play", 18)} Watch`, { cls: "filled small", k: `pane-play-${c.id}`, t: `pane-play` })}</div>
<ul class="prog-list">${list
        .map((p) => {
            const live = p.start <= now && p.end > now;
            const past = p.end <= now;
            const rem = s.reminders.has(`${c.id}:${p.i}`);
            return `<li class="${live ? "live" : past ? "past" : ""}">${btn("sheet", `programme:${c.id}:${p.i}`, `<span class="prog-time">${clock(p.start)}</span><span class="row-text"><b>${esc(p.title)}</b><small>${live ? "On now" : past ? (c.catchup ? "Catch-up" : "Ended") : `${Math.round((p.end - p.start) / 60000)} min`}</small></span>`, { cls: "prog-main", k: `pl-${c.id}-${p.i}`, t: `cg-${c.id}-${p.i}` })}${!past && !live ? btn("remind", `${c.id}:${p.i}`, ic("bell", 20), { cls: `icon-btn${rem ? " on" : ""}`, label: rem ? `Reminder set for ${p.title}` : `Remind me about ${p.title}`, pressed: String(rem), k: `rem-${c.id}-${p.i}` }) : ""}</li>`;
        })
        .join("")}</ul>`;
}

function liveTab(s) {
    const list = liveList(s);
    const selecting = s.params.select;
    const head = selecting
        ? `<div class="select-bar">${btn("selectDone", null, ic("close"), { label: "Stop selecting", cls: "icon-btn", k: "sel-close" })}<b>${selecting.length} selected</b>${btn("favSelected", null, `${ic("heart", 18)} Favourite`, { cls: "tonal small", t: "sel-fav" })}${btn("sheet", "listPicker", `${ic("list", 18)} Add to list`, { cls: "tonal small", t: "sel-list" })}</div>`
        : searchRow(
              s,
              "Search channels",
              btn("go", "guide", tv(s) ? `${ic("grid")} <span>Show the TV guide grid</span>` : ic("grid"), {
                  t: "guide-open",
                  cls: tv(s) ? "filled grid-btn" : "icon-btn",
                  label: tv(s) ? null : "TV guide grid",
              }),
          );
    const empty = `<div class="empty">${ic("tune", 36)}<p>No channels match these filters.</p>${btn("clearFilters", null, "Clear filters", { cls: "tonal", t: "clear-filters" })}</div>`;
    const favEmpty = `<div class="empty">${ic("heart", 36)}<p>No favourite channels yet. Tap the heart on a channel to keep it here.</p></div>`;
    const body = list.length ? list.map((c) => channelRow(s, c)).join("") : s.liveChip === "favs" ? favEmpty : empty;
    const chips = `<div class="chips${tv(s) ? " vertical" : ""}" role="group" aria-label="Live TV filters">${liveChips(s)}</div>`;
    if (!wide(s)) return `${head}${chips}<div class="scroll list" data-scroll>${body}</div>`;
    const sel = CHANNEL[s.selected] ?? list[0];
    const pane = sel ? channelGuideBody(s, sel) : `<p class="muted">Move to a channel to see what's on.</p>`;
    return `${head}<div class="live-wide">${chips}<div class="scroll list" data-scroll>${body}</div><aside class="pane scroll" aria-label="Guide for the channel">${pane}</aside></div>`;
}

// ---------------------------------------------------------------- Movies and Shows

function libraryTab(s, kind) {
    const items = kind === "movies" ? FILMS : SHOWS;
    const k = kind === "movies" ? "film" : "show";
    const list = sortTitles(s, items);
    const favs = list.filter((x) => s.favs.has(x.id));
    const shown = s.params.libChip === "favs" ? favs : list;
    const cols = { Compact: 4, Comfortable: 3, Spacious: 2 }[s.layout] + (wide(s) ? 3 : 0);
    const cw = continueWatching(s).filter((x) => (kind === "movies" ? x.kind === "film" : x.kind === "episode"));
    const chips = [
        chip("sheet", "sort", `${s.sort}`, { icon: "sort", t: "chip-sort", k: "chip-sort" }),
        chip("sheet", "genres", s.genres.size ? `Genres (${s.genres.size})` : "Genres", {
            icon: "tune",
            t: "chip-genres",
            k: "chip-genres",
            on: s.genres.size > 0,
        }),
        chip("sheet", "lang", s.lang === "All languages" ? "Language" : s.lang, {
            icon: "globe",
            t: "chip-lang",
            k: "chip-lang",
            on: s.lang !== "All languages",
        }),
        chip("sheet", "layout", "Layout", { icon: "grid", t: "chip-layout", k: "chip-layout" }),
        chip("libChip", "all", "All", { on: s.params.libChip !== "favs", k: "lib-all" }),
        chip("libChip", "favs", "Favourites", { icon: "heart", on: s.params.libChip === "favs", t: "chip-lib-favs", k: "lib-favs" }),
    ].join("");
    return `${searchRow(s, kind === "movies" ? "Search movies" : "Search shows")}
<div class="chips" role="group" aria-label="${kind === "movies" ? "Movies" : "Shows"} filters">${chips}</div>
<div class="scroll" data-scroll>
${shelf(
    "Continue watching",
    cw.map((x, n) =>
        btn(
            "play",
            x.kind === "film" ? `film:${x.id}` : `ep:${x.id}:${x.season}:${x.ep}`,
            poster(x.item, { progress: x.progress, label: x.label, wide: true, rating: false }),
            { cls: "poster-btn wide", k: `lcw${n}`, label: `Resume ${x.label}`, t: `lib-cw-${n}` },
        ),
    ),
)}
${
    s.params.libChip === "favs"
        ? ""
        : shelf(
              "Favourites",
              favs.map((x) => titleCard(s, x, k, { shelf: "lf" })),
          )
}
${shown.length ? `<div class="poster-grid" style="--cols:${cols}">${shown.map((x) => titleCard(s, x, k)).join("")}</div>` : `<div class="empty">${ic("movie", 36)}<p>Nothing matches. Try fewer genres or another language.</p>${btn("clearLib", null, "Clear filters", { cls: "tonal", k: "clear-lib" })}</div>`}
</div>`;
}

export function home(s) {
    const body = { foryou: forYou, live: liveTab, movies: (x) => libraryTab(x, "movies"), shows: (x) => libraryTab(x, "shows") }[s.tab](s);
    return `<div class="home ${wide(s) ? "with-rail" : "with-bar"}${s.bigText ? " big-text" : ""}">${wide(s) ? nav(s) : ""}<div class="home-main">${body}</div>${wide(s) ? "" : nav(s)}</div>`;
}

// ---------------------------------------------------------------- Title pages

function scores(x) {
    return `<div class="scores">
<span class="score"><b>TMDB</b>${x.rating.toFixed(1)}</span>
<span class="score"><b>IMDb</b>${x.imdb.toFixed(1)}</span>
<span class="score tomato"><b>Tomatometer</b>${x.tomato}%</span>
<span class="score"><b>Popcornmeter</b>${x.popcorn}%</span>
</div>`;
}

function castRow(x) {
    if (!x.cast.length) return "";
    return `<section class="shelf" aria-label="Cast"><div class="shelf-head"><span class="shelf-title">Cast</span></div><div class="shelf-row">${x.cast
        .map((id) =>
            btn("open", `person:${id}`, `${face(PEOPLE[id], 64)}<span>${esc(PEOPLE[id].name)}</span>`, {
                t: `cast-${id}`,
                cls: "person-btn",
            }),
        )
        .join("")}</div></section>`;
}

export function filmPage(s) {
    const f = FILM[s.params.id] ?? FILM.f3;
    const fav = s.favs.has(f.id);
    const watched = s.watched.has(f.id);
    const pr = s.progress[f.id];
    const similar = FILMS.filter((x) => x.id !== f.id && x.genres.some((g) => f.genres.includes(g))).slice(0, 5);
    const dl = s.downloads.find((d) => d.id === f.id);
    return `<div class="title-page scroll" data-scroll style="--a:${f.art[0]};--b:${f.art[1]}">
<div class="backdrop" aria-hidden="true"></div>
${btn("back", null, ic("back"), { label: "Back", t: "back", cls: "icon-btn float-back" })}
<div class="title-body">
<span class="title-logo">${esc(f.title)}</span>
<span class="hero-meta">${f.year} · ${Math.floor(f.mins / 60)} h ${f.mins % 60} min · <span class="age">${f.age}</span> · ${f.genres.join(", ")}</span>
${scores(f)}
<div class="s-actions">
${btn("playFilm", f.id, `${ic("play", 18)} ${pr ? `Resume · ${Math.round(pr * 100)}%` : "Play"}`, { t: "title-play", cls: "filled" })}
${btn("toast", "The trailer opens in YouTube. Tuned never plays YouTube in its own player.", `${ic("movie", 18)} Trailer`, { t: "trailer", cls: "tonal" })}
${btn("fav", f.id, ic(fav ? "heart" : "heartLine"), { t: "title-fav", cls: `icon-btn round${fav ? " on" : ""}`, label: fav ? "Remove from Favourites" : "Add to Favourites", pressed: String(fav) })}
${btn("watched", f.id, ic("check"), { t: "title-watched", cls: `icon-btn round${watched ? " on" : ""}`, label: watched ? "Watched" : "Mark watched", pressed: String(watched) })}
${s.device === "tv" ? "" : btn("download", f.id, ic(dl ? "check" : "download"), { t: "title-download", cls: `icon-btn round${dl ? " on" : ""}`, label: dl ? "Downloaded or downloading" : "Download" })}
${btn("sheet", `listPicker:${f.id}`, ic("plus"), { t: "title-list", cls: "icon-btn round", label: "Add to a list" })}
</div>
${f.sources > 1 ? `<p class="muted small">${ic("playlist", 14)} ${f.sources} sources in your playlist. Play asks which one.</p>` : ""}
<p class="summary">${esc(f.summary)}</p>
${castRow(f)}
<section class="shelf" data-shelf="similar" aria-label="Similar titles"><div class="shelf-head"><span class="shelf-title">Similar titles</span></div><div class="shelf-row">${similar.map((x) => titleCard(s, x, "film", { shelf: "sim", t: `similar-${x.id}` })).join("")}</div></section>
</div>
</div>`;
}

export function showPage(s) {
    const x = SHOW[s.params.id] ?? SHOW.s1;
    const fav = s.favs.has(x.id);
    const season = Math.min(s.season, x.seasons.length - 1);
    const all = x.seasons.every((eps, si) => eps.every((_, ei) => s.watched.has(`${x.id}:${si}:${ei}`)));
    const eps = x.seasons[season];
    const newFrom = x.newEpisodes ? x.seasons[x.seasons.length - 1].length - x.newEpisodes : Infinity;
    const similar = SHOWS.filter((s) => s.id !== x.id && s.genres.some((g) => x.genres.includes(g))).slice(0, 5);
    return `<div class="title-page scroll" data-scroll style="--a:${x.art[0]};--b:${x.art[1]}">
<div class="backdrop" aria-hidden="true"></div>
${btn("back", null, ic("back"), { label: "Back", t: "back", cls: "icon-btn float-back" })}
<div class="title-body">
<span class="title-logo">${esc(x.title)}</span>
<span class="hero-meta">${x.year} · ${x.seasons.length} season${x.seasons.length > 1 ? "s" : ""} · <span class="age">${x.age}</span> · ${x.genres.join(", ")}</span>
${scores(x)}
<div class="s-actions">
${btn("play", `ep:${x.id}:0:1`, `${ic("play", 18)} Resume S1 E2`, { t: "show-play", cls: "filled" })}
${btn("fav", x.id, ic(fav ? "heart" : "heartLine"), { t: "show-fav", cls: `icon-btn round${fav ? " on" : ""}`, label: fav ? "Remove the show from Favourites" : "Add the whole show to Favourites", pressed: String(fav) })}
${btn("watchShow", x.id, ic("check"), { t: "show-watched", cls: `icon-btn round${all ? " on" : ""}`, label: all ? "Show watched" : "Mark show watched", pressed: String(all) })}
${s.device === "tv" ? "" : btn("downloadSeason", `${x.id}:${season}`, ic("download"), { t: "season-dl", cls: "icon-btn round", label: `Download season ${season + 1}` })}
</div>
<p class="summary">${esc(x.summary)}</p>
<div class="seasons" role="group" aria-label="Seasons">${x.seasons.map((_, i) => chip("season", i, `Season ${i + 1}`, { on: i === season, t: `season-${i}`, k: `season-${i}` })).join("")}</div>
<ol class="episodes">${eps
        .map((name, i) => {
            const key = `${x.id}:${season}:${i}`;
            const w = s.watched.has(key);
            const pr = s.progress[key];
            const isNew = season === x.seasons.length - 1 && i >= newFrom;
            return `<li>${btn("play", `ep:${x.id}:${season}:${i}`, `<span class="still" style="--a:${x.art[0] + i * 12};--b:${x.art[1] + i * 9}" aria-hidden="true">${pr ? `<span class="bar"><span style="width:${Math.round(pr * 100)}%"></span></span>` : ""}</span><span class="row-text"><b>${i + 1}. ${esc(name)}${isNew ? ' <span class="s-pill new">New</span>' : ""}</b><small>${40 + ((i * 7) % 12)} min${w ? " · Watched" : ""}</small></span>`, { t: `ep-${season}-${i}`, cls: "ep-main", label: `Play episode ${i + 1}, ${name}` })}${btn("watched", key, ic("check", 20), { cls: `icon-btn${w ? " on" : ""}`, label: w ? `Episode ${i + 1} watched` : `Mark episode ${i + 1} watched`, pressed: String(w), t: `epw-${season}-${i}` })}</li>`;
        })
        .join("")}</ol>
${castRow(x)}
${similar.length ? `<section class="shelf" data-shelf="similar" aria-label="Similar titles"><div class="shelf-head"><span class="shelf-title">Similar titles</span></div><div class="shelf-row">${similar.map((x) => titleCard(s, x, "show", { shelf: "sim", t: `similar-${x.id}` })).join("")}</div></section>` : ""}
</div>
</div>`;
}

export function personPage(s) {
    const p = PEOPLE[s.params.id] ?? PEOPLE.p1;
    return `${topBar(s, p.name)}<div class="scroll pad person" data-scroll>
<div class="person-head">${face(p, 96)}<div><p class="h2">${esc(p.name)}</p><p class="muted">Born ${esc(p.born)}</p></div></div>
<p class="section-label">Films and shows, oldest first</p>
<ul class="credits">${p.credits
        .map(([title, year, id]) => {
            const item = id ? (FILM[id] ?? SHOW[id]) : null;
            return `<li>${item ? btn("open", `${SHOW[id] ? "show" : "film"}:${id}`, `${poster(item, { rating: false })}<span class="row-text"><b>${esc(title)}</b><small>${year} · <span class="in-playlist">${ic("check", 12)} In your playlist</span></small></span>`, { t: `credit-${id}`, cls: "credit" }) : `<span class="credit off"><span class="poster ghost" aria-hidden="true"></span><span class="row-text"><b>${esc(title)}</b><small>${year} · Not in your playlist</small></span></span>`}</li>`;
        })
        .join("")}</ul>
</div>`;
}

// ---------------------------------------------------------------- Guide

/** The grid guide: channels down the side, half hours across, what's on now under a line. */
export function guideGrid(s) {
    const now = new Date();
    const start = new Date(base(now).getTime() - 30 * 60_000);
    const span = 180;
    const px = tv(s) ? 4.4 : s.device === "tablet" ? 4.6 : 3.2;
    const slots = Array.from({ length: span / 30 }, (_, i) => new Date(start.getTime() + i * 30 * 60_000));
    const nowX = ((now - start) / 60000) * px;
    const day = s.params.day ?? 0;
    const days = ["Today", "Tomorrow", ...["Wed", "Thu", "Fri", "Sat", "Sun"]].slice(0, 7);
    const dayChips = [
        ...days.map((d, i) => chip("guideDay", i, d, { on: day === i, k: `day-${i}`, t: `day-${i}` })),
        chip("guideDay", 9, "Next week", { on: day === 9, k: "day-9", t: "day-9" }),
    ].join("");
    const rows = visibleChannels(s)
        .filter((c) => c.guide)
        .map((c) => {
            const cells = programmes(c, now)
                .filter((p) => p.end > start && p.start < new Date(start.getTime() + span * 60_000))
                .map((p) => {
                    const x0 = Math.max(0, (p.start - start) / 60000) * px;
                    const x1 = Math.min(span, (p.end - start) / 60000) * px;
                    const live = p.start <= now && p.end > now;
                    const past = p.end <= now;
                    const rem = s.reminders.has(`${c.id}:${p.i}`);
                    const rec = s.recordings.some((r) => r.key === `${c.id}:${p.i}`);
                    return btn(
                        "sheet",
                        `programme:${c.id}:${p.i}`,
                        `<b>${esc(p.title)}</b><small>${clock(p.start)}${rem ? ` ${ic("bell", 11)}` : ""}${rec ? ` <span class="rec-dot" aria-label="Recording"></span>` : ""}</small>`,
                        {
                            cls: `cell${live ? " live" : past ? " past" : ""}`,
                            style: `left:${x0}px;width:${Math.max(24, x1 - x0 - 3)}px;--h:${c.hue}`,
                            t: `prog-${c.id}-${p.i}`,
                        },
                    );
                });
            return `<div class="grid-row"><span class="grid-ch">${logo(c, 30)}<span>${esc(chName(s, c))}</span></span><div class="grid-cells" style="width:${span * px}px">${cells.join("")}</div></div>`;
        });
    const body =
        day === 9
            ? `<div class="empty">${ic("calendar", 40)}<p><b>The guide doesn't reach next week yet.</b></p><p class="muted small">Your provider sends 3 days. Settings › Guide and refresh can keep more days, and Guide fixes can add another guide link.</p>${btn("guideDay", 0, "Back to today", { cls: "tonal", k: "day-back" })}</div>`
            : `<div class="grid-scroll scroll" data-scroll><div class="grid-times" style="width:${span * px}px">${slots.map((t, i) => `<span style="left:${i * 30 * px}px">${clock(t)}</span>`).join("")}</div>${rows.join("")}<span class="now-line" style="left:calc(var(--chcol) + ${nowX}px)" aria-hidden="true"></span></div>`;
    return `${topBar(s, "TV guide", btn("go", "search", ic("search"), { label: "Search the guide", cls: "icon-btn", t: "guide-search" }) + btn("go", "timeline", ic("list"), { label: "Now and next", cls: "icon-btn", t: "guide-timeline" }) + btn("go", "catchup", ic("history"), { label: "Catch-up", cls: "icon-btn", t: "guide-catchup" }))}
<div class="chips" role="group" aria-label="Day">${dayChips}</div>
${body}`;
}

/** Swipe through now and next: a phone-friendly timeline with programme colours. */
export function timeline(s) {
    const now = new Date();
    const rows = visibleChannels(s)
        .filter((c) => c.guide)
        .map((c) => {
            const cards = programmes(c, now)
                .filter((p) => p.end > now)
                .slice(0, 3)
                .map((p) => {
                    const live = p.start <= now;
                    return btn(
                        live ? "playLive" : "sheet",
                        live ? c.id : `programme:${c.id}:${p.i}`,
                        `<small>${live ? "Now" : clock(p.start)}</small><b>${esc(p.title)}</b>${live ? `<span class="bar"><span style="width:${Math.round(((now - p.start) / (p.end - p.start)) * 100)}%"></span></span>` : ""}`,
                        {
                            cls: `tl-card${live ? " live" : ""}`,
                            style: `--h:${c.hue}`,
                            k: `tl-${c.id}-${p.i}`,
                            t: `tl-${c.id}-${p.i}`,
                        },
                    );
                });
            return `<div class="tl-row">${btn("fav", `c${c.id}`, logo(c, 40), { cls: "tl-logo", label: `${chName(s, c)}: ${s.favs.has(`c${c.id}`) ? "in" : "add to"} Favourites`, k: `tlfav-${c.id}` })}<div class="tl-cards">${cards.join("")}</div></div>`;
        });
    return `${topBar(s, "Now and next")}<p class="hint">Swipe a row for what's next. Tap what's on now to watch.</p><div class="scroll" data-scroll>${rows.join("")}</div>`;
}

/** Catch-up: a strip of catch-up channels, then their past programmes by day. */
export function catchup(s) {
    const chans = visibleChannels(s).filter((c) => c.catchup);
    const c = CHANNEL[s.params.ch] ?? chans[0];
    const now = new Date();
    const past = programmes(c, now).filter((p) => p.end <= now);
    const yesterday = ["Evening News", "Night Owls", "The Long Read"].map((t, i) => ({ title: t, time: `${7 + i}:00 PM` }));
    return `${topBar(s, "Catch-up")}<div class="logo-strip" role="group" aria-label="Catch-up channels">${chans.map((x) => btn("catchupCh", x.id, logo(x, 42), { cls: `strip-logo${x.id === c.id ? " on" : ""}`, label: chName(s, x), pressed: String(x.id === c.id), k: `cu-${x.id}` })).join("")}</div>
<div class="scroll pad" data-scroll>
<p class="section-label">Today</p>
<ul class="prog-list">${past.length ? past.map((p) => `<li class="past">${btn("playCatchup", `${c.id}:${p.title}`, `<span class="prog-time">${clock(p.start)}</span><span class="row-text"><b>${esc(p.title)}</b><small>Replay from the start</small></span>${ic("replay", 20)}`, { cls: "prog-main", t: `cu-play-${p.i}` })}</li>`).join("") : `<li class="muted small">Nothing has finished yet today.</li>`}</ul>
<p class="section-label">Yesterday</p>
<ul class="prog-list">${yesterday.map((p, i) => `<li class="past">${btn("playCatchup", `${c.id}:${p.title}`, `<span class="prog-time">${p.time}</span><span class="row-text"><b>${p.title}</b><small>Replay from the start</small></span>${ic("replay", 20)}`, { cls: "prog-main", t: `cu-y-${i}` })}</li>`).join("")}</ul>
</div>`;
}

export function channelGuide(s) {
    const c = CHANNEL[s.params.id] ?? CHANNELS[0];
    return `${topBar(s, chName(s, c))}<div class="scroll pad" data-scroll>${channelGuideBody(s, c)}</div>`;
}

// ---------------------------------------------------------------- Live events

export function events(s) {
    const sport = s.params.sport ?? "All";
    const sports = ["All", "Following", ...new Set(EVENTS.map((e) => e.sport))];
    const list = EVENTS.filter((e) =>
        sport === "All"
            ? true
            : sport === "Following"
              ? s.follows.has(e.home) || s.follows.has(e.away) || s.follows.has(e.league)
              : e.sport === sport,
    );
    const card = (e) => {
        const followed = s.follows.has(e.home) || s.follows.has(e.league);
        const chans = eventChannels(e);
        return `<li class="event-card">
${btn("sheet", `match:${e.id}`, `<span class="event-league">${esc(e.league)} · ${esc(e.sport)}</span><span class="event-teams">${badge(e.home, e.hues[0], 44)}<span class="vs"><b>${esc(e.home)}</b><small>v</small><b>${esc(e.away)}</b></span>${badge(e.away, e.hues[1], 44)}</span><span class="event-when">${e.live ? '<span class="live-dot" aria-hidden="true"></span>' : ""}${esc(e.when)} · ${chans.length} channel${chans.length > 1 ? "s" : ""}</span>`, { t: `event-${e.id}`, cls: "event-main", label: `${e.home} v ${e.away}, ${e.when}. See channels.` })}
<span class="event-actions">${btn("tune", e.id, `${ic("play", 18)} Tune`, { t: `tune-${e.id}`, cls: "filled small" })}${btn("follow", e.home, `${ic("bell", 18)} ${followed ? "Following" : "Follow"}`, { t: `follow-${e.id}`, cls: `tonal small${followed ? " on" : ""}`, pressed: String(followed) })}</span>
</li>`;
    };
    return `${topBar(s, "Live events", btn("sheet", "follow", ic("bell"), { label: "Teams and leagues you follow", cls: "icon-btn", t: "follows-open" }))}
<div class="chips" role="group" aria-label="Sport">${sports.map((x) => chip("sport", x, x, { on: sport === x, t: `sport-${x}`, k: `sport-${x}` })).join("")}</div>
<div class="scroll pad" data-scroll><ul class="events">${list.map(card).join("") || `<li class="empty">${ic("trophy", 36)}<p>Nothing on today from who you follow.</p></li>`}</ul>
<p class="muted small center">Found in today's guide and in pay-per-view slot names. Tune tries the channels one at a time until one plays.</p></div>`;
}

// ---------------------------------------------------------------- Search

const KEYS = "abcdefghijklmnopqrstuvwxyz1234567890".split("");

export function searchScreen(s) {
    const q = s.query;
    const r = search(s, q);
    const sec = (title, items) => (items.length ? `<p class="section-label">${title}</p><div class="results">${items.join("")}</div>` : "");
    const results = r
        ? sec(
              "Channels",
              r.channels.map((c) =>
                  btn(
                      "playLive",
                      c.id,
                      `${logo(c, 36)}<span class="row-text"><b>${esc(chName(s, c))}</b><small>${esc(onNow(c)?.title ?? "")}</small></span>`,
                      { cls: "result", t: `res-ch-${c.id}` },
                  ),
              ),
          ) +
              sec(
                  "Movies",
                  r.films.map((f) =>
                      btn(
                          "open",
                          `film:${f.id}`,
                          `${poster(f, { rating: false })}<span class="row-text"><b>${esc(f.title)}</b><small>${f.year} · ${f.genres.join(", ")}</small></span>`,
                          { cls: "result", t: `res-f-${f.id}` },
                      ),
                  ),
              ) +
              sec(
                  "Shows",
                  r.shows.map((x) =>
                      btn(
                          "open",
                          `show:${x.id}`,
                          `${poster(x, { rating: false, fresh: false })}<span class="row-text"><b>${esc(x.title)}</b><small>${x.year} · ${x.genres.join(", ")}</small></span>`,
                          { cls: "result", t: `res-s-${x.id}` },
                      ),
                  ),
              ) +
              sec(
                  "People",
                  r.people.map((p) =>
                      btn(
                          "open",
                          `person:${p.id}`,
                          `${face(p, 36)}<span class="row-text"><b>${esc(p.name)}</b><small>Actor</small></span>`,
                          { cls: "result", t: `res-p-${p.id}` },
                      ),
                  ),
              ) +
              sec(
                  "In the guide",
                  r.guide.map(({ ch, p }, n) =>
                      btn(
                          "sheet",
                          `programme:${ch.id}:${p.i}`,
                          `${logo(ch, 36)}<span class="row-text"><b>${esc(p.title)}</b><small>${esc(chName(s, ch))} · ${p.start <= new Date() ? "On now" : clock(p.start)}</small></span>`,
                          { cls: "result", t: `res-g-${n}` },
                      ),
                  ),
              ) +
              sec(
                  "From your other playlists",
                  r.other.map((o, n) =>
                      btn(
                          "toast",
                          `Tuned switches to ${o.from} first, then plays ${o.name}.`,
                          `${ic("playlist")}<span class="row-text"><b>${esc(o.name)}</b><small>From ${esc(o.from)}</small></span>`,
                          { cls: "result", k: `oth-${n}` },
                      ),
                  ),
              ) || `<div class="empty">${ic("search", 36)}<p>Nothing called “${esc(q)}”.</p></div>`
        : `<p class="section-label">Try</p><div class="chips s-wrap">${["hockey", "harbour", "news", "Ada Moreau", "drama"].map((x) => chip("query", x, x, { k: `try-${x}`, t: `try-${x.replace(/\s/g, "")}` })).join("")}</div>`;
    const keyboard = tv(s)
        ? `<div class="tv-keyboard" role="group" aria-label="Keyboard">${KEYS.map((k) => btn("key", k, k, { k: `kb-${k}`, t: `kb-${k}`, cls: "key" })).join("")}${btn("key", " ", "Space", { k: "kb-space", cls: "key wide" })}${btn("key", "⌫", "Delete", { k: "kb-del", cls: "key wide", t: "kb-del" })}</div>`
        : "";
    return `<div class="search-screen${tv(s) ? " tv" : ""}">
<div class="search-top">${btn("back", null, ic("back"), { label: "Back", t: "back", cls: "icon-btn" })}<label class="search-input" for="sim-q"><span class="visually-hidden">Search everything</span>${ic("search")}<input id="sim-q" data-t="search-input" data-k="search-input" type="search" placeholder="${s.voice ? "Listening…" : "Channels, films, shows, people, the guide"}" value="${esc(q)}" autocomplete="off"></label>${btn("voice", null, ic("mic"), { label: "Search by voice", cls: `icon-btn${s.voice ? " listening" : ""}`, t: "voice" })}</div>
<div class="search-opts">${btn("searchAll", null, `${s.searchAll ? ic("check", 16) : ""} Search all your playlists`, { cls: `chip${s.searchAll ? " on" : ""}`, pressed: String(s.searchAll), t: "search-all" })}${premiumPill()}</div>
<div class="search-body">${keyboard}<div class="scroll pad" data-scroll>${results}</div></div>
</div>`;
}

// ---------------------------------------------------------------- Downloads

export function downloads(s) {
    const tab = s.params.dtab ?? "downloads";
    const watching = !!(s.player || s.mini || s.cast);
    const rows = s.downloads.map((d) => {
        const saved = d.state === "saved";
        const waiting = !saved && watching;
        const paused = d.state === "paused";
        const left = Math.max(1, Math.round((((100 - d.pct) / 100) * d.size) / Math.max(1, d.speed) / 60));
        const line = saved
            ? `Saved · ${d.size} MB · plays offline`
            : waiting
              ? "Waiting while you watch. Watching comes first."
              : paused
                ? `Paused · ${d.pct}% of ${(d.size / 1000).toFixed(1)} GB`
                : `${d.speed.toFixed(1)} MB/s · ${d.pct}% of ${(d.size / 1000).toFixed(1)} GB · about ${left} min left`;
        const item = FILM[d.id] ?? SHOW[d.id.split(":")[0]];
        return `<li>${btn(saved ? "playDownload" : "noop", d.id, `${poster(item, { rating: false, fresh: false })}<span class="row-text"><b>${esc(d.title)}</b><small>${line}</small>${saved ? "" : `<span class="bar${waiting || paused ? " muted-bar" : ""}"><span style="width:${d.pct}%"></span></span>`}</span>`, { cls: "dl-main", t: `dl-${d.id}`, k: `dl-${d.id}` })}${saved ? btn("removeDownload", d.id, ic("trash", 20), { cls: "icon-btn", label: `Delete ${d.title}`, k: `dlx-${d.id}` }) : btn("pauseDownload", d.id, ic(paused ? "play" : "pause", 20), { cls: "icon-btn", label: paused ? `Resume ${d.title}` : `Pause ${d.title}`, t: `dl-pause-${d.id.replace(/:/g, "-")}` })}</li>`;
    });
    const recs = [
        ...s.recordings.map(
            (r, n) =>
                `<li><span class="dl-main">${logo(CHANNEL[r.channel], 44)}<span class="row-text"><b>${esc(r.title)}</b><small>${esc(r.state)}</small></span></span>${btn("toast", "Playing the recording from this device.", ic("play", 20), { cls: "icon-btn", label: `Play ${r.title}`, k: `rec-${n}` })}</li>`,
        ),
        ...s.rules.map(
            (r, n) =>
                `<li><span class="dl-main"><span class="row-icon">${ic("refresh")}</span><span class="row-text"><b>Series: ${esc(r)}</b><small>Records every new airing. Respects the one-stream limit.</small></span></span>${btn("toast", "Series rule removed.", ic("trash", 20), { cls: "icon-btn", label: `Remove the rule for ${r}`, k: `rule-${n}` })}</li>`,
        ),
    ];
    return `${topBar(s, "Downloads")}
<div class="seg tabs" role="group" aria-label="Show">${btn("dtab", "downloads", "Downloads", { pressed: String(tab === "downloads"), k: "dt-d" })}${btn("dtab", "recordings", "Recordings", { pressed: String(tab === "recordings"), t: "tab-recordings", k: "dt-r" })}</div>
<div class="scroll pad" data-scroll>
${tab === "downloads" ? `<ul class="dl-list">${rows.join("")}</ul><p class="muted small">${s.premium ? "Premium: as many at once as you like." : "Up to three downloads at a time free."} Downloads use the same one connection, and wait while anything plays.</p><p class="muted small">${ic("phone", 14)} 2.3 GB used · 41 GB free on this phone</p>` : `<ul class="dl-list">${recs.join("") || `<li class="empty">${ic("rec", 36)}<p>No recordings yet. Record from the player or the guide.</p></li>`}</ul>`}
</div>`;
}

// ---------------------------------------------------------------- The phone's home screen

/** Android's home screen with Tuned's widgets, and picture-in-picture when the player was shrunk. */
export function launcher(s) {
    const favs = visibleChannels(s).filter((c) => s.favs.has(`c${c.id}`));
    const cw = continueWatching(s)[0];
    const pip = s.pip
        ? `<div class="pip">${btn("pipOpen", null, `<span class="video small" style="--h:${CHANNEL[s.pip.id]?.hue ?? 260}" aria-hidden="true"></span>`, { t: "pip-window", cls: "pip-video", label: "Open the player again" })}${btn("pipClose", null, ic("close", 16), { label: "Close picture-in-picture", cls: "icon-btn tiny", k: "pip-x" })}</div>`
        : "";
    return `<div class="launcher">
<p class="launcher-clock">${clock(new Date())}</p>
<div class="widget">
<p class="widget-title"><img src="/icon.svg" alt="" width="18" height="18"> Favourite channels</p>
<div class="widget-row">${favs.map((c) => btn("widgetChannel", c.id, `${logo(c, 40)}<small>${esc(initials(c.name))}</small>`, { t: `widget-ch-${c.id}`, cls: "widget-ch", label: `Watch ${c.name}` })).join("")}</div>
</div>
${cw ? `<div class="widget">${btn("widgetResume", null, `${poster(cw.item, { wide: true, rating: false, label: cw.label, progress: cw.progress })}<span class="row-text"><b>Continue watching</b><small>${esc(cw.label)}</small></span>`, { t: "widget-cw", cls: "widget-cw", label: `Resume ${cw.label}` })}</div>` : ""}
<div class="app-icons">${btn("openApp", null, `<img src="/icon.svg" alt="" width="48" height="48"><small>Tuned</small>`, { t: "app-icon", cls: "app-icon", label: "Open Tuned" })}${["Camera", "Photos", "Maps", "Clock"].map((n, i) => `<span class="app-icon fake" style="--h:${i * 80 + 20}" aria-hidden="true"><span></span><small>${n}</small></span>`).join("")}</div>
${pip}
</div>`;
}

export { PLAYLISTS };
