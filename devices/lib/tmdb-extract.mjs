// One-pass extraction of the shared metadata fields from TMDB search / details and MDBList ratings
// (docs/decisions/player.md). Pure functions — no network.
import { MAX_CAST } from "./tmdb-cache.mjs";
import { mdblistScores } from "./mdblist-scores.mjs";
import { backdropUrl, posterUrl, profileUrl } from "./tmdb-query.mjs";

const MIN_VOTES = 50;
const LOGOS = "https://image.tmdb.org/t/p/w500";

/**
 * Builds the shared cache payload from one search hit, optional details body, and optional MDBList ratings.
 * Callers hit each API at most once and pass the JSON here.
 *
 * @param {{ hit: object, details?: object | null, ratings?: object[] | null, tv: boolean, fetchedAt: number, askedScores: boolean }} args
 */
export function extractPayload({ hit, details = null, ratings = null, tv, fetchedAt, askedScores }) {
    const title = (tv ? hit.name : hit.title) || hit.name || hit.title || "";
    const date = tv ? hit.first_air_date : hit.release_date;
    const year = typeof date === "string" && /^\d{4}/.test(date) ? date.slice(0, 4) : null;
    const votes = typeof hit.vote_count === "number" ? hit.vote_count : 0;
    const rating = typeof hit.vote_average === "number" && hit.vote_average > 0 && votes >= MIN_VOTES ? hit.vote_average : null;
    const genreIds = mergeGenreIds(hit.genre_ids, details?.genres);
    const genres = (details?.genres ?? [])
        .map((g) => (typeof g?.name === "string" ? g.name.trim() : ""))
        .filter(Boolean)
        .slice(0, 32);
    const cast = extractCast(details?.credits?.cast);
    const runtimeMinutes = details ? (tv ? details.episode_run_time?.[0] : details.runtime) : null;
    const runtime = formatRuntime(runtimeMinutes);
    const trailer = extractTrailer(details?.videos?.results);
    const logo = extractLogo(details?.images?.logos);
    const certification = extractCertification(details, tv);
    const scores = ratings ? mdblistScores(ratings) : emptyScores();
    return {
        found: true,
        tmdbId: Math.floor(hit.id),
        title: String(title),
        year,
        overview: typeof hit.overview === "string" && hit.overview.trim() ? hit.overview.trim() : null,
        rating,
        poster: posterUrl(hit.poster_path),
        backdrop: backdropUrl(hit.backdrop_path),
        genres,
        genreIds,
        cast,
        runtime,
        trailer,
        logo,
        certification,
        tomatoMeter: scores.tomatoMeter,
        popcornMeter: scores.popcornMeter,
        imdbRating: scores.imdbRating,
        imdbVotes: scores.imdbVotes,
        scoresFetchedAt: askedScores ? fetchedAt : null,
    };
}

/** Whether a found shared row already has the details-page fields (cast at minimum). */
export function hasDetails(row) {
    if (!row?.found) return false;
    return Array.isArray(row.cast) && row.cast.length > 0;
}

/** Whether scores were asked (even if every score is null). */
export function hasAskedScores(row) {
    return row?.scoresFetchedAt != null;
}

export function emptyScores() {
    return { tomatoMeter: null, popcornMeter: null, imdbRating: null, imdbVotes: null };
}

function extractCast(list) {
    const out = [];
    for (const c of list ?? []) {
        if (!c?.name || typeof c.name !== "string") continue;
        out.push({
            name: String(c.name).slice(0, 128),
            character: typeof c.character === "string" && c.character.trim() ? c.character.trim().slice(0, 128) : null,
            photo: profileUrl(c.profile_path),
            id: typeof c.id === "number" && c.id > 0 ? Math.floor(c.id) : null,
        });
        if (out.length >= MAX_CAST) break;
    }
    return out;
}

function extractTrailer(videos) {
    const list = Array.isArray(videos) ? videos : [];
    const youtube = list.filter((v) => String(v?.site ?? "").toLowerCase() === "youtube" && v?.key);
    const pick =
        youtube.find((v) => String(v.type ?? "").toLowerCase() === "trailer" && v.official) ||
        youtube.find((v) => String(v.type ?? "").toLowerCase() === "trailer") ||
        youtube[0];
    return pick?.key && typeof pick.key === "string" ? pick.key : null;
}

function extractLogo(logos) {
    const usable = (Array.isArray(logos) ? logos : []).filter(
        (l) =>
            typeof l?.file_path === "string" &&
            l.file_path.toLowerCase().endsWith(".png") &&
            typeof l.aspect_ratio === "number" &&
            l.aspect_ratio > 0,
    );
    const tiers = [
        (l) => (l.iso_639_1 ?? "").toLowerCase() === "en",
        (l) => !l.iso_639_1 || l.iso_639_1 === "xx" || l.iso_639_1 === "null",
    ];
    for (const tier of tiers) {
        const pick = usable.filter(tier).sort((a, b) => {
            const aOk = a.aspect_ratio >= 1 && a.aspect_ratio <= 10 ? 1 : 0;
            const bOk = b.aspect_ratio >= 1 && b.aspect_ratio <= 10 ? 1 : 0;
            if (aOk !== bOk) return bOk - aOk;
            return (b.vote_average ?? 0) - (a.vote_average ?? 0);
        })[0];
        if (pick) return LOGOS + pick.file_path;
    }
    return null;
}

function extractCertification(details, tv) {
    if (!details) return null;
    if (tv) {
        const results = details.content_ratings?.results ?? [];
        for (const cc of ["US", "CA", "GB", "AU"]) {
            const hit = results.find((r) => r?.iso_3166_1 === cc && String(r.rating ?? "").trim());
            if (hit) return String(hit.rating).trim();
        }
        const any = results.find((r) => String(r?.rating ?? "").trim());
        return any ? String(any.rating).trim() : null;
    }
    const results = details.release_dates?.results ?? [];
    const rank = (type) => (type === 3 ? 0 : type === 4 ? 1 : 3);
    for (const cc of ["US", "CA", "GB", "AU"]) {
        const country = results.find((r) => r?.iso_3166_1 === cc);
        const dates = (country?.release_dates ?? [])
            .filter((d) => String(d?.certification ?? "").trim())
            .sort((a, b) => rank(a.type) - rank(b.type));
        if (dates[0]) return String(dates[0].certification).trim();
    }
    for (const country of results) {
        const dates = (country?.release_dates ?? []).filter((d) => String(d?.certification ?? "").trim());
        if (dates[0]) return String(dates[0].certification).trim();
    }
    return null;
}

function formatRuntime(minutes) {
    const n = typeof minutes === "number" && minutes > 0 ? Math.floor(minutes) : 0;
    if (!n) return null;
    const h = Math.floor(n / 60);
    const m = n % 60;
    if (h <= 0) return `${m}m`;
    if (m <= 0) return `${h}h`;
    return `${h}h ${m}m`;
}

function mergeGenreIds(fromSearch, fromDetails) {
    const out = [];
    const seen = new Set();
    for (const id of Array.isArray(fromSearch) ? fromSearch : []) {
        if (typeof id !== "number" || id <= 0 || seen.has(id)) continue;
        seen.add(id);
        out.push(Math.floor(id));
    }
    for (const g of Array.isArray(fromDetails) ? fromDetails : []) {
        const id = g?.id;
        if (typeof id !== "number" || id <= 0 || seen.has(id)) continue;
        seen.add(id);
        out.push(Math.floor(id));
    }
    return out.slice(0, 32);
}
