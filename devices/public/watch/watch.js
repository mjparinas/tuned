// The web player at /watch (docs/decisions/web.md): Premium Live TV in the browser, one stream and one browser at a
// time, straight from the provider with no relay through Tuned's servers. When the provider blocks a web page, a Mac
// can play through Tuned Helper on the person's own computer (helper.mjs, behind web_helper). Channels come from the
// copy the Tuned app keeps in the account, as Channels and guide does. Behind the web_player flag (preview
// deployments and localhost always).
import { drawNav, finishLoading, flagOn } from "/account/nav.js";
import { enhanceSelect } from "/select.js";
import { isPreviewHost } from "/check/verdict.mjs";
import {
    ago,
    applyFilters,
    clickMessage,
    clickPlan,
    fileName,
    fromAppCopy,
    m3uFor,
    NO_FILTERS,
    nowNext,
    parseWholeIds,
    platformOf,
} from "/account/channels/core.mjs";
import { playStream } from "/watch/player.mjs";
import {
    closeHelper,
    findHelper,
    HELPER_DOWNLOAD,
    helperFirst,
    helperTries,
    openThroughHelper,
    rememberHelperFirst,
    setUsesHelper,
    usesHelper,
} from "/watch/helper.mjs";
import {
    afterHelper,
    DIRECT_FAIL,
    HELPER_AND_DIRECT_FAIL,
    HELPER_CODEC_FAIL,
    HELPER_MISSING,
    HELPER_OPEN_FAIL,
    OFFER_HELPER,
} from "/watch/vlc-fallback.mjs";
import {
    favouriteIds,
    focusedRow,
    focusRow,
    logo,
    nextChannel,
    openShortcuts,
    ownsKeys,
    profileOf,
    saveFavourite,
    shortcutFor,
    starButton,
    stepRow,
    withFavourite,
} from "/account/channels/channel-ui.mjs";

const $ = (id) => document.getElementById(id);
const HOUR = 3_600_000;
const PAGE = 80;
const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);

const state = {
    playlists: [],
    current: null,
    channels: [],
    guide: new Map(),
    items: [],
    shown: PAGE,
    query: "",
    loadId: 0,
    playing: null,
    browserId: null,
    leaseTimer: null,
    // Favourites, renames and logos from the account backup, as Channels and guide shows them (docs/decisions/web.md).
    profiles: [],
    profileId: 1,
    channelEdits: {},
    favouritesOnly: false,
    // Tuned Helper for Mac: whether the page offers it (web_helper on a Mac), the helper found, and its open session.
    helperOn: false,
    helper: null,
    helperSession: null,
};

const FAVOURITES_KEY = "tuned.watch.favourites";

let stopPlay = () => {};

function tell(id, text, tone = "ok") {
    const line = $(id);
    if (!line) return;
    line.textContent = text ?? "";
    line.dataset.tone = tone;
    if (id === "lease") line.hidden = !text;
}

async function getJson(url, init) {
    try {
        const res = await fetch(url, { cache: "no-store", credentials: "same-origin", ...init });
        const body = await res.json().catch(() => ({}));
        return { http: res.status, ...body };
    } catch {
        return { http: 0, status: "unavailable" };
    }
}

function browserId() {
    const key = "tuned-watch-browser";
    let id = sessionStorage.getItem(key);
    if (!/^[0-9a-f-]{36}$/i.test(id ?? "")) {
        id = crypto.randomUUID();
        sessionStorage.setItem(key, id);
    }
    state.browserId = id;
    return id;
}

async function enabled() {
    if (isPreviewHost(location.hostname)) return true;
    return flagOn("web_player");
}

// ---------- lease ----------

async function claimLease({ steal = true } = {}) {
    const answer = await getJson("/api/account/watch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browserId: browserId(), steal }),
    });
    if (answer.status === "ok") {
        tell("lease", answer.tookOver ? "This browser took over watching from another one." : "", "warn");
        return true;
    }
    if (answer.status === "taken") {
        tell("lease", "Another browser is watching on this account. Stop there, or play here to take over.", "warn");
        return false;
    }
    if (answer.status === "need premium") {
        showGate("need-premium");
        return false;
    }
    if (answer.status === "off") {
        showGate("off");
        return false;
    }
    if (answer.status === "signed out") {
        showGate("signed-out");
        return false;
    }
    tell("lease", "Couldn't start watching just now. Try again.", "error");
    return false;
}

function startHeartbeat() {
    clearInterval(state.leaseTimer);
    state.leaseTimer = setInterval(() => {
        getJson("/api/account/watch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ browserId: browserId(), steal: false }),
        }).then((answer) => {
            if (answer.status === "taken") {
                stop();
                tell("lease", "Another browser took over watching. Playback stopped here.", "warn");
            }
        });
    }, 15_000);
}

window.addEventListener("pagehide", () => {
    closeHelperSession();
    clearInterval(state.leaseTimer);
    if (!state.browserId) return;
    const body = JSON.stringify({ browserId: state.browserId });
    fetch("/api/account/watch", { method: "DELETE", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(
        () => {},
    );
});

// ---------- channels ----------

async function appCopy(playlistId) {
    try {
        const res = await fetch(`/api/account/channels?playlist=${encodeURIComponent(playlistId)}`, {
            cache: "no-store",
            credentials: "same-origin",
        });
        if (!res.ok) {
            const status = (await res.json().catch(() => null))?.status;
            return { missing: res.status === 404 && status === "none" ? "none" : status === "too many" ? "too many" : "error" };
        }
        // The app's channel ids are 64-bit and would round as Numbers, so they are read as strings.
        return { body: parseWholeIds(await res.text()), by: decodeURIComponent(res.headers.get("x-saved-by") ?? "") };
    } catch {
        return { missing: "error" };
    }
}

function onNow(channel) {
    if (!channel?.epgId) return "";
    const shows = state.guide.get(channel.epgId);
    if (!shows?.length) return "";
    const { now } = nowNext(shows, Date.now());
    return now?.title ?? "";
}

/** A channel as the account shows it: renamed, its logo changed, and whether it's a favourite of the profile chosen. */
function display(c) {
    const edit = c.id ? state.channelEdits[c.id] : null;
    const favourites = favouriteIds(profileOf(state.profiles, state.profileId));
    return { ...c, name: edit?.name || c.name, logo: edit?.logo || c.logo, favourite: Boolean(c.id && favourites.has(c.id)) };
}

function drawList() {
    const nowOf = (c) => {
        if (!c.epgId) return null;
        return nowNext(state.guide.get(c.epgId), Date.now()).now;
    };
    // A redraw replaces the rows, so the focus goes back to the same place in the list (↑ ↓ and F keep working).
    const focused = focusedRow();
    state.items = applyFilters(
        state.channels.map(display),
        { ...NO_FILTERS, query: state.query, favourites: state.favouritesOnly && canFavourite() },
        nowOf,
    );
    const slice = state.items.slice(0, state.shown);
    $("count").textContent = state.items.length
        ? `${Math.min(state.shown, state.items.length).toLocaleString("en-CA")} of ${state.items.length.toLocaleString("en-CA")} channels`
        : state.favouritesOnly && state.channels.length && !state.query
          ? "No favourites yet. Press the star beside a channel to add it."
          : state.channels.length
            ? "No channels match."
            : "";
    $("fav-toggle").hidden = !canFavourite();
    $("fav-toggle").setAttribute("aria-pressed", String(state.favouritesOnly && canFavourite()));
    $("list").replaceChildren(
        ...slice.map((c, index) => {
            const li = document.createElement("li");
            li.dataset.channel = String(index);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.dataset.row = "";
            if (state.playing && state.playing.url === c.url) btn.setAttribute("aria-current", "true");
            const num = Object.assign(document.createElement("span"), { className: "num", textContent: c.number || "" });
            const meta = Object.assign(document.createElement("span"), { className: "meta" });
            meta.append(
                Object.assign(document.createElement("span"), { className: "name", textContent: c.name }),
                Object.assign(document.createElement("span"), { className: "on-now", textContent: onNow(c) }),
            );
            btn.append(num, logo(c, "small"), meta);
            btn.onclick = () => play(c);
            li.append(btn);
            if (c.id) li.append(starButton(c, c.favourite, () => toggleFavourite(c)));
            return li;
        }),
    );
    if (focused >= 0 && slice.length) focusRow(Math.min(focused, slice.length - 1));
}

// ---------- favourites ----------

/** Favourites need the app's channel ids (newer apps send them with the copy). */
function canFavourite() {
    return state.channels.some((c) => c.id);
}

function setFavouritesOnly(on) {
    state.favouritesOnly = on;
    state.shown = PAGE;
    try {
        localStorage.setItem(FAVOURITES_KEY, on ? "1" : "");
    } catch {
        // Private browsing: the choice lasts until the page closes.
    }
    drawList();
}

/** Stars a channel at once, then saves it into the account backup so the app gets it; puts it back if that fails. */
async function toggleFavourite(c) {
    if (!c?.id) return;
    const profile = profileOf(state.profiles, state.profileId);
    const on = !favouriteIds(profile).has(c.id);
    const before = state.profiles;
    state.profiles = withFavourite(state.profiles, state.profileId, c.id, on);
    drawList();
    const saved = await saveFavourite({ profileId: profile?.id, itemId: c.id, on });
    if (!saved.ok) {
        state.profiles = before;
        drawList();
        tell("list-message", saved.text, "error");
        return;
    }
    takeLibrary(saved.library);
    drawList();
    tell("list-message", on ? `${c.name} added to favourites.` : `${c.name} removed from favourites.`, "ok");
}

function takeLibrary(library) {
    state.profiles = library.profiles ?? state.profiles;
    state.channelEdits = library.channelEdits ?? state.channelEdits;
    if (!state.profiles.some((p) => p.id === state.profileId)) state.profileId = state.profiles[0]?.id ?? 1;
}

/** A profile picker beside the playlist when the account has more than one, so the stars are that profile's. */
function drawProfiles() {
    const many = state.profiles.length > 1;
    $("profile-field").hidden = !many;
    if (!many) return;
    $("profile").replaceChildren(...state.profiles.map((p) => new Option(p.name, String(p.id))));
    $("profile").value = String(state.profileId);
    enhanceSelect($("profile"));
    $("profile").onchange = () => {
        state.profileId = Number($("profile").value);
        drawList();
    };
}

// ---------- keyboard shortcuts (? lists them) ----------

function moveRow(delta) {
    const to = stepRow(focusedRow(), delta, state.items.length);
    if (to < 0) return;
    if (to >= state.shown) {
        state.shown = to + PAGE;
        drawList();
    }
    focusRow(to);
}

/** Channel up and down from the one playing, through the list as filtered; play() closes the old stream first. */
function zap(delta) {
    const next = nextChannel(state.items, state.playing, delta, (a, b) => a.url === b.url);
    if (!next) return;
    play(next);
    const at = state.items.indexOf(next);
    if (at >= 0 && at < state.shown) document.querySelector(`[data-channel="${at}"]`)?.scrollIntoView({ block: "nearest" });
}

function onKey(e) {
    if (e.defaultPrevented || e.isComposing || !state.channels.length) return;
    if (document.querySelector("dialog[open]")) return; // A dialog keeps its own keys; Esc closes it.
    const search = $("search");
    const action = shortcutFor(e, "watch", ownsKeys(e.target), e.target === search);
    if (!action) return;
    const video = $("video");
    if (action === "search") search.focus();
    else if (action === "help") openShortcuts("watch");
    else if (action === "down") moveRow(1);
    else if (action === "up") moveRow(-1);
    else if (action === "next") zap(1);
    else if (action === "previous") zap(-1);
    else if (action === "favourite") {
        const at = focusedRow();
        const c = at >= 0 ? state.items[at] : state.playing && display(state.playing);
        if (!c?.id) return;
        toggleFavourite(c);
    } else if (action === "mute") {
        if (!state.playing) return;
        video.muted = !video.muted;
        tell("play-status", video.muted ? "Muted." : "Sound on.", "ok");
    } else if (action === "playpause") {
        if (!state.playing) return;
        if (video.paused) video.play().catch(() => {});
        else video.pause();
    } else if (action === "escape") {
        if (!search.value) return;
        search.value = "";
        state.query = "";
        state.shown = PAGE;
        drawList();
    }
    e.preventDefault();
}

function setChannelsLoading(on) {
    $("watch-channels-loading").hidden = !on;
    $("watch-layout").hidden = on;
}

function showChannels(channels, guide, sourceLine) {
    for (const c of channels) c.hasGuide = Boolean(c.epgId && guide.has(c.epgId));
    state.channels = channels;
    state.guide = guide;
    state.shown = PAGE;
    tell("source", sourceLine, "ok");
    drawList();
    setChannelsLoading(false);
}

async function openPlaylist(p) {
    stop();
    state.current = p;
    state.loadId += 1;
    const id = state.loadId;
    const url = new URL(location.href);
    url.searchParams.set("playlist", p.id);
    history.replaceState(null, "", url);
    $("channels-link").href = `/account/channels?playlist=${encodeURIComponent(p.id)}`;
    setChannelsLoading(true);
    if (p.kind === "stalker") {
        tell("source", "A MAC portal only works in the Tuned app.", "error");
        state.channels = [];
        drawList();
        setChannelsLoading(false);
        return;
    }
    tell("source", "Getting your channels…", "ok");
    const [login, copy] = await Promise.all([
        p.kind === "file" ? Promise.resolve({ status: "app only" }) : getJson(`/api/account/check?id=${encodeURIComponent(p.id)}`),
        appCopy(p.id),
    ]);
    if (id !== state.loadId) return;
    const hasLogin = login.status === "ok";
    const fromApp = copy.body ? fromAppCopy(copy.body, hasLogin ? login : null) : null;
    if (fromApp?.channels.length) {
        const from = copy.by ? `your Tuned app on ${copy.by}` : "your Tuned app";
        const when = fromApp.savedAt ? `, ${ago(fromApp.savedAt)}` : "";
        const stale = fromApp.savedAt && Date.now() - fromApp.savedAt > 24 * HOUR ? " Open Tuned to bring it up to date." : "";
        return showChannels(fromApp.channels, fromApp.guide, `From ${from}${when}.${stale}`);
    }
    if (!hasLogin) {
        tell(
            "source",
            login.status === "too many"
                ? "Too many playlists opened this hour. Try again later."
                : "No channels backed up for this playlist yet. Open it in Tuned and tap Back up now, or check that you're signed in.",
            "error",
        );
        state.channels = [];
        drawList();
        setChannelsLoading(false);
        return;
    }
    tell(
        "source",
        "No channels backed up yet, and this page only plays from your app's copy so it doesn't ask the provider for lists. Open the playlist in Tuned and tap Back up now.",
        "error",
    );
    state.channels = [];
    drawList();
    setChannelsLoading(false);
}

// ---------- playback ----------

function stop() {
    stopPlay();
    stopPlay = () => {};
    state.playing = null;
    $("video-wrap")?.classList.remove("playing");
    $("empty-stage").hidden = false;
    $("playing-name").textContent = "";
    $("playing-show").textContent = "";
    tell("play-status", "");
    $("stop").hidden = true;
    resetVlcButton();
    $("vlc").hidden = true;
    showHelperButtons({});
    drawList();
}

function downloadM3u(name, text) {
    const blob = new Blob([text], { type: "audio/x-mpegurl" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const box = document.createElement("textarea");
        box.value = text;
        box.setAttribute("readonly", "");
        box.style.position = "fixed";
        box.style.opacity = "0";
        document.body.append(box);
        box.select();
        let ok = false;
        try {
            ok = document.execCommand("copy");
        } catch {
            ok = false;
        }
        box.remove();
        return ok;
    }
}

/** Quiet again between plays; a failure that needs VLC promotes it. */
function resetVlcButton() {
    const btn = $("vlc");
    btn.classList.add("quiet");
    btn.textContent = "Open in VLC";
}

/**
 * Open in VLC is the last fallback when the browser (and Helper) can't play the stream. Make it the primary
 * button and put the remote's / keyboard focus on it so Enter opens VLC without hunting for a quiet control.
 */
function promoteOpenInVlc() {
    const btn = $("vlc");
    btn.hidden = false;
    btn.classList.remove("quiet");
    btn.textContent = "Open in VLC";
    btn.focus();
}

// ---------- Tuned Helper for Mac ----------

/** Whether this page may use Tuned Helper: the web_helper flag (previews always) on a Mac. */
function helperAllowed() {
    return state.helperOn && platform === "mac";
}

function closeHelperSession() {
    const open = state.helperSession;
    state.helperSession = null;
    if (open) closeHelper(open.base, open.id);
}

function showHelperButtons({ offer = false, retry = false, get = false, using = false }) {
    $("helper-play").hidden = !(offer || retry);
    $("helper-play").textContent = retry ? "Try Tuned Helper again" : "Play with Tuned Helper";
    $("helper-get").hidden = !get;
    $("helper-off").hidden = !using;
    $("helper-note").hidden = !offer;
}

/**
 * Plays `channel` through the helper on this Mac.
 * Returns `playing` / `moved` when done, or `missing` / `open` / `codec` when it didn't, having said why.
 */
async function playThroughHelper(channel) {
    tell("play-status", "Asking Tuned Helper on this Mac…", "ok");
    showHelperButtons({});
    const helper = state.helper ?? (await findHelper());
    if (state.playing !== channel) return "moved";
    if (!helper) {
        tell("play-status", HELPER_MISSING, "error");
        showHelperButtons({ retry: true, get: true, using: true });
        promoteOpenInVlc();
        return "missing";
    }
    state.helper = helper;
    const opened = await openThroughHelper(helper.base, channel.url);
    if (state.playing !== channel) {
        if (opened.ok) closeHelper(helper.base, opened.id);
        return "moved";
    }
    if (!opened.ok) {
        state.helper = null;
        tell("play-status", HELPER_OPEN_FAIL, "error");
        showHelperButtons({ retry: true, using: true });
        promoteOpenInVlc();
        return "open";
    }
    state.helperSession = { base: helper.base, id: opened.id };
    const nativeHls = $("video").canPlayType("application/vnd.apple.mpegurl") !== "";
    const session = playStream($("video"), opened.url, { tries: helperTries(opened.url, nativeHls) });
    stopPlay = () => {
        session.stop();
        closeHelperSession();
    };
    const result = await session.result;
    if (state.playing !== channel || result.why === "stopped") return "moved";
    if (result.ok) {
        rememberHelperFirst(localStorage, state.current?.id, true);
        tell(
            "play-status",
            helper.outdated
                ? "Playing through Tuned Helper on this Mac. A newer Tuned Helper is available."
                : "Playing through Tuned Helper on this Mac.",
            "ok",
        );
        showHelperButtons({ get: helper.outdated, using: true });
        return "playing";
    }
    closeHelperSession();
    rememberHelperFirst(localStorage, state.current?.id, false);
    tell("play-status", HELPER_CODEC_FAIL, "error");
    showHelperButtons({ using: true });
    promoteOpenInVlc();
    return "codec";
}

// ---------- play ----------

async function play(channel) {
    if (!(await claimLease({ steal: true }))) return;
    startHeartbeat();
    stopPlay();
    stopPlay = () => {};
    state.playing = channel;
    $("video-wrap").classList.add("playing");
    $("empty-stage").hidden = true;
    $("playing-name").textContent = channel.name;
    $("playing-show").textContent = onNow(channel);
    $("stop").hidden = false;
    resetVlcButton();
    $("vlc").hidden = false;
    showHelperButtons({});
    tell("play-status", "Starting…", "ok");
    drawList();
    // This provider blocked direct play last time, so the helper goes first rather than four slow direct tries.
    const helperUsed = helperAllowed() && usesHelper(localStorage);
    let triedHelper = false;
    if (helperUsed && helperFirst(localStorage, state.current?.id)) {
        triedHelper = true;
        const why = await playThroughHelper(channel);
        if (why === "playing" || why === "moved") return;
        // Helper handed the stream over; this browser still can't play its codecs — direct won't help either.
        if (!afterHelper(why).tryDirect) return;
        if (state.playing !== channel) return;
        tell("play-status", "Starting…", "ok");
        resetVlcButton();
        $("vlc").hidden = false;
        showHelperButtons({});
    }
    const session = playStream($("video"), channel.url);
    stopPlay = session.stop;
    const result = await session.result;
    if (state.playing !== channel || result.why === "stopped") return;
    if (result.ok) {
        tell("play-status", "", "ok");
        if (helperUsed) rememberHelperFirst(localStorage, state.current?.id, false);
        return;
    }
    if (helperUsed && !triedHelper) {
        await playThroughHelper(channel);
        return;
    }
    if (triedHelper) {
        tell("play-status", HELPER_AND_DIRECT_FAIL, "error");
        showHelperButtons({ retry: true, using: true });
        promoteOpenInVlc();
        return;
    }
    if (helperAllowed() && !helperUsed) {
        tell("play-status", OFFER_HELPER, "error");
        showHelperButtons({ offer: true, get: true });
        promoteOpenInVlc();
        return;
    }
    tell("play-status", DIRECT_FAIL, "error");
    promoteOpenInVlc();
}

/**
 * Same hand-off as Channels and guide: copy the link, open VLC where it has a link of its own, and download a
 * one-channel playlist when the browser won't copy and VLC can't open.
 */
async function openVlc() {
    const channel = state.playing;
    if (!channel) return;
    const { vlc } = clickPlan(channel.url, platform, channel.name);
    const copying = copyText(channel.url);
    if (vlc) location.href = vlc;
    const copied = await copying;
    if (!vlc && !copied) downloadM3u(fileName(channel.name), m3uFor([channel]));
    const { text, tone } = clickMessage({ name: channel.name, vlc, copied });
    tell("play-status", text, tone);
}

// ---------- start ----------

function showGate(which) {
    for (const id of ["off", "signed-out", "need-premium", "signed-in"]) $(id).hidden = id !== which;
}

async function start() {
    const main = document.querySelector("main");
    if (!(await enabled())) {
        main.classList.remove("signed-in");
        finishLoading();
        return showGate("off");
    }

    const me = await getJson("/api/account/me");
    if (me.status === "signed out" || me.http === 401) {
        main.classList.remove("signed-in");
        finishLoading();
        return showGate("signed-out");
    }
    // Same account chrome as Channels and Check: left menu on a desktop once signed in.
    main.classList.add("signed-in");
    drawNav($("account-nav"), "watch");
    $("account-nav").hidden = false;
    if (!me.premium) {
        finishLoading();
        return showGate("need-premium");
    }

    const library = await getJson("/api/account/library");
    if (library.status === "signed out") {
        main.classList.remove("signed-in");
        finishLoading();
        return showGate("signed-out");
    }
    takeLibrary(library);
    try {
        state.favouritesOnly = localStorage.getItem(FAVOURITES_KEY) === "1";
    } catch {
        state.favouritesOnly = false;
    }
    const playlists = (library.playlists ?? []).filter((p) => p.kind === "xtream" || p.kind === "link" || p.kind === "file");
    state.playlists = playlists;
    if (!playlists.length) {
        showGate("signed-in");
        finishLoading();
        setChannelsLoading(false);
        tell("source", "No playlists in this account yet. Add one in the app or on Playlists and settings.", "error");
        return;
    }

    showGate("signed-in");
    finishLoading();
    browserId();
    const wanted = new URLSearchParams(location.search).get("playlist");
    const first = playlists.find((p) => p.id === wanted) ?? playlists[0];
    $("playlist").replaceChildren(...playlists.map((p) => new Option(p.name || p.detail || p.kind, p.id)));
    $("playlist").value = first.id;
    enhanceSelect($("playlist"));
    drawProfiles();
    $("fav-toggle").onclick = () => setFavouritesOnly(!state.favouritesOnly);
    $("keys-button").onclick = () => openShortcuts("watch");
    document.addEventListener("keydown", onKey);
    $("playlist").onchange = () => {
        const p = state.playlists.find((x) => x.id === $("playlist").value);
        if (p) openPlaylist(p);
    };
    $("search").oninput = () => {
        state.query = $("search").value;
        state.shown = PAGE;
        drawList();
    };
    $("list").onscroll = () => {
        const el = $("list");
        if (el.scrollTop + el.clientHeight > el.scrollHeight - 120 && state.shown < state.items.length) {
            state.shown += PAGE;
            drawList();
        }
    };
    $("stop").onclick = () => stop();
    $("vlc").onclick = () => openVlc();
    state.helperOn = platform === "mac" && (isPreviewHost(location.hostname) || (await flagOn("web_helper")));
    $("helper-get").href = HELPER_DOWNLOAD;
    $("helper-play").onclick = () => {
        const channel = state.playing;
        if (!channel) return;
        setUsesHelper(localStorage, true);
        state.helper = null;
        stopPlay();
        stopPlay = () => {};
        playThroughHelper(channel);
    };
    $("helper-off").onclick = () => {
        setUsesHelper(localStorage, false);
        state.helper = null;
        const channel = state.playing;
        if (channel) play(channel);
        else showHelperButtons({});
    };
    // Soft check: another browser may already hold the lease; don't steal until the person picks a channel.
    const lease = await getJson(`/api/account/watch?browserId=${encodeURIComponent(browserId())}`);
    if (lease.status === "ok" && lease.holder && !lease.yours) {
        tell("lease", "Another browser is watching on this account. Playing a channel here will take over.", "warn");
    }
    await openPlaylist(first);
}

start().catch((e) => {
    console.error("Watch didn't load:", e);
    finishLoading();
    tell("status", "Watch didn't load. That's usually a dropped connection.", "error");
    const again = document.createElement("button");
    again.type = "button";
    again.className = "quiet try-again";
    again.textContent = "Try again";
    again.onclick = () => location.reload();
    $("status").after(again);
    again.focus();
});
