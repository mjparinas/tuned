// Movies and Shows from the app's SharedCatalog copy on Channels and guide (docs/decisions/web.md › website cinema).
// Pure helpers, tested in devices/lib/catalog-ui.test.mjs. No stream relay: the page opens VLC / copies links.
import { channelId, fillLogin, titleMatches } from "./core.mjs";

export { titleMatches };

const enc = (s) => encodeURIComponent(String(s ?? ""));

const BACK_UP =
    "Open this playlist in the latest Tuned app, signed in to this account, then tap Settings › Playlists and account › Back up now. Its movies and shows show up here a minute later.";

/**
 * What the page says when the account holds no VOD catalog for a playlist, mirroring [noCopyText] for live channels.
 */
export function noCatalogText(missing) {
    switch (missing) {
        case "empty":
            return {
                title: "No movies or shows in this playlist's backup",
                why: "Your Tuned app saved this playlist, but with no movies or shows this page can show.",
                fix: `Refresh the playlist in Tuned first. ${BACK_UP}`,
            };
        case "too many":
            return {
                title: "Your backed-up movies and shows couldn't be fetched just now",
                why: "Too many playlists were opened this hour.",
                fix: "Try again later.",
            };
        case "error":
            return {
                title: "Your backed-up movies and shows couldn't be read",
                why: "Tuned's server didn't answer this time.",
                fix: "Reload the page in a moment.",
            };
        default:
            return {
                title: "No movies or shows backed up for this playlist yet",
                why: "Your Tuned app saves the movies and show cards of the playlist it's playing to your account when it backs up, about once an hour, and it hasn't saved this one yet. Only the playlist in use on a device is saved.",
                fix: BACK_UP,
            };
    }
}

/**
 * Sort movies/shows: `az` | `year` | `rating` | `newest`. Ties and missing values keep playlist order (index).
 */
export function sortTitles(list, order) {
    const rows = list.map((t, i) => ({ t, i }));
    const cmp = (a, b, prefer) => {
        if (prefer !== 0) return prefer;
        return a.i - b.i;
    };
    rows.sort((a, b) => {
        const x = a.t;
        const y = b.t;
        switch (order) {
            case "az":
                return cmp(a, b, String(x.name ?? "").localeCompare(String(y.name ?? ""), "en-CA", { sensitivity: "base" }));
            case "year": {
                const xv = x.year > 0 ? x.year : 0;
                const yv = y.year > 0 ? y.year : 0;
                if (!xv && !yv) return cmp(a, b, 0);
                if (!xv) return 1;
                if (!yv) return -1;
                return cmp(a, b, yv - xv);
            }
            case "rating": {
                const xv = x.rating > 0 ? x.rating : 0;
                const yv = y.rating > 0 ? y.rating : 0;
                if (!xv && !yv) return cmp(a, b, 0);
                if (!xv) return 1;
                if (!yv) return -1;
                return cmp(a, b, yv - xv);
            }
            case "newest": {
                const xv = x.added > 0 ? x.added : 0;
                const yv = y.added > 0 ? y.added : 0;
                if (!xv && !yv) return cmp(a, b, 0);
                if (!xv) return 1;
                if (!yv) return -1;
                return cmp(a, b, yv - xv);
            }
            default:
                return a.i - b.i;
        }
    });
    return rows.map((r) => r.t);
}

/** Narrow movies/shows by category, typed query and Favourites (titles marked `favourite`). */
export function filterTitles(list, { group = "", query = "", favourites = false } = {}) {
    return list.filter((t) => {
        if (favourites && !t.favourite) return false;
        if (group && !String(query ?? "").trim() && t.group !== group) return false;
        if (!titleMatches(query, t.name)) return false;
        return true;
    });
}

/** Categories with how many titles each has, for the category dropdown. */
export function groupsOf(titles) {
    const counts = new Map();
    for (const t of titles) counts.set(t.group, (counts.get(t.group) ?? 0) + 1);
    return [...counts].map(([name, count]) => ({ name, count }));
}

function num(v) {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : 0;
}

function movieFromRow(row, login) {
    if (!Array.isArray(row) || row.length < 4) return null;
    const [name, group, logo, link, region, adult, id, year, added, rating] = row;
    if (adult === 1) return null;
    const url = fillLogin(link, login);
    if (!url) return null;
    return {
        kind: "movie",
        id: channelId(id),
        name: String(name ?? "").trim() || "Movie",
        group: String(group ?? ""),
        logo: String(logo ?? ""),
        url,
        region: typeof region === "string" ? region.toUpperCase() : "",
        year: num(year) || 0,
        added: num(added) || 0,
        rating: num(rating) || 0,
    };
}

function showFromRow(row) {
    if (!Array.isArray(row) || row.length < 3) return null;
    const [name, group, cover, region, adult, id, year, added, rating, episodeHint, series] = row;
    if (adult === 1) return null;
    const seriesUrl = typeof series === "string" && series.trim() ? series.trim() : "";
    return {
        kind: "show",
        id: channelId(id),
        name: String(name ?? "").trim() || "Show",
        group: String(group ?? ""),
        logo: String(cover ?? ""),
        region: typeof region === "string" ? region.toUpperCase() : "",
        year: num(year) || 0,
        added: num(added) || 0,
        rating: num(rating) || 0,
        episodeHint: num(episodeHint) || 0,
        series: seriesUrl,
    };
}

/**
 * The app's catalog copy (core CatalogShare JSON) as `{ movies, shows, savedAt }`. Adult titles skipped; movie
 * links get the playlist login; ids stay whole strings. Null when it isn't a catalog.
 */
export function fromCatalogCopy(copy, login) {
    if (copy?.v !== 1 || !Array.isArray(copy.movies) || !Array.isArray(copy.shows)) return null;
    const movies = [];
    for (const row of copy.movies) {
        const m = movieFromRow(row, login);
        if (m) movies.push(m);
    }
    const shows = [];
    for (const row of copy.shows) {
        const s = showFromRow(row);
        if (s) shows.push(s);
    }
    return {
        movies,
        shows,
        savedAt: typeof copy.savedAt === "number" ? copy.savedAt : Number(copy.savedAt) || 0,
    };
}

/** Xtream `get_series_info` URL for one show. */
export function xtreamSeriesInfoUrl(base, user, pass, seriesId) {
    const root = String(base ?? "").replace(/\/+$/, "");
    return `${root}/player_api.php?username=${enc(user)}&password=${enc(pass)}&action=get_series_info&series_id=${enc(seriesId)}`;
}

/** Default episode stream link builder: `$base/series/$user/$pass/$id.$ext`. */
export function xtreamEpisodeUrl(base, user, pass, id, ext = "mp4") {
    const root = String(base ?? "").replace(/\/+$/, "");
    const e = String(ext || "mp4").replace(/^\.+/, "") || "mp4";
    return `${root}/series/${enc(user)}/${enc(pass)}/${id}.${e}`;
}

/** A whole panel number (`2`, `"2.0"`). Null when it isn't one. `0` stays 0. */
function seriesWhole(value) {
    if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
    if (typeof value !== "string" || !value.trim()) return null;
    const n = Number(value.trim());
    return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** Season from the row, or the `episodes` object key when the row leaves it out. Season 0 is specials. */
function seriesSeason(field, groupKey) {
    const fromField = seriesWhole(field);
    if (fromField != null && fromField >= 0) return fromField;
    const fromKey = seriesWhole(groupKey);
    if (fromKey != null && fromKey >= 0) return fromKey;
    return 1;
}

/**
 * Seasons from `get_series_info` JSON. `buildUrl(id, ext)` builds each episode's stream link (defaults need base/user/pass).
 * Returns `[{ season, episodes: [{ id, number, title, url }] }]` sorted by season then episode.
 */
export function parseSeriesInfo(json, buildUrl) {
    const seasonsRaw = json?.episodes;
    const groups = Array.isArray(seasonsRaw)
        ? [[null, seasonsRaw]]
        : seasonsRaw && typeof seasonsRaw === "object"
          ? Object.entries(seasonsRaw).filter(([, list]) => Array.isArray(list))
          : [];
    const bySeason = new Map();
    for (const [key, list] of groups) {
        for (const e of list) {
            const id = e?.id != null ? String(e.id) : "";
            if (!id) continue;
            const season = seriesSeason(e.season, key);
            const episode = seriesWhole(e.episode_num);
            const number = episode != null && episode > 0 ? episode : 1;
            const title = String(e.title ?? "").trim() || `Episode ${number}`;
            const ext = String(e.container_extension ?? "mp4").replace(/^\.+/, "") || "mp4";
            const url = typeof buildUrl === "function" ? buildUrl(id, ext) : "";
            if (!url) continue;
            if (!bySeason.has(season)) bySeason.set(season, []);
            bySeason.get(season).push({ id, number, title, url });
        }
    }
    return [...bySeason.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([season, episodes]) => ({
            season,
            episodes: episodes.sort((a, b) => a.number - b.number),
        }));
}
