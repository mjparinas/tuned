// Movies, Shows and Search on Channels and guide (docs/decisions/web.md › website cinema). Drawn beside Live TV
// so channels.js stays the Live guide; this module owns poster grids, the cinema detail dialog and cross-search.
import { enhanceSelect } from "/select.js";
import {
    filterTitles,
    fromCatalogCopy,
    groupsOf,
    noCatalogText,
    parseSeriesInfo,
    sortTitles,
    titleMatches,
    xtreamEpisodeUrl,
    xtreamSeriesInfoUrl,
} from "/account/channels/catalog.mjs";
import { ago, clickPlan, fileName, logoSrc, m3uFor, parseWholeIds } from "/account/channels/core.mjs";
import { favouriteIds, initialOf, logo, profileOf, saveFavourite, starButton, withFavourite } from "/account/channels/channel-ui.mjs";

const PAGE = 60;
const SORTS = [
    { value: "playlist", label: "Playlist order" },
    { value: "newest", label: "Recently added" },
    { value: "year", label: "Newest" },
    { value: "rating", label: "Top rated" },
    { value: "az", label: "A to Z" },
];

/**
 * Wires Movies / Shows / Search tabs. `deps` hands in Live TV's openStream, toast and Xtream probe helpers so
 * cinema never duplicates VLC / CORS logic.
 */
export function wireCinema(deps) {
    const { $, getState, setProfiles, takeLibrary, openStream, download, copyText, toast, tell, probe, candidates, parseServer } = deps;

    const state = {
        tab: "live",
        movies: [],
        shows: [],
        savedAt: 0,
        by: "",
        missing: null,
        login: null,
        movieFilters: { group: "", query: "", favourites: false, sort: "playlist" },
        showFilters: { group: "", query: "", favourites: false, sort: "playlist" },
        searchQuery: "",
        shownMovies: PAGE,
        shownShows: PAGE,
        meta: new Map(),
        loadId: 0,
    };

    function filtersFor(kind) {
        return kind === "shows" ? state.showFilters : state.movieFilters;
    }

    function setFilter(kind, change) {
        if (kind === "shows") state.showFilters = { ...state.showFilters, ...change };
        else state.movieFilters = { ...state.movieFilters, ...change };
        if (kind === "shows") state.shownShows = PAGE;
        else state.shownMovies = PAGE;
        drawCinema();
    }

    function withFav(list) {
        const favs = favouriteIds(profileOf(getState().profiles, getState().profileId));
        return list.map((t) => ({ ...t, favourite: Boolean(t.id && favs.has(t.id)) }));
    }

    function visible(kind) {
        const raw = kind === "shows" ? state.shows : state.movies;
        const f = filtersFor(kind);
        const filtered = filterTitles(withFav(raw), f);
        return f.sort === "playlist" ? filtered : sortTitles(filtered, f.sort);
    }

    function posterEl(t, size = "") {
        const box = document.createElement("span");
        box.className = `cinema-poster ${size}`.trim();
        box.setAttribute("aria-hidden", "true");
        box.textContent = initialOf(t.name);
        const src = logoSrc(t.logo) || (t.metaPoster ? logoSrc(t.metaPoster) : "");
        if (src) {
            const img = document.createElement("img");
            img.alt = "";
            img.loading = "lazy";
            img.decoding = "async";
            img.referrerPolicy = "no-referrer";
            img.src = src;
            img.onerror = () => img.remove();
            box.append(img);
        }
        const rating = t.metaRating || t.rating;
        if (rating > 0) {
            const badge = document.createElement("span");
            badge.className = "cinema-rating";
            badge.textContent = Number(rating).toFixed(1);
            box.append(badge);
        }
        return box;
    }

    function card(t) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cinema-card";
        btn.setAttribute("aria-label", t.name);
        const name = document.createElement("span");
        name.className = "cinema-card-name";
        name.textContent = t.name;
        const meta = document.createElement("span");
        meta.className = "cinema-card-meta";
        const bits = [t.year > 0 ? String(t.year) : "", t.kind === "show" && t.episodeHint ? `${t.episodeHint} episodes` : ""].filter(
            Boolean,
        );
        meta.textContent = bits.join(" · ");
        btn.append(posterEl(t), name);
        if (bits.length) btn.append(meta);
        btn.onclick = () => openDetail(t);
        return btn;
    }

    function drawGroups(kind) {
        const list = kind === "shows" ? state.shows : state.movies;
        const select = $(kind === "shows" ? "cinema-show-group" : "cinema-movie-group");
        if (!select) return;
        const groups = groupsOf(list).filter((g) => g.name);
        const f = filtersFor(kind);
        select.replaceChildren(
            new Option("All categories", ""),
            ...groups.map((g) => new Option(`${g.name} (${g.count.toLocaleString("en-CA")})`, g.name)),
        );
        select.disabled = groups.length === 0;
        select.value = groups.some((g) => g.name === f.group) ? f.group : "";
        if (!select.value) f.group = "";
    }

    function drawGrid(kind) {
        const items = visible(kind);
        const shown = kind === "shows" ? state.shownShows : state.shownMovies;
        const grid = $(kind === "shows" ? "shows-grid" : "movies-grid");
        const count = $(kind === "shows" ? "cinema-show-count" : "cinema-movie-count");
        const none = $(kind === "shows" ? "shows-none" : "movies-none");
        const more = $(kind === "shows" ? "shows-more" : "movies-more");
        const total = kind === "shows" ? state.shows.length : state.movies.length;
        const n = items.length;
        if (count) {
            count.textContent =
                n === total
                    ? `${total.toLocaleString("en-CA")} ${kind === "shows" ? (total === 1 ? "show" : "shows") : total === 1 ? "movie" : "movies"}`
                    : `${n.toLocaleString("en-CA")} of ${total.toLocaleString("en-CA")}`;
        }
        if (grid) grid.replaceChildren(...items.slice(0, shown).map(card));
        if (none) {
            none.hidden = n > 0 || state.missing != null;
            none.textContent =
                filtersFor(kind).favourites && !withFav(kind === "shows" ? state.shows : state.movies).some((t) => t.favourite)
                    ? "No favourites yet. Open a title and press the star to add it."
                    : `No ${kind === "shows" ? "shows" : "movies"} match these filters.`;
        }
        if (more) more.hidden = n <= shown;
        const fav = $(kind === "shows" ? "cinema-show-fav" : "cinema-movie-fav");
        if (fav) {
            const can = (kind === "shows" ? state.shows : state.movies).some((t) => t.id);
            fav.hidden = !can;
            fav.setAttribute("aria-pressed", String(Boolean(filtersFor(kind).favourites)));
        }
    }

    function drawSearch() {
        const q = state.searchQuery.trim();
        const box = $("search-hits");
        const line = $("search-count");
        if (!box) return;
        if (!q) {
            box.replaceChildren();
            if (line) line.textContent = "Type to search live channels, movies and shows.";
            return;
        }
        const { channels } = getState();
        const hits = [];
        for (const c of channels ?? []) {
            if (titleMatches(q, c.name)) hits.push({ kind: "live", item: c });
        }
        for (const m of withFav(state.movies)) {
            if (titleMatches(q, m.name)) hits.push({ kind: "movie", item: m });
        }
        for (const s of withFav(state.shows)) {
            if (titleMatches(q, s.name)) hits.push({ kind: "show", item: s });
        }
        if (line) {
            line.textContent = hits.length
                ? `${hits.length.toLocaleString("en-CA")} ${hits.length === 1 ? "match" : "matches"}`
                : "No matches.";
        }
        box.replaceChildren(
            ...hits.slice(0, 100).map(({ kind, item }) => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "search-hit";
                const kindLine = document.createElement("span");
                kindLine.className = "search-hit-kind";
                kindLine.textContent = kind === "live" ? "Live TV" : kind === "movie" ? "Movie" : "Show";
                const text = document.createElement("span");
                text.className = "channel-text";
                const name = document.createElement("span");
                name.className = "channel-name";
                name.textContent = item.name;
                text.append(name, kindLine);
                if (kind === "live") btn.append(logo(item, "small"), text);
                else btn.append(posterEl(item, "small"), text);
                btn.onclick = () => {
                    if (kind === "live") openStream(item);
                    else openDetail(item);
                };
                return btn;
            }),
        );
    }

    function catalogSourceLine() {
        const line = $("catalog-source");
        if (!line) return;
        if (state.missing) {
            const t = noCatalogText(state.missing);
            line.textContent = `${t.title}. ${t.fix}`;
            line.dataset.tone = "error";
            return;
        }
        if (!state.movies.length && !state.shows.length) {
            line.textContent = "";
            return;
        }
        const from = state.by ? `your Tuned app on ${state.by}` : "your Tuned app";
        const when = state.savedAt ? `, ${ago(state.savedAt)}` : "";
        line.textContent = `Movies and shows from ${from}${when}.`;
        line.dataset.tone = "ok";
    }

    function drawCinema() {
        catalogSourceLine();
        const empty = !state.movies.length && !state.shows.length;
        $("cinema-empty")?.toggleAttribute("hidden", !empty || state.tab === "live" || state.tab === "search");
        if (state.missing && empty && $("cinema-empty")) {
            const t = noCatalogText(state.missing);
            $("cinema-empty-title").textContent = t.title;
            $("cinema-empty-why").textContent = t.why;
            $("cinema-empty-fix").textContent = t.fix;
        }
        drawGroups("movies");
        drawGroups("shows");
        drawGrid("movies");
        drawGrid("shows");
        if (state.tab === "search") drawSearch();
        $("movies-loading")?.setAttribute("hidden", "");
        $("shows-loading")?.setAttribute("hidden", "");
    }

    function setTab(tab) {
        state.tab = tab;
        for (const btn of document.querySelectorAll("#browse-tabs [role='tab']")) {
            const on = btn.dataset.tab === tab;
            btn.setAttribute("aria-selected", String(on));
            btn.tabIndex = on ? 0 : -1;
        }
        $("live-panel").hidden = tab !== "live";
        $("movies-panel").hidden = tab !== "movies";
        $("shows-panel").hidden = tab !== "shows";
        $("search-panel").hidden = tab !== "search";
        $("channels-title").textContent = tab === "movies" ? "Movies" : tab === "shows" ? "Shows" : tab === "search" ? "Search" : "Live TV";
        if (tab === "movies" || tab === "shows") drawCinema();
        if (tab === "search") drawSearch();
    }

    async function lookupMeta(titles) {
        const keys = [];
        for (const t of titles) {
            const key = `${t.kind === "show" ? "tv" : "movie"}|${t.name}`;
            if (!state.meta.has(key)) keys.push(key);
        }
        if (!keys.length) return;
        try {
            const res = await fetch("/api/metadata/lookup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ keys: keys.slice(0, 200) }),
            });
            const body = await res.json().catch(() => ({}));
            if (body.status !== "ok" || !Array.isArray(body.rows)) return;
            for (const row of body.rows) {
                if (!row?.key) continue;
                state.meta.set(row.key, row);
            }
        } catch {
            // Shared cache is best-effort; the catalog still has year and rating.
        }
    }

    function enrich(t) {
        const key = `${t.kind === "show" ? "tv" : "movie"}|${t.name}`;
        const row = state.meta.get(key);
        if (!row?.found && !row?.payload?.found) return t;
        const p = row.payload ?? row;
        return {
            ...t,
            metaPoster: p.poster || "",
            metaBackdrop: p.backdrop || "",
            metaOverview: p.overview || "",
            metaRating: p.rating || 0,
            metaYear: p.year || "",
            metaTitle: p.title || t.name,
        };
    }

    async function toggleFavourite(t) {
        if (!t?.id) {
            toast("Update Tuned on a device and open this playlist so favourites work here.", "error");
            return;
        }
        const st = getState();
        const profile = profileOf(st.profiles, st.profileId);
        const on = !favouriteIds(profile).has(t.id);
        const before = st.profiles;
        setProfiles(withFavourite(st.profiles, st.profileId, t.id, on));
        drawCinema();
        const saved = await saveFavourite({ profileId: profile?.id, itemId: t.id, on });
        if (!saved.ok) {
            setProfiles(before);
            drawCinema();
            toast(saved.text, "error");
            return;
        }
        takeLibrary(saved.library);
        drawCinema();
        toast(on ? `${t.name} added to favourites.` : `${t.name} removed from favourites.`, "ok");
    }

    async function fetchSeasons(show) {
        const series = show.series || "";
        const login = state.login;
        if (!series.startsWith("xtream-series:") || login?.kind !== "xtream") {
            return {
                seasons: [],
                note: show.episodeHint
                    ? `About ${show.episodeHint.toLocaleString("en-CA")} episodes in Tuned. Open this show in the Tuned app, or ask your provider, to play an episode — this page can't list them without an Xtream series link.`
                    : "Open this show in the Tuned app to see its seasons. This page only lists episodes when the app shared an Xtream series stand-in and your provider allows the browser to read it.",
            };
        }
        const seriesId = series.slice("xtream-series:".length);
        const bases = candidates(login.server);
        // Episode links use the address as saved (VLC has no https-page rule), like Live TV.
        const playBase = parseServer?.(login.server)?.base ?? bases[0];
        if (!bases.length || !playBase) return { seasons: [], note: "This playlist's Xtream address couldn't be read." };
        for (const base of bases) {
            const url = xtreamSeriesInfoUrl(base, login.username, login.password, seriesId);
            const got = await probe(url);
            if (got.how !== "ok") continue;
            try {
                const json = await got.res.json();
                const seasons = parseSeriesInfo(json, (id, ext) => xtreamEpisodeUrl(playBase, login.username, login.password, id, ext));
                if (seasons.length) return { seasons, note: "" };
            } catch {
                // Try the next candidate.
            }
        }
        return {
            seasons: [],
            note: show.episodeHint
                ? `About ${show.episodeHint.toLocaleString("en-CA")} episodes in Tuned. Your provider didn't let this browser read the season list (often no CORS) — open the show in Tuned or use VLC from the app.`
                : "Your provider didn't let this browser read the season list. Open the show in the Tuned app instead.",
        };
    }

    async function openDetail(raw) {
        let t = enrich(raw);
        await lookupMeta([t]);
        t = enrich(t);
        const dialog = $("cinema");
        $("cinema-hero").replaceChildren();
        if (t.metaBackdrop) {
            const img = document.createElement("img");
            img.alt = "";
            img.referrerPolicy = "no-referrer";
            img.src = logoSrc(t.metaBackdrop) || t.metaBackdrop;
            $("cinema-hero").append(img);
        }
        $("cinema-poster").replaceChildren(posterEl(t));
        $("cinema-name").textContent = t.metaTitle || t.name;
        const year = t.metaYear || (t.year > 0 ? String(t.year) : "");
        const rating = t.metaRating || t.rating;
        $("cinema-meta").textContent = [year, rating > 0 ? `★ ${Number(rating).toFixed(1)}` : "", t.group].filter(Boolean).join(" · ");
        $("cinema-overview").textContent = t.metaOverview || "";
        $("cinema-overview").hidden = !t.metaOverview;
        tell("cinema-message", "", "ok");

        const actions = $("cinema-actions");
        actions.replaceChildren();
        if (t.kind === "movie" && t.url) {
            const plan = clickPlan(t.url, getState().platform, t.name, getState().click);
            const open = document.createElement("button");
            open.type = "button";
            open.textContent = plan.vlc ? `Open ${t.name} in VLC` : `Copy ${t.name}'s link`;
            open.onclick = () => openStream({ name: t.name, url: t.url });
            const file = document.createElement("button");
            file.type = "button";
            file.className = "quiet";
            file.textContent = "Playlist file";
            file.onclick = () => download(fileName(t.name), m3uFor([{ name: t.name, url: t.url }]));
            const link = document.createElement("button");
            link.type = "button";
            link.className = "quiet";
            link.textContent = "Copy link";
            link.onclick = async () => {
                const ok = await copyText(t.url);
                const message = ok
                    ? `${t.name}'s link copied. Paste it into VLC (Media › Open Network Stream) or any player.`
                    : "This browser didn't allow copying. Use the playlist file instead.";
                tell("cinema-message", message, ok ? "ok" : "error");
                toast(message, ok ? "ok" : "error");
            };
            actions.append(open, file, link);
        }
        if (t.id) {
            const fav = starButton(t, Boolean(t.favourite), () => toggleFavourite(t));
            actions.append(fav);
        }

        const seasonsBox = $("cinema-seasons");
        seasonsBox.replaceChildren();
        if (t.kind === "show") {
            const loading = document.createElement("p");
            loading.className = "small cinema-note";
            loading.textContent = "Loading seasons…";
            seasonsBox.append(loading);
            dialog.showModal();
            const { seasons, note } = await fetchSeasons(t);
            seasonsBox.replaceChildren();
            if (note) {
                const p = document.createElement("p");
                p.className = "small cinema-note";
                p.textContent = note;
                seasonsBox.append(p);
            }
            for (const season of seasons) {
                const block = document.createElement("div");
                block.className = "cinema-season";
                const h = document.createElement("h3");
                h.textContent = `Season ${season.season}`;
                const ul = document.createElement("ul");
                ul.className = "cinema-episodes";
                for (const ep of season.episodes) {
                    const li = document.createElement("li");
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "quiet";
                    btn.textContent = `${ep.number}. ${ep.title}`;
                    btn.onclick = () => openStream({ name: `${t.name} · ${ep.title}`, url: ep.url });
                    li.append(btn);
                    ul.append(li);
                }
                block.append(h, ul);
                seasonsBox.append(block);
            }
        } else {
            dialog.showModal();
        }
        actions.querySelector("button")?.focus();
    }

    async function gunzipBase64(b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        if (typeof DecompressionStream === "undefined") throw new Error("no gzip");
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        return parseWholeIds(await new Response(stream).text());
    }

    async function fetchPart(playlistId, part) {
        const res = await fetch(`/api/account/catalog?playlist=${encodeURIComponent(playlistId)}&part=${part}`, {
            cache: "no-store",
            credentials: "same-origin",
        });
        if (!res.ok) {
            const status = (await res.json().catch(() => null))?.status;
            return { missing: res.status === 404 && status === "none" ? "none" : status === "too many" ? "too many" : "error" };
        }
        return {
            body: parseWholeIds(await res.text()),
            by: decodeURIComponent(res.headers.get("x-saved-by") ?? ""),
            savedAt: Number(res.headers.get("x-saved-at") ?? 0) || 0,
        };
    }

    /** Loads the VOD catalog for a playlist (all, or sharded movies+shows). */
    async function loadCatalog(playlistId, login) {
        const id = ++state.loadId;
        state.login = login?.status === "ok" ? login : null;
        state.movies = [];
        state.shows = [];
        state.missing = null;
        state.by = "";
        state.savedAt = 0;
        $("movies-loading")?.removeAttribute("hidden");
        $("shows-loading")?.removeAttribute("hidden");
        try {
            let got = await fetchPart(playlistId, "all");
            if (id !== state.loadId) return;
            if (got.missing === "none") {
                const star = await fetch(`/api/account/catalog?playlist=${encodeURIComponent(playlistId)}&part=*`, {
                    cache: "no-store",
                    credentials: "same-origin",
                });
                if (id !== state.loadId) return;
                if (star.ok) {
                    const body = await star.json();
                    const movies = [];
                    const shows = [];
                    let savedAt = 0;
                    let by = "";
                    for (const part of body.parts ?? []) {
                        try {
                            const copy = fromCatalogCopy(await gunzipBase64(part.data), state.login);
                            if (!copy) continue;
                            movies.push(...copy.movies);
                            shows.push(...copy.shows);
                            savedAt = Math.max(savedAt, Number(part.savedAt) || copy.savedAt || 0);
                            by = part.device || by;
                        } catch {
                            // Skip a bad part.
                        }
                    }
                    if (movies.length || shows.length) {
                        state.movies = movies;
                        state.shows = shows;
                        state.savedAt = savedAt;
                        state.by = by;
                        await lookupMeta([...movies.slice(0, 40), ...shows.slice(0, 40)]);
                        drawCinema();
                        return;
                    }
                }
                state.missing = "none";
                drawCinema();
                return;
            }
            if (got.missing) {
                state.missing = got.missing;
                drawCinema();
                return;
            }
            const parsed = fromCatalogCopy(got.body, state.login);
            if (!parsed || (!parsed.movies.length && !parsed.shows.length)) {
                state.missing = parsed ? "empty" : "none";
                drawCinema();
                return;
            }
            state.movies = parsed.movies;
            state.shows = parsed.shows;
            state.savedAt = got.savedAt || parsed.savedAt;
            state.by = got.by;
            await lookupMeta([...parsed.movies.slice(0, 40), ...parsed.shows.slice(0, 40)]);
            if (id !== state.loadId) return;
            drawCinema();
        } catch {
            if (id !== state.loadId) return;
            state.missing = "error";
            drawCinema();
        }
    }

    function reset() {
        state.loadId++;
        state.movies = [];
        state.shows = [];
        state.missing = null;
        state.login = null;
        state.meta.clear();
        state.shownMovies = PAGE;
        state.shownShows = PAGE;
        drawCinema();
    }

    // ---------- wire controls ----------

    for (const btn of document.querySelectorAll("#browse-tabs [role='tab']")) {
        btn.onclick = () => setTab(btn.dataset.tab);
    }
    $("cinema-movie-search").oninput = () => {
        clearTimeout($("cinema-movie-search")._t);
        $("cinema-movie-search")._t = setTimeout(() => setFilter("movies", { query: $("cinema-movie-search").value }), 150);
    };
    $("cinema-show-search").oninput = () => {
        clearTimeout($("cinema-show-search")._t);
        $("cinema-show-search")._t = setTimeout(() => setFilter("shows", { query: $("cinema-show-search").value }), 150);
    };
    $("search-all").oninput = () => {
        clearTimeout($("search-all")._t);
        $("search-all")._t = setTimeout(() => {
            state.searchQuery = $("search-all").value;
            drawSearch();
        }, 150);
    };
    $("cinema-movie-group").onchange = () => setFilter("movies", { group: $("cinema-movie-group").value });
    $("cinema-show-group").onchange = () => setFilter("shows", { group: $("cinema-show-group").value });
    $("cinema-movie-sort").replaceChildren(...SORTS.map((s) => new Option(s.label, s.value)));
    $("cinema-show-sort").replaceChildren(...SORTS.map((s) => new Option(s.label, s.value)));
    $("cinema-movie-sort").onchange = () => setFilter("movies", { sort: $("cinema-movie-sort").value });
    $("cinema-show-sort").onchange = () => setFilter("shows", { sort: $("cinema-show-sort").value });
    enhanceSelect($("cinema-movie-group"));
    enhanceSelect($("cinema-show-group"));
    enhanceSelect($("cinema-movie-sort"));
    enhanceSelect($("cinema-show-sort"));
    $("cinema-movie-fav").onclick = () => setFilter("movies", { favourites: !state.movieFilters.favourites });
    $("cinema-show-fav").onclick = () => setFilter("shows", { favourites: !state.showFilters.favourites });
    $("movies-more").onclick = () => {
        state.shownMovies += PAGE;
        drawGrid("movies");
    };
    $("shows-more").onclick = () => {
        state.shownShows += PAGE;
        drawGrid("shows");
    };

    setTab("live");

    return {
        loadCatalog,
        reset,
        redraw: drawCinema,
        setTab,
        get tab() {
            return state.tab;
        },
    };
}
