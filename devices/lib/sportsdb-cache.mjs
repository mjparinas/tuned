// Shared sports schedules, scores and badges cache (docs/decisions/events.md). Keys are
// `event|<normalized title>|<yyyy-MM-dd>`. Devices ask Tuned first; Tuned fills misses from ESPN.
// Plain functions, so they are tested without a server.

/** A finished game. Badges and the final score don't move. Mirrors SharedSports.KEEP_FINAL_MS. */
export const KEEP_FINAL_MS = 6 * 3_600_000;
/** Not started yet. Mirrors SharedSports.KEEP_PRE_MS. */
export const KEEP_PRE_MS = 2 * 60_000;
/** In progress. The Live events screen reloads once a minute. Mirrors SharedSports.KEEP_LIVE_MS. */
export const KEEP_LIVE_MS = 45_000;
/** Mirrors SharedSports.KEEP_MISS_MS. */
export const KEEP_MISS_MS = 30 * 60_000;

/** Most keys one lookup may ask for. */
export const MAX_LOOKUP_KEYS = 80;
/** Most rows one contribute may send. */
export const MAX_CONTRIBUTE_ROWS = 80;
/** Longest cache key. */
export const MAX_KEY_LENGTH = 512;
/** Longest text field. */
export const MAX_TEXT = 500;

const KEY = /^event\|[^|]{1,400}\|\d{4}-\d{2}-\d{2}$/;

const isText = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * Checks a lookup body: `{ keys: string[] }`. Returns `{ keys }` or `{ error }`.
 */
export function readLookup(body) {
    if (!body || !Array.isArray(body.keys)) return { error: "bad request" };
    if (body.keys.length === 0) return { error: "bad request" };
    if (body.keys.length > MAX_LOOKUP_KEYS) return { error: "too many" };
    const keys = [];
    const seen = new Set();
    for (const key of body.keys) {
        if (!isText(key) || key.length > MAX_KEY_LENGTH || !KEY.test(key)) return { error: "bad request" };
        if (seen.has(key)) continue;
        seen.add(key);
        keys.push(key);
    }
    return { keys };
}

/**
 * Checks one contribute / upstream row. Returns the normalised row or null.
 */
export function readRow(row) {
    if (!row || typeof row !== "object") return null;
    if (!isText(row.key) || row.key.length > MAX_KEY_LENGTH || !KEY.test(row.key)) return null;
    // The Android app up to 2.49 left `found: false` out of the body (it matched the default): that row is a miss.
    if (row.found === undefined) row = { ...row, found: false };
    if (typeof row.found !== "boolean") return null;
    if (!isNum(row.fetchedAt) || row.fetchedAt <= 0) return null;
    if (!row.found) {
        return { key: row.key, found: false, fetchedAt: Math.floor(row.fetchedAt), payload: { found: false } };
    }
    const homeTeam = textOrNull(row.homeTeam, MAX_TEXT);
    const awayTeam = textOrNull(row.awayTeam, MAX_TEXT);
    if (!homeTeam || !awayTeam) return null;
    return {
        key: row.key,
        found: true,
        fetchedAt: Math.floor(row.fetchedAt),
        payload: {
            found: true,
            sportsDbEventId: textOrNull(row.sportsDbEventId, 32),
            league: textOrNull(row.league, 120),
            season: textOrNull(row.season, 32),
            homeTeam,
            awayTeam,
            homeBadge: urlOrNull(row.homeBadge),
            awayBadge: urlOrNull(row.awayBadge),
            startTime: textOrNull(row.startTime, 64),
            startTimeUtc: textOrNull(row.startTimeUtc, 64),
            venue: textOrNull(row.venue, 200),
            thumb: urlOrNull(row.thumb),
            sport: textOrNull(row.sport, 64),
            homeScore: scoreOrNull(row.homeScore),
            awayScore: scoreOrNull(row.awayScore),
            scoreState: stateOrNull(row.scoreState),
        },
    };
}

/**
 * Checks a contribute body: `{ rows: [...] }`. Returns `{ rows }` or `{ error }`.
 */
export function readContribute(body) {
    if (!body || !Array.isArray(body.rows)) return { error: "bad request" };
    if (body.rows.length === 0) return { error: "bad request" };
    if (body.rows.length > MAX_CONTRIBUTE_ROWS) return { error: "too many" };
    const rows = [];
    const seen = new Set();
    for (const raw of body.rows) {
        const row = readRow(raw);
        if (!row) return { error: "bad request" };
        if (seen.has(row.key)) continue;
        seen.add(row.key);
        rows.push(row);
    }
    return { rows };
}

/** Flattens a stored payload into the lookup answer shape devices expect. */
export function publicRow(key, found, fetchedAt, payload) {
    const base = { key, found, fetchedAt };
    if (!found) return base;
    const p = payload && typeof payload === "object" ? payload : {};
    return {
        ...base,
        sportsDbEventId: p.sportsDbEventId ?? null,
        league: p.league ?? null,
        season: p.season ?? null,
        homeTeam: p.homeTeam ?? null,
        awayTeam: p.awayTeam ?? null,
        homeBadge: p.homeBadge ?? null,
        awayBadge: p.awayBadge ?? null,
        startTime: p.startTime ?? null,
        startTimeUtc: p.startTimeUtc ?? null,
        venue: p.venue ?? null,
        thumb: p.thumb ?? null,
        sport: p.sport ?? null,
        homeScore: p.homeScore ?? null,
        awayScore: p.awayScore ?? null,
        scoreState: p.scoreState ?? null,
    };
}

/**
 * Whether a stored row is still worth serving. A live score goes stale in under a minute; a final stays for hours.
 * @param {{ found?: boolean, fetchedAt?: number, scoreState?: string | null }} row
 * @param {number} now
 */
export function rowIsFresh(row, now) {
    if (!row || !isNum(row.fetchedAt)) return false;
    const age = now - row.fetchedAt;
    if (!row.found) return age < KEEP_MISS_MS;
    if (row.scoreState === "in") return age < KEEP_LIVE_MS;
    if (row.scoreState === "pre") return age < KEEP_PRE_MS;
    return age < KEEP_FINAL_MS;
}

/** Splits `event|<title>|<yyyy-MM-dd>` into parts, or null. */
export function parseKey(key) {
    if (!isText(key) || !KEY.test(key)) return null;
    const parts = key.split("|");
    if (parts.length !== 3 || parts[0] !== "event") return null;
    return { title: parts[1], date: parts[2] };
}

function textOrNull(v, max) {
    if (v == null || v === "") return null;
    if (!isText(v) || v.length > max) return null;
    return v;
}

function scoreOrNull(v) {
    if (v == null || v === "") return null;
    if (!isText(v) || !/^[0-9]{1,8}$/.test(v)) return null;
    return v;
}

function stateOrNull(v) {
    return v === "pre" || v === "in" || v === "post" ? v : null;
}

function urlOrNull(v) {
    if (v == null || v === "") return null;
    if (!isText(v) || v.length > 2_000) return null;
    if (!/^https?:\/\//i.test(v)) return null;
    return v;
}
