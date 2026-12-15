// Tuned's simulator (docs/decisions/website.md#the-simulator-2026-12-14): the app in a phone, tablet or TV frame, drawn
// from practice data, with guided lessons and a jump to every feature on the website's list. Nothing here talks to a
// server or opens a stream; every channel, title and account is made up.
import { ACCENTS, CHANNEL, CHANNELS, FILM, GUIDE, PROFILES, SHOW } from "./data.js";
import { GO } from "./go.js";
import { LESSONS } from "./lessons.js";
import { GROUPS, eventById, eventChannels, liveList } from "./model.js";
import * as B from "./screens-browse.js";
import { castRemote, miniBar, player, tuneOverlay } from "./screens-player.js";
import * as St from "./screens-settings.js";
import { sheet } from "./sheets.js";
import { clock, esc, ic } from "./ui.js";
import { cloneState, freshState } from "./state.js";

const root = document.querySelector("[data-sim]");
if (root) start(root);

function start(root) {
    const viewport = root.querySelector("[data-sim-viewport]");
    const screen = root.querySelector("[data-sim-screen]");
    const device = root.querySelector("[data-sim-device-frame]");
    const coach = root.querySelector("[data-sim-coach]");
    const live = root.querySelector("[data-sim-live]");
    const remote = root.querySelector("[data-sim-remote]");
    const lessonButtons = [...document.querySelectorAll("[data-lesson]")];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const DONE_KEY = "tuned-sim-done";

    let S = freshState();
    let lesson = null; // { def, step, snap, watch }
    let caption = null; // { title, body } after a jump from the feature list
    let tick = 0;
    let lastToast = "";
    let needScroll = false;
    let suppressClick = false;

    const done = new Set(readDone());
    function readDone() {
        try {
            return JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]");
        } catch {
            return [];
        }
    }
    function saveDone() {
        try {
            localStorage.setItem(DONE_KEY, JSON.stringify([...done]));
        } catch {
            // Private browsing: progress just isn't kept.
        }
    }

    // ------------------------------------------------------------ Drawing

    const SIZES = { phone: [360, 760], landscape: [760, 360], tablet: [1024, 640], tv: [960, 540] };
    const frameKind = () => (S.device === "phone" && S.player && !S.player.locked ? "landscape" : S.device);

    function fit() {
        const [w, h] = SIZES[frameKind()];
        device.dataset.kind = frameKind();
        const scale = Math.min(1.2, viewport.clientWidth / w);
        viewport.style.setProperty("--scale", String(scale));
        viewport.style.height = `${Math.round(h * scale)}px`;
        screen.style.width = `${w}px`;
        screen.style.height = `${h}px`;
    }
    new ResizeObserver(fit).observe(viewport);

    function themeClass() {
        const t = S.theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : S.theme;
        return `theme-${t}${S.pureBlack && t === "dark" ? " black" : ""}${S.lighter ? " lighter" : ""}`;
    }

    function statusBar() {
        if (S.device === "tv" || frameKind() === "landscape") return "";
        return `<div class="status" aria-hidden="true"><span>${clock(new Date())}</span><span class="status-icons">${ic("wifi", 14)}${ic("battery", 14)}</span></div>`;
    }

    function body() {
        const wide = S.device !== "phone";
        switch (S.screen) {
            case "welcome":
                return B.welcome(S);
            case "add":
                return B.addPlaylist(S);
            case "loading":
                return B.loading(S);
            case "tvSignin":
                return B.tvSignin(S);
            case "profiles":
                return B.profiles(S);
            case "home":
                return B.home(S);
            case "guide":
                return B.guideGrid(S);
            case "timeline":
                return B.timeline(S);
            case "catchup":
                return B.catchup(S);
            case "channelGuide":
                return B.channelGuide(S);
            case "events":
                return B.events(S);
            case "title":
                return B.filmPage(S);
            case "show":
                return B.showPage(S);
            case "person":
                return B.personPage(S);
            case "search":
                return B.searchScreen(S);
            case "downloads":
                return B.downloads(S);
            case "launcher":
                return B.launcher(S);
            case "castRemote":
                return S.cast ? castRemote(S) : B.home(S);
            case "settings":
            case "settingsPage": {
                if (!wide) return S.screen === "settings" ? St.settings(S) : St.settingsPage(S);
                const shown = S.params.page ?? S.params.shown ?? "playlists";
                const left = St.settings({ ...S, params: { ...S.params, shown } });
                const title = St.PAGES.find((p) => p[0] === shown)?.[1] ?? "";
                return `<div class="two-pane"><div class="pane-left">${left}</div><div class="pane-right"><p class="pane-title">${esc(title)}</p><div class="scroll pad" data-scroll>${St.pageBody(S, shown)}</div></div></div>`;
            }
            default: {
                const fn = {
                    account: St.account,
                    export: St.exportScreen,
                    regions: St.regions,
                    orderGroups: St.orderGroups,
                    mergeGroups: St.mergeGroups,
                    guideFixes: St.guideFixes,
                    homeRows: St.homeRows,
                    carousels: St.carousels,
                    favGenres: St.favGenres,
                    lists: St.lists,
                    tidy: St.tidy,
                    health: St.health,
                    captionSettings: St.captionSettings,
                    trakt: St.trakt,
                    help: St.help,
                    languages: St.languages,
                    premium: St.premium,
                    calibrate: St.calibrate,
                }[S.screen];
                return fn ? fn(S) : B.home(S);
            }
        }
    }

    function snapshotScroll() {
        const out = [];
        for (const el of screen.querySelectorAll(".scroll, .shelf-row, .chips, .tl-cards, .logo-strip"))
            out.push([el.scrollTop, el.scrollLeft]);
        return { key: `${S.screen}:${S.tab}:${S.device}`, out };
    }
    function restoreScroll(snap) {
        if (snap.key !== `${S.screen}:${S.tab}:${S.device}`) return;
        [...screen.querySelectorAll(".scroll, .shelf-row, .chips, .tl-cards, .logo-strip")].forEach((el, i) => {
            if (snap.out[i]) [el.scrollTop, el.scrollLeft] = snap.out[i];
        });
    }

    function render() {
        const active = document.activeElement;
        const inside = active && screen.contains(active);
        const focusKey = inside ? active.dataset.k : null;
        const selStart = inside && active.tagName === "INPUT" && active.type !== "range" ? active.selectionStart : null;
        const scroll = snapshotScroll();
        const prevKind = device.dataset.kind;
        const acc = ACCENTS[S.accent] ?? ACCENTS[0];
        const anim = `--since:-${Date.now() % 24000}ms;--acc-dark:${acc[1]};--acc-light:${acc[2]}`;
        screen.innerHTML = `<div class="app ${themeClass()} dev-${S.device}" style="${anim}">
${statusBar()}
<div class="app-body${S.device === "tv" ? " tv-safe" : ""}" style="${S.device === "tv" && S.screen !== "calibrate" ? `--cal-x:${S.calibrate.x}px;--cal-y:${S.calibrate.y}px;--cal-s:${S.calibrate.scale / 100}` : ""}">${body()}${S.player ? "" : miniBar(S)}</div>
${S.player ? player(S) : ""}
${sheet(S)}
${tuneOverlay(S)}
${S.toast ? `<div class="s-toast" aria-hidden="true">${esc(S.toast.text)}${S.toast.undo ? `<button type="button" data-a="undo" data-k="toast-undo" tabindex="-1">Undo</button>` : ""}</div>` : ""}
</div>`;
        if (prevKind !== frameKind()) fit();
        restoreScroll(scroll);
        if (S.toast?.text !== lastToast) {
            lastToast = S.toast?.text ?? "";
            if (lastToast) live.textContent = lastToast;
        }
        if (S.device === "tv") tvFocus(inside || remote.contains(document.activeElement));
        else if (focusKey) {
            const el = screen.querySelector(`[data-k="${CSS.escape(focusKey)}"]`);
            if (el) {
                el.focus({ preventScroll: true });
                if (selStart != null && el.setSelectionRange) el.setSelectionRange(selStart, selStart);
            }
        }
        remote.hidden = S.device !== "tv";
        root.querySelectorAll("[data-sim-device]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.simDevice === S.device)));
        highlight();
        drawCoach();
    }

    // ------------------------------------------------------------ The TV's remote

    function focusables() {
        const layer =
            screen.querySelector(".scrim .sheet, .scrim .dialog") ??
            screen.querySelector(".pl-panel") ??
            screen.querySelector(".player") ??
            screen;
        return [...layer.querySelectorAll("button[data-k]:not([disabled]), input[data-k]")].filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && !el.closest(".scrim-close") && !el.closest(".s-toast");
        });
    }

    function tvFocus(takeFocus) {
        let el = S.tvFocus ? screen.querySelector(`[data-k="${CSS.escape(S.tvFocus)}"]`) : null;
        const all = focusables();
        if (!el || !all.includes(el)) {
            el =
                all.find((x) =>
                    x.matches(
                        ".ch-main, .profile, [data-t=title-play], [data-t=show-play], [data-t=phone-sent], [data-t=loading-done], [data-t=add-xtream], .skip-btn, .opt.on",
                    ),
                ) ??
                all.find((x) => !x.closest(".rail") && !x.closest(".topbar")) ??
                all[0];
            S.tvFocus = el?.dataset.k ?? null;
        }
        screen.querySelectorAll(".tv-focus").forEach((x) => x.classList.remove("tv-focus"));
        if (!el) return;
        el.classList.add("tv-focus");
        bringIntoView(el);
        if (takeFocus) el.focus({ preventScroll: true });
    }

    function move(dir) {
        const all = focusables();
        const cur = screen.querySelector(".tv-focus") ?? all[0];
        if (!cur) return;
        const a = cur.getBoundingClientRect();
        const ax = a.left + a.width / 2;
        const ay = a.top + a.height / 2;
        let best = null;
        let bestScore = Infinity;
        for (const el of all) {
            if (el === cur) continue;
            const b = el.getBoundingClientRect();
            const bx = b.left + b.width / 2;
            const by = b.top + b.height / 2;
            const dx = bx - ax;
            const dy = by - ay;
            const ok = { up: dy < -4, down: dy > 4, left: dx < -4, right: dx > 4 }[dir];
            if (!ok) continue;
            const main = dir === "up" || dir === "down" ? Math.abs(dy) : Math.abs(dx);
            const side = dir === "up" || dir === "down" ? Math.abs(dx) : Math.abs(dy);
            const score = main + side * 2.2;
            if (score < bestScore) {
                bestScore = score;
                best = el;
            }
        }
        if (!best) return;
        S.tvFocus = best.dataset.k;
        if (S.screen === "home" && S.tab === "live" && best.matches(".ch-main")) {
            const id = Number(best.dataset.v);
            if (S.selected !== id) {
                S.selected = id;
                render();
                return;
            }
        }
        tvFocus(screen.contains(document.activeElement));
    }

    /** Scroll a scrolling list just enough to show an element, without moving the page. */
    function bringIntoView(el) {
        for (let p = el.parentElement; p && p !== screen; p = p.parentElement) {
            const st = getComputedStyle(p);
            const scale = Number(viewport.style.getPropertyValue("--scale")) || 1;
            const e = el.getBoundingClientRect();
            const r = p.getBoundingClientRect();
            if (/(auto|scroll)/.test(st.overflowY) && p.scrollHeight > p.clientHeight) {
                if (e.top < r.top) p.scrollTop -= (r.top - e.top) / scale + 8;
                else if (e.bottom > r.bottom) p.scrollTop += (e.bottom - r.bottom) / scale + 8;
            }
            if (/(auto|scroll)/.test(st.overflowX) && p.scrollWidth > p.clientWidth) {
                if (e.left < r.left) p.scrollLeft -= (r.left - e.left) / scale + 8;
                else if (e.right > r.right) p.scrollLeft += (e.right - r.right) / scale + 8;
            }
        }
    }

    function pressRemote(key) {
        if (S.device !== "tv") return;
        if (key === "ok") screen.querySelector(".tv-focus")?.click();
        else if (key === "back") act("back");
        else if (key === "home") {
            S.player = null;
            S.sheet = null;
            S.stack = [];
            S.screen = S.profile ? "home" : "welcome";
            S.tab = "foryou";
            render();
        } else move(key);
    }

    // ------------------------------------------------------------ Moving around

    const toast = (text, undo = null) => {
        S.toast = { text, until: tick + 8, undo };
    };
    const push = (screenName, params = {}) => {
        S.stack.push({ screen: S.screen, params: S.params });
        S.screen = screenName;
        S.params = params;
        S.sheet = null;
    };
    function back() {
        if (S.sheet) return (S.sheet = null);
        if (S.player) return playerBack();
        if (S.params.select) return (S.params = { ...S.params, select: undefined });
        const prev = S.stack.pop();
        if (prev) {
            S.screen = prev.screen;
            S.params = prev.params ?? {};
        } else if (S.screen === "home" && S.tab !== "foryou") S.tab = "foryou";
        else if (S.screen === "launcher") S.screen = "home";
    }

    function startPlayer(p) {
        S.mini = null;
        S.sheet = null;
        S.pip = null;
        S.player = {
            controls: false,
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
            ...p,
            shownAt: tick,
        };
        if (p.kind === "live") {
            const c = CHANNEL[p.id];
            S.player.quality = c.q === "4K" ? "4K" : c.q || "HD";
            S.player.card = true;
            S.player.cardUntil = tick + 5;
            S.selected = p.id;
        }
    }
    const playLive = (id, extra = {}) => {
        const c = CHANNEL[id];
        if (S.locked.has(`c${id}`) && !S.unlocked) {
            S.pinFor = `live:${id}`;
            S.pin = "";
            S.sheet = { kind: "pin", for: "adult" };
            return;
        }
        if (S.settings.requireVpn) return toast("Turn on your VPN first. Settings › Guide and refresh › Play only with a VPN.");
        startPlayer({ kind: c.radio ? "radio" : "live", id, ...extra });
    };
    const playEpisode = (id, season, ep) => {
        const x = SHOW[id];
        const key = `${id}:${season}:${ep}`;
        startPlayer({
            kind: "episode",
            id,
            season,
            ep,
            dur: 2400 + ep * 60,
            pos: Math.round((S.progress[key] ?? 0) * 2400),
            skip: ep > 0 || season > 0 ? "recap" : "intro",
        });
        if (!x) S.player = null;
    };
    const playFilm = (id, source = 0) => {
        const f = FILM[id];
        startPlayer({ kind: "film", id, dur: f.mins * 60, pos: Math.round((S.progress[id] ?? 0) * f.mins * 60), source });
    };
    function playerBack() {
        const p = S.player;
        if (!p) return;
        S.mini = { kind: p.kind, id: p.id, season: p.season, ep: p.ep, paused: p.paused };
        if (p.kind === "episode") S.progress[`${p.id}:${p.season}:${p.ep}`] = Math.min(0.96, p.pos / p.dur);
        if (p.kind === "film") S.progress[p.id] = Math.min(0.96, p.pos / p.dur);
        S.player = null;
    }
    const nextEpisode = () => {
        const p = S.player;
        const x = SHOW[p.id];
        let { season, ep } = p;
        S.watched.add(`${p.id}:${season}:${ep}`);
        ep++;
        if (ep >= x.seasons[season].length) {
            season = Math.min(season + 1, x.seasons.length - 1);
            ep = 0;
        }
        playEpisode(p.id, season, ep);
        S.player.controls = true;
        toast(`Next: ${x.seasons[season][ep]}`);
    };

    function go(v) {
        if (v.startsWith("settingsPage:")) {
            const page = v.slice(13);
            if (S.device !== "phone" && (S.screen === "settings" || S.screen === "settingsPage")) {
                S.screen = "settings";
                S.params = { ...S.params, shown: page, page: undefined };
                return;
            }
            return push("settingsPage", { page });
        }
        if (v === "settings" && S.screen === "settings") return;
        if (v === "health") S.scan = { t: 0 };
        if (v === "search") S.query = S.query ?? "";
        if (v === "profiles") {
            S.stack = [];
            S.screen = "profiles";
            S.params = {};
            return;
        }
        if (v === "tvSignin") return push("tvSignin");
        push(v);
    }

    // ------------------------------------------------------------ Actions

    function act(a, v) {
        const p = S.player;
        switch (a) {
            case "noop":
                break;
            case "back":
                back();
                break;
            case "go":
                go(v);
                break;
            case "toast":
                toast(v);
                break;
            case "add":
                S.sheet = null;
                if (S.screen === "welcome") push("add", { kind: v });
                else push("add", { kind: v });
                break;
            case "addSubmit":
                S.stack = [];
                S.screen = "loading";
                S.params = {};
                S.loading = { t: 0 };
                break;
            case "restore":
                toast("Signed in to your Tuned account. Your playlists and settings are coming back.");
                S.screen = "loading";
                S.loading = { t: 20 };
                break;
            case "phoneSent":
                S.stack = [];
                S.screen = "loading";
                S.loading = { t: 0 };
                toast("Your phone sent the playlist. Downloading it now.");
                break;
            case "loadingDone":
                S.loading = null;
                S.screen = "profiles";
                S.stack = [];
                break;
            case "pickProfile": {
                const prof = PROFILES.find((x) => x.id === v);
                S.sheet = null;
                if (prof.pin && S.profile !== v) {
                    S.pinFor = v;
                    S.pin = "";
                    S.screen = "profiles";
                    S.sheet = { kind: "pin" };
                    break;
                }
                enterProfile(v);
                break;
            }
            case "pinKey":
                if (v === "⌫") S.pin = S.pin.slice(0, -1);
                else if (S.pin.length < 4) S.pin += v;
                S.params = { ...S.params, pinWrong: false };
                if (S.pin.length === 4) {
                    if (S.pin !== "1234") {
                        S.pin = "";
                        S.params = { ...S.params, pinWrong: true };
                    } else if (S.pinFor?.startsWith("live:")) {
                        S.unlocked = true;
                        S.sheet = null;
                        playLive(Number(S.pinFor.slice(5)));
                    } else {
                        S.sheet = null;
                        enterProfile(S.pinFor);
                    }
                }
                break;
            case "tab":
                S.screen = "home";
                S.stack = [];
                S.params = {};
                S.tab = v;
                break;
            case "sheet": {
                if (!v) {
                    S.sheet = null;
                    break;
                }
                const [kind, ...rest] = v.split(":");
                const arg = rest.join(":");
                if (kind === "programme") {
                    const [ch, i] = arg.split(":").map(Number);
                    S.sheet = { kind, ch, i };
                } else if (kind === "listPicker") S.sheet = { kind, item: arg || (S.params.select ? `c${S.params.select[0]}` : "c7") };
                else if (kind === "rename") S.sheet = { kind, id: Number(arg) };
                else if (kind === "match") S.sheet = { kind, id: arg };
                else S.sheet = { kind, id: arg };
                break;
            }
            case "hero":
                S.params = { ...S.params, hero: Number(v) };
                break;
            case "open": {
                const [kind, id] = v.split(":");
                if (kind === "film") push("title", { id });
                else if (kind === "show") {
                    S.season = 0;
                    push("show", { id });
                } else if (kind === "person") push("person", { id });
                else if (kind === "event") {
                    push("events");
                    S.sheet = { kind: "match", id };
                }
                break;
            }
            case "play": {
                const [kind, id, season, ep] = v.split(":");
                if (kind === "film") {
                    if (FILM[id].sources > 1) S.sheet = { kind: "sources", id };
                    else playFilm(id);
                } else playEpisode(id, Number(season), Number(ep));
                break;
            }
            case "playFilm":
                if (FILM[v].sources > 1) S.sheet = { kind: "sources", id: v };
                else playFilm(v);
                break;
            case "playSource": {
                const [id, i] = v.split(":");
                S.sheet = null;
                playFilm(id, Number(i));
                break;
            }
            case "playLive":
                S.sheet = null;
                playLive(Number(v));
                break;
            case "fav": {
                const had = S.favs.has(v);
                if (had) S.favs.delete(v);
                else S.favs.add(v);
                const name = v.startsWith("c") ? CHANNEL[v.slice(1)]?.name : (FILM[v] ?? SHOW[v])?.title;
                toast(had ? `Removed ${name} from Favourites` : `Added ${name} to Favourites`);
                break;
            }
            case "chGuide":
                S.sheet = null;
                if (S.device === "phone") push("channelGuide", { id: Number(v) });
                else {
                    S.screen = "home";
                    S.tab = "live";
                    S.selected = Number(v);
                }
                break;
            case "liveChip":
                S.liveChip = v;
                break;
            case "liveChipGo":
                S.stack = [];
                S.screen = "home";
                S.tab = "live";
                S.liveChip = v;
                break;
            case "quick":
                if (S.quick.has(v)) S.quick.delete(v);
                else S.quick.add(v);
                break;
            case "clearFilters":
                S.quick.clear();
                S.liveChip = "all";
                S.sheet = null;
                break;
            case "selectStart":
                S.sheet = null;
                S.params = { ...S.params, select: [Number(v)] };
                break;
            case "toggleSelect": {
                const sel = new Set(S.params.select);
                const id = Number(v);
                if (sel.has(id)) sel.delete(id);
                else sel.add(id);
                S.params = { ...S.params, select: [...sel] };
                break;
            }
            case "selectDone":
                S.params = { ...S.params, select: undefined };
                break;
            case "favSelected":
                for (const id of S.params.select ?? []) S.favs.add(`c${id}`);
                toast(`${S.params.select.length} channels added to Favourites`);
                S.params = { ...S.params, select: undefined };
                break;
            case "libChip":
                S.params = { ...S.params, libChip: v };
                break;
            case "clearLib":
                S.genres.clear();
                S.lang = "All languages";
                break;
            case "sort":
                S.sort = v;
                S.sheet = null;
                break;
            case "genre":
                if (S.genres.has(v)) S.genres.delete(v);
                else S.genres.add(v);
                break;
            case "clearGenres":
                S.genres.clear();
                break;
            case "lang":
                S.lang = v;
                S.sheet = null;
                break;
            case "layout":
                S.layout = v;
                S.sheet = null;
                break;
            case "watched":
                if (S.watched.has(v)) S.watched.delete(v);
                else S.watched.add(v);
                break;
            case "watchShow": {
                const x = SHOW[v];
                const keys = x.seasons.flatMap((eps, si) => eps.map((_, ei) => `${v}:${si}:${ei}`));
                const all = keys.every((k) => S.watched.has(k));
                for (const k of keys) all ? S.watched.delete(k) : S.watched.add(k);
                toast(all ? "Marked unwatched" : `${x.title}: every episode marked watched`);
                break;
            }
            case "download": {
                if (S.downloads.some((d) => d.id === v)) {
                    toast("Already in Downloads.");
                    break;
                }
                const f = FILM[v];
                S.downloads.push({ id: v, title: f.title, pct: 0, speed: 7.2, state: "downloading", size: f.mins * 11 });
                toast(`Downloading ${f.title}. Downloads › to see it.`);
                break;
            }
            case "downloadSeason": {
                const [id, season] = v.split(":");
                const x = SHOW[id];
                x.seasons[season].forEach((name, i) => {
                    if (!S.downloads.some((d) => d.id === `${id}:${season}:${i}`))
                        S.downloads.push({
                            id: `${id}:${season}:${i}`,
                            title: `${x.title} · ${name}`,
                            pct: 0,
                            speed: 5.8,
                            state: i < (S.premium ? 99 : 3) ? "downloading" : "queued",
                            size: 760,
                        });
                });
                toast(`Season ${Number(season) + 1} is downloading, episode by episode.`);
                break;
            }
            case "season":
                S.season = Number(v);
                break;
            case "remind": {
                const [ch, i] = v.split(":");
                const has = S.reminders.has(v);
                if (has) S.reminders.delete(v);
                else S.reminders.add(v);
                const title = progTitle(Number(ch), Number(i));
                toast(
                    has
                        ? "Reminder removed"
                        : S.settings.reminderLead
                          ? `We'll remind you ${S.settings.reminderLead} min before ${title}`
                          : `We'll remind you when ${title} starts`,
                );
                break;
            }
            case "recordProgramme": {
                const [ch, i] = v.split(":").map(Number);
                if (!S.recordings.some((r) => r.key === v))
                    S.recordings.push({ key: v, title: progTitle(ch, i), channel: ch, state: "Scheduled" });
                toast(`${progTitle(ch, i)} will record. It waits rather than open a second stream.`);
                break;
            }
            case "recordSeries":
                if (!S.rules.includes(v)) S.rules.push(v);
                toast(`Series rule: every new airing of ${v} records.`);
                break;
            case "recordNow":
                S.sheet = null;
                playLive(Number(v));
                if (S.player) {
                    S.player.recording = true;
                    S.player.recSec = 0;
                    S.player.controls = true;
                }
                break;
            case "guideDay":
                S.params = { ...S.params, day: Number(v) };
                break;
            case "catchupCh":
                S.params = { ...S.params, ch: Number(v) };
                break;
            case "playCatchup": {
                const [ch, ...title] = v.split(":");
                S.sheet = null;
                playLive(Number(ch), { catchup: title.join(":"), behind: 3600 });
                break;
            }
            case "sport":
                S.params = { ...S.params, sport: v };
                break;
            case "tune":
                S.sheet = null;
                S.tune = { id: v, t: 0 };
                break;
            case "tuneCancel":
                S.tune = null;
                break;
            case "follow":
                if (S.follows.has(v)) S.follows.delete(v);
                else S.follows.add(v);
                toast(S.follows.has(v) ? `Following ${v}. You'll hear when they're on.` : `Stopped following ${v}`);
                break;
            case "query":
                S.query = v;
                break;
            case "key":
                S.query = v === "⌫" ? S.query.slice(0, -1) : S.query + v;
                break;
            case "voice":
                S.voice = true;
                S.voiceT = 0;
                S.query = "";
                break;
            case "searchAll":
                S.searchAll = !S.searchAll;
                break;
            case "dtab":
                S.params = { ...S.params, dtab: v };
                break;
            case "pauseDownload": {
                const d = S.downloads.find((x) => x.id === v);
                d.state = d.state === "paused" ? "downloading" : "paused";
                break;
            }
            case "removeDownload":
                S.downloads = S.downloads.filter((x) => x.id !== v);
                toast("Deleted from this device.");
                break;
            case "playDownload":
                if (FILM[v]) playFilm(v);
                else {
                    const [id, season, ep] = v.split(":");
                    playEpisode(id, Number(season), Number(ep));
                }
                toast("Playing the saved copy. No stream needed.");
                break;
            case "widgetChannel":
                S.screen = "home";
                S.stack = [];
                playLive(Number(v));
                break;
            case "widgetResume":
                S.screen = "home";
                S.stack = [];
                playFilm("f1");
                break;
            case "openApp":
                S.screen = "home";
                S.stack = [];
                S.pip = null;
                break;
            case "pipOpen": {
                const pip = S.pip;
                S.screen = pip.screen ?? "home";
                S.pip = null;
                startPlayer({ ...pip, controls: false });
                break;
            }
            case "pipClose":
                S.pip = null;
                break;
            case "undo":
                if (S.toast?.undo) S.toast.undo();
                S.toast = null;
                break;
            // ---- the player
            case "video":
                if (p.gestures) p.gestures = false;
                p.controls = !p.controls;
                p.panel = null;
                p.shownAt = tick;
                break;
            case "panel":
                p.panel = p.panel === v ? null : v || null;
                p.controls = true;
                p.shownAt = tick;
                break;
            case "ccTrack":
                S.captions = { ...S.captions, on: v !== "Off", track: v };
                break;
            case "ccOffset":
                S.captions = { ...S.captions, offset: S.captions.offset + Number(v) };
                break;
            case "subPick":
                S.captions = { ...S.captions, on: true, track: "English" };
                p.panel = null;
                toast(`Loaded ${v.split(" · ")[0]} subtitles from OpenSubtitles.`);
                break;
            case "audioTrack":
                S.audio = { ...S.audio, lang: v };
                break;
            case "audioDelay":
                S.audio = { ...S.audio, delay: S.audio.delay + Number(v) };
                break;
            case "quality":
                p.quality = v;
                p.panel = null;
                toast(`Switched to the ${v} copy. The old stream closed first.`);
                break;
            case "sleep":
                p.sleep = v === "off" ? null : v === "end" ? "end" : Number(v);
                p.panel = null;
                if (p.sleep)
                    toast(
                        p.sleep === "end"
                            ? "Tuned stops when this programme ends, with a warning a minute before."
                            : `Tuned stops in ${p.sleep} min.`,
                    );
                break;
            case "fit":
                p.fit = v;
                break;
            case "speed":
                p.speed = Number(v);
                p.panel = null;
                break;
            case "castTo": {
                S.cast = { device: v, kind: p.kind === "radio" ? "live" : p.kind, id: p.id, paused: false, volume: 60 };
                S.player = null;
                push("castRemote");
                break;
            }
            case "switchChannel":
                startPlayer({ kind: "live", id: Number(v), controls: false });
                break;
            case "record":
                p.recording = !p.recording;
                p.recSec = 0;
                toast(p.recording ? "Recording to this device." : "Saved to Downloads › Recordings.");
                if (!p.recording) S.recordings.push({ title: CHANNEL[p.id].name, channel: p.id, state: "Saved just now" });
                break;
            case "pip":
                S.pip = { kind: p.kind, id: p.id, season: p.season, ep: p.ep, pos: p.pos, dur: p.dur, screen: S.screen };
                S.player = null;
                S.stack.push({ screen: S.screen, params: S.params });
                S.screen = "launcher";
                break;
            case "lock":
                p.locked = !p.locked;
                p.controls = !p.locked;
                break;
            case "channelStep": {
                const list = liveList(S);
                const i = list.findIndex((c) => c.id === p.id);
                const nextCh = list[(i + Number(v) + list.length) % list.length] ?? CHANNELS[0];
                startPlayer({ kind: nextCh.radio ? "radio" : "live", id: nextCh.id, controls: true });
                if (S.settings.vibrate && navigator.vibrate) navigator.vibrate(8);
                break;
            }
            case "pause":
                p.paused = !p.paused;
                if (p.kind === "live" && p.paused) p.pausedLive = true;
                break;
            case "seekBy":
                p.pos = Math.max(0, Math.min(p.dur, p.pos + Number(v) * (S.settings.seekStep / 10)));
                break;
            case "seekTo": {
                p.seekPreview = true;
                p.pos = Math.min(p.dur - 30, p.pos + p.dur * 0.15);
                p.previewUntil = tick + 4;
                break;
            }
            case "seekLive":
                p.behind = Math.min(3600, (p.behind || 0) + 240);
                break;
            case "goLive":
                p.behind = 0;
                break;
            case "nextEpisode":
                nextEpisode();
                break;
            case "skip":
                if (p.skip === "recap") {
                    p.skip = "intro";
                    p.pos = 75;
                } else {
                    p.skip = null;
                    p.pos = 140;
                    p.creditsIn = tick + 5;
                }
                break;
            case "retry":
                p.error = null;
                p.reconnect = { copy: 1, of: 2 };
                p.reconnectUntil = tick + 4;
                break;
            case "playerBack":
                playerBack();
                break;
            case "miniOpen":
                startPlayer({ ...S.mini, controls: true });
                break;
            case "miniPause":
                S.mini.paused = !S.mini.paused;
                break;
            case "miniClose":
                S.mini = null;
                break;
            case "castStep": {
                const i = CHANNELS.findIndex((c) => c.id === S.cast.id);
                const c = CHANNELS[(i + Number(v) + CHANNELS.length) % CHANNELS.length];
                S.cast = { ...S.cast, kind: "live", id: c.radio ? CHANNELS[0].id : c.id };
                break;
            }
            case "castPause":
                S.cast.paused = !S.cast.paused;
                break;
            case "stopCast": {
                const c = S.cast;
                S.cast = null;
                back();
                toast("Stopped casting. The TV's stream closed.");
                if (c) S.mini = { kind: c.kind, id: c.id, season: 0, ep: 1, paused: true };
                break;
            }
            // ---- Settings
            case "toggle":
                if (v === "pureBlack") S.pureBlack = !S.pureBlack;
                else if (v === "lighter") S.lighter = !S.lighter;
                else S.settings[v] = !S.settings[v];
                if (v === "adult" && S.settings.adult) toast("Adult categories show after the parental PIN.");
                break;
            case "choose": {
                const [key, val] = v.split("=");
                if (key === "openOn") S.openOn = val;
                else if (key === "theme") S.theme = val.toLowerCase();
                else if (key === "layoutPref") S.layout = val;
                else S.settings[key] = val;
                if (key === "openOn") toast(`Tuned opens on ${val} next time.`);
                break;
            }
            case "step": {
                const [key, d, min, max] = v.split(":");
                S.settings[key] = Math.max(Number(min), Math.min(Number(max), S.settings[key] + Number(d)));
                break;
            }
            case "rowAction": {
                if (v.startsWith("sheet:")) S.sheet = { kind: v.slice(6) };
                else if (v.startsWith("toast:")) toast(v.slice(6));
                else if (v === "refreshNow") act("refreshNow");
                else if (v === "checkUpdate") S.update = S.update ?? { t: 0 };
                break;
            }
            case "refreshNow":
                S.sheet = null;
                S.refresh = { t: 0 };
                toast("Refreshing Living room…");
                break;
            case "cancelRefresh":
                S.refresh = null;
                toast("Refresh cancelled. Your channels are as they were; the schedule stays.");
                break;
            case "switchPlaylist":
                S.sheet = null;
                if (S.playlist !== v) {
                    S.playlist = v;
                    toast(
                        `Switched to ${v === "pl2" ? "Cottage" : v === "pl3" ? "Home server" : "Living room"} instantly, from its saved copy.`,
                    );
                }
                break;
            case "accent":
                S.accent = Number(v);
                break;
            case "moveGroup": {
                const [i, d] = v.split(":").map(Number);
                const order = [...(S.params.order ?? GROUPS)];
                const j = i + d;
                if (j >= 0 && j < order.length) [order[i], order[j]] = [order[j], order[i]];
                S.params = { ...S.params, order };
                break;
            }
            case "mergeNow":
                S.params = { ...S.params, merged: true };
                break;
            case "guideOffset":
                S.params = { ...S.params, offset: (S.params.offset ?? 0) + Number(v) };
                break;
            case "homeRow":
                S.homeRows = { ...S.homeRows, [v]: !S.homeRows[v] };
                break;
            case "favGenre": {
                const g = new Set(S.params.g ?? ["Drama", "Mystery"]);
                if (g.has(v)) g.delete(v);
                else g.add(v);
                S.params = { ...S.params, g: [...g] };
                break;
            }
            case "newList": {
                const name = `My list ${Object.keys(S.lists).length + 1}`;
                S.lists = { ...S.lists, [name]: v ? [v] : [] };
                toast(`Made ${name}.`);
                break;
            }
            case "addToList": {
                const [list, item] = v.split("|");
                if (list === "Favourites") S.favs.add(item);
                else S.lists = { ...S.lists, [list]: [...new Set([...(S.lists[list] ?? []), item])] };
                toast(`Saved to ${list}.`);
                if (S.sheet?.kind === "listPicker") S.sheet = null;
                break;
            }
            case "renameSave":
                S.renamed = { ...S.renamed, [`c${v}`]: screen.querySelector("#sim-rename")?.value || "Prairie Public West" };
                S.sheet = null;
                toast("Renamed. It shows that way everywhere, the website too.");
                break;
            case "lockChannel": {
                const k = `c${v}`;
                if (S.locked.has(k)) S.locked.delete(k);
                else S.locked.add(k);
                S.sheet = null;
                toast(S.locked.has(k) ? `${CHANNEL[v].name} is locked behind the parental PIN.` : `${CHANNEL[v].name} unlocked.`);
                break;
            }
            case "hideChannel": {
                const k = `c${v}`;
                S.hidden.add(k);
                S.sheet = null;
                toast(`${CHANNEL[v].name} hidden.`, () => S.hidden.delete(k));
                break;
            }
            case "tidyOne":
                S.params = { ...S.params, done: [...(S.params.done ?? []), Number(v)] };
                break;
            case "tidyAll":
                S.params = { ...S.params, done: [0, 1, 2] };
                toast("3 channels renamed. Undo any of them from the channel's menu.");
                break;
            case "scanAgain":
                S.scan = { t: 0 };
                break;
            case "captionStyle": {
                const [key, val] = v.split("=");
                S.captions = { ...S.captions, [key]: val };
                break;
            }
            case "captionPreset":
                S.captions = {
                    ...S.captions,
                    ...{
                        Classic: { size: "Medium", colour: "White", edge: "Drop shadow" },
                        "Large and yellow": { size: "Large", colour: "Yellow", edge: "Outline" },
                        Cinema: { size: "Small", colour: "White", edge: "None" },
                        "My style": { size: "Large", colour: "Cyan", edge: "Drop shadow" },
                    }[v],
                };
                break;
            case "importHistory":
                S.params = { ...S.params, import: 0 };
                break;
            case "helpOpen":
                S.params = { ...S.params, open: S.params.open === Number(v) ? null : Number(v) };
                break;
            case "togglePremium":
                S.premium = !S.premium;
                toast(S.premium ? "Practising with Premium." : "Practising as a free user: Premium features show their mark.");
                break;
            case "cal": {
                const [k, d] = v.split(":");
                const c = { ...S.calibrate };
                if (k === "s") c.scale = Math.max(90, Math.min(100, c.scale + Number(d)));
                else c[k] = Math.max(-20, Math.min(20, c[k] + Number(d)));
                S.calibrate = c;
                break;
            }
            case "incognito":
                S.incognito = !S.incognito;
                toast(S.incognito ? "Incognito: nothing you watch is remembered or scrobbled this session." : "Incognito is off.");
                break;
            case "toggleKeepDownloads":
                S.params = { ...S.params, keepDl: !S.params.keepDl };
                break;
            case "signOut": {
                const keep = S.params.keepDl;
                const dev = S.device;
                S = freshState(dev);
                if (!keep) S.downloads = [];
                toast("Signed out. Tuned is as it was installed.");
                break;
            }
            default:
                break;
        }
    }

    function enterProfile(id) {
        S.profile = id;
        S.screen = "home";
        S.stack = [];
        S.params = {};
        S.sheet = null;
        S.tab =
            { "For you": "foryou", "Live TV": "live", Favourites: "live", Movies: "movies", Shows: "shows", "Where you left off": S.tab }[
                S.openOn
            ] ?? "foryou";
        if (S.openOn === "Favourites") S.liveChip = "favs";
        if (id === "kids") {
            S.liveChip = "all";
            S.quick.clear();
        }
    }

    /** A programme's title, for reminders and recordings. */
    function progTitle(ch, i) {
        return GUIDE[CHANNEL[ch]?.guide]?.[i]?.[2] ?? "it";
    }

    // ------------------------------------------------------------ Time passing

    function onTick() {
        tick++;
        let dirty = false;
        if (S.loading && S.loading.t < 100) {
            S.loading.t = Math.min(100, S.loading.t + 7);
            dirty = true;
        }
        if (S.tune) {
            S.tune.t++;
            const e = eventById(S.tune.id);
            const chans = eventChannels(e);
            if (S.tune.t >= (chans.length > 1 ? 6 : 3)) {
                const winner = chans[Math.min(1, chans.length - 1)];
                S.tune = null;
                playLive(winner.id);
                S.sheet = { kind: "tuneSaved", id: winner.id };
            }
            dirty = true;
        }
        if (S.refresh) {
            S.refresh.t += 4;
            if (S.refresh.t >= 100) {
                S.refresh = null;
                toast("Refreshed: 14 channels, 8 films, 5 shows and 3 days of guide. Last refreshed just now.");
            }
            dirty = true;
        }
        if (S.scan && S.scan.t < 100) {
            if (!S.player && !S.mini) S.scan.t = Math.min(100, S.scan.t + 7);
            dirty = true;
        }
        if (S.update) {
            S.update.t = Math.min(100, S.update.t + 8);
            if (S.update.t >= 100 && !S.update.doneAt) S.update.doneAt = tick;
            if (S.update.doneAt && tick - S.update.doneAt > 6) {
                S.update = null;
                toast("Updated to 2.5.0 (practice). What's new is in Settings › Updates and advanced.");
            }
            dirty = true;
        }
        if (S.params.import != null && S.params.import < 100) {
            S.params.import = Math.min(100, S.params.import + 10);
            dirty = true;
        }
        if (S.voice) {
            S.voiceT++;
            if (S.voiceT > 3) {
                S.voice = false;
                S.query = "harbour";
            }
            dirty = true;
        }
        const watching = !!(S.player || S.mini || S.cast);
        for (const d of S.downloads) {
            if (d.state === "downloading" && !watching) {
                d.pct = Math.min(100, d.pct + 2);
                if (d.pct >= 100) {
                    d.state = "saved";
                    toast(`${d.title} is saved and plays offline.`);
                }
                if (S.screen === "downloads") dirty = true;
            }
        }
        const p = S.player;
        if (p) {
            if (!p.paused && (p.kind === "film" || p.kind === "episode")) {
                p.pos = Math.min(p.dur, p.pos + 0.5 * p.speed);
                dirty = true;
            }
            if (p.recording) {
                p.recSec = (p.recSec ?? 0) + 0.5;
                dirty = true;
            }
            if (p.paused && p.kind === "live") {
                p.behind = (p.behind ?? 0) + 0.5;
                dirty = true;
            }
            if (p.card && p.cardUntil && tick >= p.cardUntil) {
                p.card = false;
                dirty = true;
            }
            if (p.reconnect && (p.reconnectUntil ?? (p.reconnectUntil = tick + 6)) <= tick) {
                toast(`Back on backup copy ${p.reconnect.copy}. One connection the whole time.`);
                p.reconnect = null;
                dirty = true;
            }
            if (p.previewUntil && tick >= p.previewUntil) {
                p.seekPreview = false;
                p.previewUntil = null;
                dirty = true;
            }
            if (p.creditsIn && tick >= p.creditsIn) {
                p.creditsIn = null;
                p.pos = p.dur - 30;
                p.skip = "next";
                p.countdown = 10;
                dirty = true;
            } else if (p.skip === "next" && p.countdown > 0 && tick % 2 === 0 && !lesson) {
                p.countdown--;
                if (p.countdown === 0) nextEpisode();
                dirty = true;
            }
            if (p.dial && (p.dialAt ?? (p.dialAt = tick + 4)) <= tick) {
                const n = Number(p.dial);
                p.dial = null;
                if (CHANNEL[n]) playLive(n);
                dirty = true;
            }
            if (p.controls && !p.panel && !lesson && tick - (p.shownAt ?? tick) > 12) {
                p.controls = false;
                dirty = true;
            }
        }
        if (S.toast && tick >= S.toast.until) {
            S.toast = null;
            dirty = true;
        }
        if (
            !lesson &&
            S.screen === "home" &&
            S.tab === "foryou" &&
            S.settings.autoSlide &&
            S.settings.featured &&
            !S.sheet &&
            tick % 16 === 0
        ) {
            S.params = { ...S.params, hero: ((S.params.hero ?? 0) + 1) % 3 };
            dirty = true;
        }
        if (tick % 60 === 0) dirty = true; // the clock
        if (dirty) render();
    }
    setInterval(onTick, 500);

    // ------------------------------------------------------------ Lessons

    function startLesson(id, watch = false) {
        const def = LESSONS.find((l) => l.id === id);
        if (!def) return;
        S = freshState(def.device);
        GO[def.go](S);
        caption = null;
        lesson = { def, step: 0, snap: null, watch, finished: false };
        beginStep();
        render();
        if (watch) scheduleWatch();
    }
    function beginStep() {
        const step = lesson.def.steps[lesson.step];
        if (step?.pre === "showControls" && S.player) {
            S.player.controls = true;
            S.player.shownAt = tick;
        }
        lesson.snap = cloneState(S);
        needScroll = true;
    }
    function advance() {
        lesson.step++;
        if (lesson.step >= lesson.def.steps.length) {
            lesson.finished = true;
            done.add(lesson.def.id);
            saveDone();
            markLessons();
            return;
        }
        beginStep();
    }
    function stopLesson() {
        lesson = null;
        clearTimeout(watchTimer);
    }
    let watchTimer = null;
    function scheduleWatch() {
        clearTimeout(watchTimer);
        if (!lesson?.watch || lesson.finished) return;
        watchTimer = setTimeout(() => {
            if (!lesson?.watch) return;
            if (findTarget() || waiting()) showMe();
            scheduleWatch();
        }, 2600);
    }
    function findTarget() {
        const step = lesson?.def.steps[lesson.step];
        if (!step?.t) return null;
        if (step.t.startsWith("remote-")) return remote.querySelector(`[data-t="${step.t}"]`);
        const all = [...screen.querySelectorAll(`[data-t="${CSS.escape(step.t)}"]`)].filter((el) => el.getBoundingClientRect().width > 0);
        return all[0] ?? null;
    }
    /** Something the step is waiting on: a download, Tune, voice search or the credits. */
    const waiting = () => !!(S.loading?.t < 100 || S.tune || S.voice || S.player?.creditsIn);
    function fastForward() {
        if (S.loading) S.loading.t = 100;
        if (S.tune) S.tune.t = 99;
        if (S.voice) S.voiceT = 99;
        if (S.player?.creditsIn) S.player.creditsIn = tick;
    }
    const wandered = () => {
        const a = lesson?.snap;
        return (
            !!a &&
            (a.screen !== S.screen || a.tab !== S.tab || !!a.player !== !!S.player || (a.sheet?.kind ?? "") !== (S.sheet?.kind ?? ""))
        );
    };
    function showMe() {
        if (!lesson || lesson.finished) return;
        let el = findTarget();
        if (!el && waiting()) {
            fastForward();
            onTick();
            render();
            el = findTarget();
        }
        if (!el && lesson.snap) {
            S = cloneState(lesson.snap);
            render();
            el = findTarget();
        }
        if (!el) return;
        const step = lesson.def.steps[lesson.step];
        if (step.hold) {
            hold(el);
            return;
        }
        el.click();
    }
    function hold(el) {
        const [kind, id] = el.dataset.hold.split(":");
        S.sheet = { kind, id: Number(id) };
        const step = lesson?.def.steps[lesson.step];
        if (lesson && step?.hold && el.dataset.t === step.t) advance();
        render();
    }

    function highlight() {
        screen.querySelectorAll(".sim-target").forEach((x) => x.classList.remove("sim-target"));
        remote.querySelectorAll(".sim-target").forEach((x) => x.classList.remove("sim-target"));
        if (!lesson || lesson.finished) return;
        const el = findTarget();
        if (!el) return;
        el.classList.add("sim-target");
        el.style.setProperty("--pulse", `-${Date.now() % 1600}ms`);
        if (needScroll) {
            needScroll = false;
            bringIntoView(el);
        }
    }

    const pad = (n) => String(n).padStart(2, "0");
    function drawCoach() {
        if (!lesson) {
            coach.innerHTML = `<p class="coach-kicker">Free explore</p>
<p class="coach-title">${caption ? esc(caption.title) : "Tap anything"}</p>
<p class="coach-say">${caption ? esc(caption.body) : "Everything on the practice device works: play channels, open the guide, change settings. Pick a lesson for a guided walk, or a feature from the list below."}</p>
<div class="coach-actions"><button type="button" class="button small" data-coach="lesson" data-v="${nextLessonId()}">Start a lesson</button><button type="button" class="button small ghost" data-coach="reset">Start over</button></div>`;
            return;
        }
        const def = lesson.def;
        const n = LESSONS.indexOf(def) + 1;
        if (lesson.finished) {
            const nextId = nextLessonId(def.id);
            const nextDef = LESSONS.find((l) => l.id === nextId);
            coach.innerHTML = `<p class="coach-kicker">Lesson ${pad(n)} · Done</p>
<p class="coach-title">${ic("check", 22)} ${esc(def.title)}</p>
<div class="coach-bar"><span style="width:100%"></span></div>
<p class="coach-say">Nicely done. Keep exploring on the device, or carry on.</p>
<div class="coach-actions">${nextDef ? `<button type="button" class="button small" data-coach="lesson" data-v="${nextDef.id}">Next: ${esc(nextDef.title)}</button>` : ""}<button type="button" class="button small ghost" data-coach="restart">Again</button><button type="button" class="button small ghost" data-coach="explore">Explore</button></div>`;
            return;
        }
        const step = def.steps[lesson.step];
        const total = def.steps.length;
        const pct = Math.round((lesson.step / total) * 100);
        const lost = step.t && !findTarget() && !waiting() && wandered();
        coach.innerHTML = `<p class="coach-kicker">Lesson ${pad(n)} · ${def.mins} min</p>
<p class="coach-title">${esc(def.title)}</p>
<div class="coach-bar" role="progressbar" aria-label="Lesson progress" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
<p class="coach-step">Step ${pad(lesson.step + 1)} of ${pad(total)} · ${step.hold ? "Press and hold" : step.t?.startsWith("remote-") ? "Remote" : "Tap"}</p>
<p class="coach-say" aria-live="polite">${step.say}</p>
${lost ? `<p class="coach-lost">You've wandered off. Show me puts you back.</p>` : `<p class="coach-hint">Try the highlighted ${step.t?.startsWith("remote-") ? "button on the remote" : "spot on the device"}.</p>`}
<div class="coach-actions"><button type="button" class="button small ghost" data-coach="prev"${lesson.step === 0 ? " disabled" : ""}>Back</button><button type="button" class="button small" data-coach="show">Show me</button><button type="button" class="button small ghost" data-coach="watch" aria-pressed="${lesson.watch}">${lesson.watch ? "Pause" : "Watch"}</button><button type="button" class="button small ghost" data-coach="explore">Exit</button></div>`;
    }

    function nextLessonId(after) {
        const i = after ? LESSONS.findIndex((l) => l.id === after) + 1 : 0;
        return LESSONS.slice(i).find((l) => !done.has(l.id))?.id ?? LESSONS[i]?.id ?? "";
    }
    function markLessons() {
        for (const b of lessonButtons) {
            const on = lesson?.def.id === b.dataset.lesson;
            b.setAttribute("aria-current", on ? "step" : "false");
            b.classList.toggle("done", done.has(b.dataset.lesson));
        }
        const count = document.querySelector("[data-sim-count]");
        if (count) count.textContent = `${done.size} / ${LESSONS.length}`;
    }

    coach.addEventListener("click", (e) => {
        const b = e.target.closest("[data-coach]");
        if (!b) return;
        const what = b.dataset.coach;
        if (what === "lesson") startLesson(b.dataset.v);
        else if (what === "restart") startLesson(lesson.def.id);
        else if (what === "explore") stopLesson();
        else if (what === "reset") {
            S = freshState(S.device);
            caption = null;
        } else if (what === "show") showMe();
        else if (what === "watch") {
            lesson.watch = !lesson.watch;
            scheduleWatch();
        } else if (what === "prev" && lesson.step > 0) {
            lesson.step--;
            S = cloneState(lessonSnapAt(lesson.step));
            beginStep();
        }
        markLessons();
        render();
    });
    function lessonSnapAt(stepIndex) {
        // Replay the lesson's taps from its start to the step before, so Back lands where that step began.
        const keep = lesson;
        S = freshState(keep.def.device);
        GO[keep.def.go](S);
        lesson = { ...keep, step: 0, watch: false };
        render();
        for (let i = 0; i < stepIndex; i++) {
            const el = findTarget();
            if (!el) break;
            const step = lesson.def.steps[lesson.step];
            if (step.hold) {
                const [kind, id] = el.dataset.hold.split(":");
                S.sheet = { kind, id: Number(id) };
                lesson.step++;
            } else {
                lesson.step = i;
                el.click();
                lesson.step = i + 1;
            }
            render();
        }
        const snap = cloneState(S);
        lesson = { ...keep, step: stepIndex };
        return snap;
    }

    for (const b of lessonButtons)
        b.addEventListener("click", () => {
            startLesson(b.dataset.lesson);
            markLessons();
            root.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        });

    // ------------------------------------------------------------ Taps, holds and keys

    screen.addEventListener("click", (e) => {
        if (suppressClick) {
            suppressClick = false;
            return;
        }
        const el = e.target.closest("[data-a]");
        if (!el || !screen.contains(el) || el.tagName === "INPUT") return;
        if (S.device === "tv") S.tvFocus = el.dataset.k;
        const step = lesson && !lesson.finished ? lesson.def.steps[lesson.step] : null;
        act(el.dataset.a, el.dataset.v ?? "", el);
        if (step && !step.hold && el.dataset.t === step.t) advance();
        render();
        if (lesson?.watch) scheduleWatch();
    });

    let holdTimer = null;
    screen.addEventListener("pointerdown", (e) => {
        const el = e.target.closest("[data-hold]");
        if (!el) return;
        holdTimer = setTimeout(() => {
            suppressClick = true;
            hold(el);
        }, 550);
    });
    for (const ev of ["pointerup", "pointerleave", "pointercancel", "pointermove"])
        screen.addEventListener(ev, (e) => {
            if (ev === "pointermove" && Math.abs(e.movementX) + Math.abs(e.movementY) < 4) return;
            clearTimeout(holdTimer);
        });
    screen.addEventListener("contextmenu", (e) => {
        const el = e.target.closest("[data-hold]");
        if (!el) return;
        e.preventDefault();
        clearTimeout(holdTimer);
        hold(el);
    });

    screen.addEventListener("input", (e) => {
        const el = e.target;
        if (el.id === "sim-q") {
            S.query = el.value;
            render();
        } else if (el.dataset.a === "settingsQuery") {
            S.params = { ...S.params, q: el.value };
            render();
        } else if (el.dataset.a === "castVolume" && S.cast) S.cast.volume = Number(el.value);
    });

    root.addEventListener("keydown", (e) => {
        const typing = e.target.tagName === "INPUT" && e.target.type !== "range";
        const inSim = screen.contains(e.target) || remote.contains(e.target) || e.target === screen;
        if (!inSim) return;
        if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && e.target.closest?.("[data-hold]")) {
            e.preventDefault();
            hold(e.target.closest("[data-hold]"));
            return;
        }
        if (S.device !== "tv") return;
        const dir = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[e.key];
        if (dir && !(typing && (dir === "left" || dir === "right"))) {
            e.preventDefault();
            pressRemote(dir);
            stepCheck(`remote-${dir}`);
        } else if ((e.key === "Escape" || (e.key === "Backspace" && !typing)) && !typing) {
            e.preventDefault();
            pressRemote("back");
            render();
        } else if (/^\d$/.test(e.key) && S.player?.kind === "live" && !typing) {
            S.player.dial = (S.player.dial ?? "") + e.key;
            S.player.dialAt = tick + 4;
            render();
        }
    });

    function stepCheck(t) {
        const step = lesson && !lesson.finished ? lesson.def.steps[lesson.step] : null;
        if (step?.t === t) {
            advance();
            render();
        }
    }

    remote.addEventListener("click", (e) => {
        const b = e.target.closest("[data-remote]");
        if (!b) return;
        const key = b.dataset.remote;
        if (key === "ok") {
            const el = screen.querySelector(".tv-focus");
            const step = lesson && !lesson.finished ? lesson.def.steps[lesson.step] : null;
            if (el) {
                act(el.dataset.a, el.dataset.v ?? "", el);
                if (step && el.dataset.t === step.t) advance();
            }
            stepCheck("remote-ok");
            render();
            return;
        }
        pressRemote(key);
        if (key === "back") render();
        stepCheck(`remote-${key}`);
    });

    // The device switcher, and the feature list's Show me buttons.
    root.querySelectorAll("[data-sim-device]").forEach((b) =>
        b.addEventListener("click", () => {
            const d = b.dataset.simDevice;
            if (lesson && lesson.def.device !== d) stopLesson();
            S.device = d;
            if (S.screen === "launcher" && d !== "phone") S.screen = "home";
            if (S.screen === "tvSignin" && d !== "tv") S.screen = "welcome";
            S.tvFocus = null;
            markLessons();
            render();
        }),
    );
    document.addEventListener("click", (e) => {
        const b = e.target.closest("[data-go]");
        if (!b || !GO[b.dataset.go]) return;
        stopLesson();
        const dev =
            b.dataset.device ||
            (["tablet", "tv"].includes(S.device) && !["widgets", "tablet", "tv"].includes(b.dataset.go) ? S.device : "phone");
        S = freshState(dev);
        GO[b.dataset.go](S);
        caption = { title: b.dataset.title ?? "", body: b.dataset.body ?? "" };
        markLessons();
        render();
        root.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });

    // A link straight to a lesson or a feature: /simulator/#lesson-tv or #go-player-captions.
    function followHash() {
        const hash = decodeURIComponent(location.hash.slice(1));
        if (hash.startsWith("lesson-")) startLesson(hash.slice(7));
        else if (hash.startsWith("go-") && GO[hash.slice(3)]) {
            stopLesson();
            GO[hash.slice(3)](S);
            caption = { title: "Practice device", body: "" };
        } else return false;
        return true;
    }
    followHash();
    addEventListener("hashchange", () => {
        if (!followHash()) return;
        markLessons();
        render();
    });
    fit();
    markLessons();
    render();
    root.classList.add("ready");
}
