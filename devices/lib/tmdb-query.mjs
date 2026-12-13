// Title cleaning and TMDB / MDBList URLs for the shared metadata cache (docs/decisions/player.md).
// Mirrors core/Tmdb.query and core/Mdblist.media so the server fills the same keys devices use.

const API = "https://api.themoviedb.org/3";
const IMAGES = "https://image.tmdb.org/t/p/w500";
const BACKDROPS = "https://image.tmdb.org/t/p/w1280";
const PROFILES = "https://image.tmdb.org/t/p/w185";
const MDBLIST = "https://api.mdblist.com";

const languagePrefix = /^\s*(?:[\[(|]\s*[A-Za-z]{2,3}\s*[\])|]|[A-Za-z]{2,3}\s*[-:|])\s*/;
const yearInBrackets = /[(\[]\s*((?:19|20)\d{2})\s*[)\]]/;
const trailingYear = /[\s\-]((?:19|20)\d{2})\s*$/;
const bracketed = /[\[(][^\])]*[\])]/g;
const qualityTags = /\b(?:4K|UHD|FHD|HD|SD|HEVC|H\.?26[45]|1080p|720p|2160p|MULTI|VOSTFR|SUBBED|DUBBED|HDR10?|DV)\b/gi;
const spaces = /\s{2,}/g;

/** True for a TMDB v4 read access token (JWT). */
export function isToken(key) {
    return String(key ?? "")
        .trim()
        .startsWith("eyJ");
}

/**
 * What to search for: the title without the provider's tags, and the year when the name has one.
 * @returns {{ title: string, year: number | null }}
 */
export function query(name) {
    let text = String(name ?? "");
    text = text.replace(languagePrefix, "");
    const yearMatch = text.match(yearInBrackets) ?? text.match(trailingYear);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    text = text.replace(yearInBrackets, " ");
    text = text.replace(trailingYear, " ");
    text = text.replace(bracketed, " ");
    text = text.replace(qualityTags, " ");
    const title = text
        .replace(spaces, " ")
        .trim()
        .replace(/^[-|:.\s]+|[-|:.\s]+$/g, "");
    return { title: title || String(name ?? "").trim(), year: Number.isFinite(year) ? year : null };
}

/** Parses `movie|<name>` / `tv|<name>` into kind + playlist name. */
export function parseKey(key) {
    const raw = String(key ?? "");
    const bar = raw.indexOf("|");
    if (bar <= 0) return null;
    const kind = raw.slice(0, bar);
    const name = raw.slice(bar + 1);
    if ((kind !== "movie" && kind !== "tv") || !name) return null;
    return { kind, name, tv: kind === "tv" };
}

function enc(s) {
    return encodeURIComponent(String(s));
}

function apiKeyParam(key) {
    const k = String(key ?? "").trim();
    if (!k || isToken(k)) return "";
    return `&api_key=${enc(k)}`;
}

/** TMDB search URL for a cleaned query. */
export function searchUrl(q, tv, key) {
    const year = q.year != null ? `${tv ? "&first_air_date_year=" : "&primary_release_year="}${q.year}` : "";
    return `${API}/search/${tv ? "tv" : "movie"}?query=${enc(q.title)}${year}&include_adult=false${apiKeyParam(key)}`;
}

/**
 * TMDB details in one ask: credits, videos, images and age ratings — everything the shared cache stores from details.
 * Matches core/Tmdb.details append list (language-neutral logos).
 */
export function detailsUrl(tmdbId, tv, key) {
    const extras = tv ? "videos,credits,images,content_ratings" : "videos,credits,images,release_dates";
    return `${API}/${tv ? "tv" : "movie"}/${tmdbId}?append_to_response=${extras}&include_image_language=en,null${apiKeyParam(key)}`;
}

/** MDBList scores URL by TMDB id. */
export function mdblistUrl(tmdbId, tv, key) {
    const kind = tv ? "show" : "movie";
    return `${MDBLIST}/tmdb/${kind}/${tmdbId}?apikey=${enc(String(key ?? "").trim())}`;
}

/** Absolute TMDB image URLs from a path. */
export function posterUrl(path) {
    if (!path || typeof path !== "string") return null;
    return path.startsWith("http") ? path : IMAGES + path;
}

export function backdropUrl(path) {
    if (!path || typeof path !== "string") return null;
    return path.startsWith("http") ? path : BACKDROPS + path;
}

export function profileUrl(path) {
    if (!path || typeof path !== "string") return null;
    return path.startsWith("http") ? path : PROFILES + path;
}

export { IMAGES, BACKDROPS, PROFILES };
