// The simulator's sheets and dialogs (docs/decisions/website.md#the-simulator-2026-12-14): TunedSheet slides up on a
// phone and fills the screen inside the margin on a TV; TunedDialog sits in the centre, never full width.
import { CHANNEL, EVENTS, FILM, FILMS, PLAYLISTS, PROFILES, SHOWS } from "./data.js";
import { allGenres, eventById, eventChannels, onNow, programmes } from "./model.js";
import { avatar, badge, btn, clock, esc, ic, logo, premiumPill, switchMark } from "./ui.js";

const close = () => btn("sheet", "", ic("close"), { label: "Close", cls: "icon-btn", t: "sheet-close" });
const head = (title) => `<div class="sheet-head"><b>${title}</b>${close()}</div>`;
const opt = (a, v, label, on, t, sub = "") =>
    btn(
        a,
        v,
        `${on ? ic("check", 18) : '<span class="ic-space"></span>'}<span class="row-text"><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</span>`,
        { cls: `opt${on ? " on" : ""}`, t, k: `o-${a}-${v}`, pressed: String(!!on) },
    );

function body(s) {
    const sh = s.sheet;
    switch (sh.kind) {
        case "filters": {
            const q = s.quick;
            const group = (title, items) =>
                `<p class="section-label">${title}</p><div class="chips s-wrap">${items.map(([v, label]) => btn("quick", v, `${q.has(v) ? ic("check", 14) : ""}${label}`, { cls: `chip${q.has(v) ? " on" : ""}`, pressed: String(q.has(v)), t: `qf-${v.replace(/\W/g, "")}`, k: `qf-${v}` })).join("")}</div>`;
            return `${head("Filters")}
${group("Type", [
    ["Sports", "Sports"],
    ["PPV and events", "PPV and events"],
    ["News", "News"],
    ["Kids", "Kids"],
    ["Documentaries", "Documentaries"],
    ["Music", "Music"],
])}
${group("On now", [["Sports on now", "Sports on now"]])}
${group("Quality", [
    ["4K", "4K"],
    ["FHD", "FHD"],
    ["HD", "HD"],
    ["SD", "SD"],
])}
${group("Guide", [
    ["Has guide", "Has guide"],
    ["Catch-up", "Catch-up"],
])}
<p class="muted small">Filters stay chosen for this profile, even after the app closes.</p>
<div class="sheet-actions">${btn("clearFilters", null, "Clear", { cls: "text-btn", k: "qf-clear" })}${btn("sheet", "", "Show channels", { cls: "filled", t: "qf-done" })}</div>`;
        }
        case "channelMenu": {
            const c = CHANNEL[sh.id];
            const locked = s.locked.has(`c${c.id}`);
            const item = (a, v, icon, label, t, prem) =>
                btn(a, v, `${ic(icon)}<span>${label}</span>${prem ? premiumPill() : ""}`, { cls: "opt", t, k: t });
            return `<div class="sheet-head">${logo(c, 36)}<b>${esc(s.renamed[`c${c.id}`] ?? c.name)}</b>${close()}</div>
${item("playLive", c.id, "play", "Watch", "cm-watch")}
${item("fav", `c${c.id}`, "heart", s.favs.has(`c${c.id}`) ? "Remove from Favourites" : "Add to Favourites", "cm-fav")}
${item("sheet", `listPicker:c${c.id}`, "list", "Add to a list", "cm-list", true)}
${item("sheet", `rename:${c.id}`, "edit", "Rename or change logo", "cm-rename", true)}
${item("chGuide", c.id, "calendar", "Its guide", "cm-guide")}
${item("recordNow", c.id, "rec", "Record now", "cm-record", true)}
${item("lockChannel", c.id, "lock", locked ? "Unlock" : "Lock behind the parental PIN", "cm-lock")}
${item("hideChannel", c.id, "eyeOff", "Hide this channel", "cm-hide")}
${item("selectStart", c.id, "check", "Select several", "cm-select")}`;
        }
        case "listPicker": {
            const item = sh.item ?? "c7";
            const lists = Object.keys(s.lists);
            return `${head("Add to")}
${opt("addToList", `Favourites|${item}`, "Favourites", s.favs.has(item), "lp-favs", "Free")}
${lists.map((l) => opt("addToList", `${l}|${item}`, `${esc(l)} ${premiumPill()}`, (s.lists[l] ?? []).includes(item), `lp-${l.replace(/\s/g, "")}`, l === "Game night" ? "Used last" : "")).join("")}
${btn("newList", item, `${ic("plus", 18)}<span>New list</span>`, { cls: "opt", k: "lp-new" })}`;
        }
        case "rename": {
            const c = CHANNEL[sh.id];
            return `${head(`Rename ${esc(c.name)}`)}
<label class="field" for="sim-rename"><span>Name</span><input id="sim-rename" type="text" value="${esc(s.renamed[`c${c.id}`] ?? "Prairie Public West")}" autocomplete="off"></label>
<p class="muted small">Logo</p><div class="chips">${[c.hue, 20, 140, 220].map((h, i) => btn("toast", "Logo picked.", `<span class="s-logo" style="--h:${h};width:32px;height:32px;font-size:12px" aria-hidden="true">PP</span>`, { cls: "chip", label: `Logo ${i + 1}`, k: `lg-${i}` })).join("")}</div>
<p class="muted small">Your name and logo show everywhere, on the website too. ${premiumPill()}</p>
<div class="sheet-actions">${btn("sheet", "", "Cancel", { cls: "text-btn", k: "rn-cancel" })}${btn("renameSave", c.id, "Save", { cls: "filled", t: "rename-save" })}</div>`;
        }
        case "programme": {
            const c = CHANNEL[sh.ch];
            const p = programmes(c)[sh.i];
            const now = new Date();
            const live = p.start <= now && p.end > now;
            const past = p.end <= now;
            const rem = s.reminders.has(`${c.id}:${p.i}`);
            const rec = s.recordings.some((r) => r.key === `${c.id}:${p.i}`);
            const series = s.rules.includes(p.title);
            return `<div class="sheet-head">${logo(c, 36)}<span class="row-text"><b>${esc(p.title)}</b><small>${esc(c.name)} · ${clock(p.start)} to ${clock(p.end)}</small></span>${close()}</div>
<p class="muted">${esc({ news: "The day's stories, live.", sport: "Live coverage with pre-game and highlights.", drama: "A new episode.", kids: "For young viewers.", doc: "A look at the natural world.", talk: "Conversation and features.", film: "A feature film." }[p.kind] ?? "")}</p>
<div class="sheet-actions s-wrap">
${live ? btn("playLive", c.id, `${ic("play", 18)} Watch now`, { cls: "filled", t: "prog-watch" }) : ""}
${past && c.catchup ? btn("playCatchup", `${c.id}:${p.title}`, `${ic("replay", 18)} Catch-up`, { cls: "filled", t: "prog-catchup" }) : ""}
${!live && !past ? btn("remind", `${c.id}:${p.i}`, `${ic("bell", 18)} ${rem ? "Reminder set" : "Remind me"}`, { cls: `tonal${rem ? " on" : ""}`, t: "remind", pressed: String(rem) }) : ""}
${!past ? btn("recordProgramme", `${c.id}:${p.i}`, `${ic("rec", 18)} ${rec ? "Recording" : "Record"}`, { cls: `tonal${rec ? " on" : ""}`, t: "record", pressed: String(rec) }) : ""}
${!past ? btn("recordSeries", p.title, `${ic("refresh", 18)} ${series ? "Series rule on" : "Record series"}`, { cls: `tonal${series ? " on" : ""}`, t: "record-series", pressed: String(series) }) : ""}
</div>
<p class="muted small">Recordings use the one stream connection, so a recording waits rather than open a second one. ${premiumPill()}</p>`;
        }
        case "match": {
            const e = eventById(sh.id);
            const chans = eventChannels(e);
            return `<div class="sheet-head"><span class="row-text"><b>${esc(e.home)} v ${esc(e.away)}</b><small>${esc(e.league)} · ${esc(e.when)}</small></span>${close()}</div>
<div class="match-badges">${badge(e.home, e.hues[0], 56)}<span>v</span>${badge(e.away, e.hues[1], 56)}</div>
<p class="section-label">Channels, best first</p>
${chans.map((c, i) => btn("playLive", c.id, `${logo(c, 36)}<span class="row-text"><b>${esc(c.name)} ${i === 0 ? '<span class="s-pill">Best match</span>' : ""}</b><small>${c.q || "SD"} · English · ${esc(onNow(c)?.title ?? "")}</small></span>${ic("play")}`, { cls: "opt", t: `match-ch-${i}`, k: `mc-${c.id}` })).join("")}
${btn("tune", e.id, `${ic("play", 18)} Tune: try them for me`, { cls: "filled wide-btn", t: "match-tune" })}`;
        }
        case "tuneSaved":
            return `${head(`${esc(CHANNEL[sh.id]?.name ?? "The channel")} is playing`)}
<p class="muted">Keep the channel Tune found, for next time?</p>
${opt("addToList", `Favourites|c${sh.id}`, "Save to Favourites", s.favs.has(`c${sh.id}`), "ts-favs")}
${opt("addToList", `Game night|c${sh.id}`, `Save to Game night ${premiumPill()}`, (s.lists["Game night"] ?? []).includes(`c${sh.id}`), "ts-list")}
${btn("sheet", "", "Not now", { cls: "text-btn", t: "ts-close" })}`;
        case "follow": {
            const teams = [...new Set(EVENTS.flatMap((e) => [e.home, e.away, e.league]))];
            return `${head("Follow teams, leagues and fighters")}
<p class="muted small">Tuned lets you know when they're on. ${premiumPill()}</p>
<div class="set-list">${teams.map((t, i) => btn("follow", t, `<span class="row-text"><b>${esc(t)}</b></span>${switchMark(s.follows.has(t))}`, { cls: "set-row", checked: String(s.follows.has(t)), k: `fl-${i}`, t: `fl-${i}` })).join("")}</div>`;
        }
        case "sort":
            return `${head("Sort")}${["Newest", "Year", "Rating", "A to Z"].map((x) => opt("sort", x, x, s.sort === x, `sort-${x.replace(/\s/g, "")}`, { Newest: "Recently added first", Year: "Newest release first", Rating: "As the poster shows it", "A to Z": "" }[x])).join("")}`;
        case "genres": {
            const items = s.tab === "shows" ? SHOWS : FILMS;
            return `${head("Genres")}<p class="muted small">Pick several; a title must match all of them.</p><div class="chips s-wrap">${allGenres(
                items,
            )
                .map((g) =>
                    btn("genre", g, `${s.genres.has(g) ? ic("check", 14) : ""}${g}`, {
                        cls: `chip${s.genres.has(g) ? " on" : ""}`,
                        pressed: String(s.genres.has(g)),
                        t: `genre-${g.replace(/\W/g, "")}`,
                        k: `g-${g}`,
                    }),
                )
                .join(
                    "",
                )}</div><div class="sheet-actions">${btn("clearGenres", null, "Clear", { cls: "text-btn", k: "g-clear" })}${btn("sheet", "", "Done", { cls: "filled", t: "genres-done" })}</div>`;
        }
        case "lang":
            return `${head("Language")}${["All languages", "English", "French"].map((x) => opt("lang", x, x, s.lang === x, `lang-${x.replace(/\s/g, "")}`)).join("")}<p class="muted small">From the provider's language tags. Kept per profile on this device.</p>`;
        case "layout":
            return `${head("Poster layout")}${["Compact", "Comfortable", "Spacious"].map((x) => opt("layout", x, x, s.layout === x, `layout-${x}`)).join("")}`;
        case "sources": {
            const f = FILM[sh.id];
            const src = [
                ["Living room · Movies EN", "1080p · 2.4 GB"],
                ["Living room · 4K Movies", "2160p · HDR"],
                ["Home server", "1080p · direct play"],
            ].slice(0, f.sources);
            return `${head(`Play ${esc(f.title)} from`)}${src.map(([n, d], i) => opt("playSource", `${f.id}:${i}`, n, i === 0, `source-${i}`, d)).join("")}<p class="muted small">Duplicates share one card. Tuned remembers what you pick.</p>`;
        }
        case "profileMenu": {
            const me = PROFILES.find((p) => p.id === s.profile) ?? PROFILES[0];
            const kids = s.profile === "kids";
            return `<div class="sheet-head">${avatar(me, 40)}<b>${me.name}</b>${close()}</div>
${PROFILES.filter((p) => p.id !== me.id)
    .map((p) =>
        btn("pickProfile", p.id, `${avatar(p, 28)}<span>Switch to ${p.name}</span>`, { cls: "opt", k: `pm-${p.id}`, t: `pm-${p.id}` }),
    )
    .join("")}
${kids ? "" : btn("refreshNow", null, `${ic("refresh")}<span>Refresh the playlist</span>`, { cls: "opt", t: "pm-refresh" })}
${kids ? "" : btn("incognito", null, `${ic("eyeOff")}<span class="row-text"><b>Incognito</b><small>No watch history, no Trakt or Simkl scrobbles this session</small></span>${switchMark(s.incognito)}`, { cls: "opt", t: "pm-incognito", checked: String(s.incognito) })}
${kids ? "" : btn("sheet", "switcher", `${ic("playlist")}<span>Switch playlist</span>`, { cls: "opt", t: "pm-switch" })}`;
        }
        case "switcher":
            return `${head("Playlists")}${PLAYLISTS.map((p) => opt("switchPlaylist", p.id, esc(p.name), s.playlist === p.id, `sw-${p.id}`, `${esc(p.kind)} · ${p.id === s.playlist ? "Watching · refreshed 2 h ago" : "Cached · switches instantly"}`)).join("")}<p class="muted small">Several playlists are Premium. ${premiumPill()}</p>`;
        case "pin":
            return `${head(sh.for === "adult" ? "Parental PIN" : "Riley's PIN")}
<p class="pin-dots" aria-live="polite" aria-label="${s.pin.length} of 4 digits">${[0, 1, 2, 3].map((i) => `<span class="${i < s.pin.length ? "on" : ""}"></span>`).join("")}</p>
<p class="muted small center">${s.params.pinWrong ? "That's not it. Try again." : "Practice PIN: 1234"}</p>
<div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "", 0, "⌫"].map((d) => (d === "" ? "<span></span>" : btn("pinKey", d, String(d), { cls: "pin-key", t: `pin-${d === "⌫" ? "del" : d}`, label: d === "⌫" ? "Delete" : String(d) }))).join("")}</div>`;
        case "oneStream":
            return `${head("One stream connection, ever")}
<p>Tuned opens one stream at a time, so your provider's limit is safe.</p>
<ul class="checks-list"><li>${ic("check", 18)}The old channel closes before the next opens</li><li>${ic("check", 18)}Nothing prefetches, no live previews, no multi-view</li><li>${ic("check", 18)}Downloads, scans and recordings wait while you watch</li></ul>
${btn("sheet", "", "Got it", { cls: "filled wide-btn", t: "os-ok" })}`;
        case "whatsNew":
            return `${head("What's new in 2.4")}<ul class="checks-list"><li>${ic("star", 18)}A polished Live events hub with match sheets</li><li>${ic("star", 18)}Image captions: PGS, VobSub and DVB</li><li>${ic("star", 18)}Keep the channel Tune found</li><li>${ic("check", 18)}Faster first rows on Movies and Shows</li></ul>`;
        case "signOut":
            return `${head("Sign out?")}<p>Tuned goes back to how it was installed: playlists, profiles and settings leave this device. Your Tuned account keeps its backup.</p>
${btn("toggleKeepDownloads", null, `<span class="row-text"><b>Keep downloads</b><small>2 saved titles stay on this device</small></span>${switchMark(!!s.params.keepDl)}`, { cls: "set-row", checked: String(!!s.params.keepDl), k: "so-keep" })}
<div class="sheet-actions">${btn("sheet", "", "Cancel", { cls: "text-btn", k: "so-cancel" })}${btn("signOut", null, "Sign out", { cls: "filled s-danger", t: "so-confirm" })}</div>`;
        case "addPlaylist":
            return `${head("Add a playlist")}${["xtream", "m3u", "mac", "server"].map((k) => btn("add", k, `${ic("playlist")}<span>${{ xtream: "Xtream Codes login", m3u: "M3U link or file", mac: "MAC portal", server: "Plex, Jellyfin or Emby" }[k]}</span>`, { cls: "opt", k: `ap-${k}` })).join("")}`;
        default:
            return "";
    }
}

const LABELS = {
    filters: "Filters",
    channelMenu: "Channel options",
    listPicker: "Add to a list",
    rename: "Rename the channel",
    programme: "Programme",
    match: "Match channels",
    tuneSaved: "Keep this channel",
    follow: "Follow",
    sort: "Sort",
    genres: "Genres",
    lang: "Language",
    layout: "Poster layout",
    sources: "Choose a source",
    profileMenu: "Profile menu",
    switcher: "Playlists",
    pin: "Enter the PIN",
    oneStream: "One stream connection",
    whatsNew: "What's new",
    signOut: "Sign out",
    addPlaylist: "Add a playlist",
};

/** The sheet over the screen, if one is open. A TV draws it as a full window inside the margin. */
export function sheet(s) {
    if (!s.sheet) return "";
    const dialog = ["pin", "signOut", "oneStream"].includes(s.sheet.kind);
    const label = LABELS[s.sheet.kind] ?? "Options";
    return `<div class="scrim">${btn("sheet", "", "", { cls: "scrim-close", label: "Close", k: "scrim" })}<div class="${dialog ? "dialog" : "sheet"}" role="dialog" aria-label="${label}">${body(s)}</div></div>`;
}
