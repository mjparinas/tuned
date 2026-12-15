// TheSportsDB URL helpers and title parsing for guide events (docs/decisions/events.md).
// Free API key defaults to "123"; Premium keys come from THESPORTSDB_API_KEY when set.

const MATCH = /\S.*\s(vs?\.?|@|at)\s.*\S/i;

/** Public free test key TheSportsDB documents; used when no env key is set. */
export const FREE_KEY = "123";

/**
 * @param {object} [env]
 * @returns {string} API key (free `123` when unset)
 */
export function sportsDbKey(env = process.env) {
    const k = String(env.THESPORTSDB_API_KEY ?? "").trim();
    return k || FREE_KEY;
}

/** Map Tuned / Events.Sport-ish labels to TheSportsDB `s=` sport names. */
export function sportParam(sport) {
    const s = String(sport ?? "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "_");
    switch (s) {
        case "SOCCER":
        case "FOOTBALL":
            return "Soccer";
        case "BASKETBALL":
            return "Basketball";
        case "HOCKEY":
        case "ICE_HOCKEY":
            return "Ice_Hockey";
        case "AMERICAN_FOOTBALL":
            return "American_Football";
        case "BASEBALL":
            return "Baseball";
        case "TENNIS":
            return "Tennis";
        case "BOXING":
        case "COMBAT":
        case "FIGHTING":
            return "Fighting";
        case "MOTORSPORT":
        case "MOTORSPORTS":
            return "Motorsport";
        default:
            return null;
    }
}

/**
 * Splits a cleaned guide title into home/away fragments when it looks like a match.
 * Returns `{ left, right }` or null. Order is as written (broadcast order — may not match SportsDB home/away).
 */
export function parseSides(title) {
    const t = String(title ?? "").trim();
    if (!t || !MATCH.test(t)) return null;
    const m = t.match(/\s(vs?\.?|@|at)\s/i);
    if (!m || m.index == null) return null;
    const left = t.slice(0, m.index).trim();
    const right = t.slice(m.index + m[0].length).trim();
    if (!left || !right) return null;
    return { left, right };
}

/** Tokens for fuzzy matching (lowercase, drop short words). */
export function tokens(name) {
    return String(name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3);
}

/**
 * How well [event] matches the guide sides. Higher is better; 0 means no match.
 * Tries both orientations (guide left may be away). Callers may pass nickname-expanded sides.
 */
export function matchScore(event, sides) {
    if (!sides) return 0;
    const home = tokens(event.strHomeTeam ?? event.homeTeam);
    const away = tokens(event.strAwayTeam ?? event.awayTeam);
    const left = tokens(sides.left);
    const right = tokens(sides.right);
    if (!home.length || !away.length || !left.length || !right.length) return 0;
    const a = overlap(left, home) + overlap(right, away);
    const b = overlap(left, away) + overlap(right, home);
    return Math.max(a, b);
}

function overlap(a, b) {
    const set = new Set(b);
    let n = 0;
    for (const t of a) if (set.has(t)) n += 1;
    return n;
}

export function eventsDayUrl(key, date, sport) {
    const q = new URLSearchParams({ d: date });
    if (sport) q.set("s", sport);
    return `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(key)}/eventsday.php?${q}`;
}

export function searchEventsUrl(key, left, right) {
    const e = `${left}_vs_${right}`.replace(/\s+/g, "_");
    return `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(key)}/searchevents.php?e=${encodeURIComponent(e)}`;
}
