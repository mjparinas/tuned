// Fills shared sports schedules + badges from TheSportsDB when Tuned's cache misses
// (docs/decisions/events.md). Free key by default; Premium later via THESPORTSDB_API_KEY.
import { extractPayload } from "./sportsdb-extract.mjs";
import { parseKey } from "./sportsdb-cache.mjs";
import { expandSides, sportFromTitle } from "./sportsdb-nicknames.mjs";
import { eventsDayUrl, matchScore, parseSides, searchEventsUrl, sportParam, sportsDbKey } from "./sportsdb-query.mjs";

/** Most upstream fills one lookup may start. */
export const MAX_FILL_PER_LOOKUP = 12;
/** Shared TheSportsDB asks per hour across every account (Redis). */
export const UPSTREAM_PER_HOUR = 800;

/**
 * Infer a TheSportsDB `s=` sport from a guide title (mirrors Events.sportKind + TeamNicknames).
 * @param {string} title
 * @returns {string | null}
 */
export function inferSport(title) {
    const t = String(title ?? "");
    if (/\b(ufc|mma|wwe|aew|wrestling|wrestlemania|martial arts?|bellator|one championship|kickboxing|muay thai)\b/i.test(t)) {
        return "Fighting";
    }
    if (/\b(boxing|boxer|boxers)\b/i.test(t)) return "Fighting";
    if (/\b(f1|formula(?:\s*1)?|motogp|nascar|indycar|grand prix|\bgp\b)\b/i.test(t)) return "Motorsport";
    if (/\b(nhl|hockey|stanley cup)\b/i.test(t)) return "Ice_Hockey";
    if (/\b(nba|basketball|wnba)\b/i.test(t)) return "Basketball";
    if (/\b(nfl|super bowl|cfl|college football)\b/i.test(t)) return "American_Football";
    if (
        /\b(soccer|epl|premier league|laliga|la liga|serie a|bundesliga|ligue 1|mls|fifa|uefa|champions league|europa league|nwsl|afc|wfc|fc)\b/i.test(
            t,
        )
    ) {
        return "Soccer";
    }
    if (/\b(tennis|atp|wta|wimbledon|us open|french open|australian open)\b/i.test(t)) return "Tennis";
    if (/\b(mlb|baseball|world series)\b/i.test(t)) return "Baseball";
    const nick = sportFromTitle(t, parseSides(t));
    return sportParam(nick);
}

/**
 * Fills one cache key from TheSportsDB (schedules + badges only — no live scores on free tier).
 *
 * @param {string} key
 * @param {{ key?: string, fetcher?: typeof fetch, now?: () => number }} [opts]
 */
export async function fetchForKey(key, opts = {}) {
    const fetcher = opts.fetcher ?? fetch;
    const now = opts.now ?? Date.now;
    const apiKey = opts.key ?? sportsDbKey();
    const parsed = parseKey(key);
    if (!parsed) return null;
    const fetchedAt = Math.floor(now());
    const rawSides = parseSides(parsed.title);
    const sides = rawSides ? expandSides(rawSides) : null;
    const sport = inferSport(parsed.title) || sportParam(null);
    let best = null;
    let bestScore = 0;

    if (sport) {
        const day = await loadEvents(eventsDayUrl(apiKey, parsed.date, sport), fetcher);
        for (const event of day) {
            const score = Math.max(matchScore(event, rawSides), matchScore(event, sides));
            if (score > bestScore) {
                bestScore = score;
                best = event;
            }
        }
    }

    if ((!best || bestScore < 2) && sides) {
        const searched = await loadEvents(searchEventsUrl(apiKey, sides.left, sides.right), fetcher);
        for (const event of searched) {
            if (event.dateEvent && event.dateEvent !== parsed.date) continue;
            const score = Math.max(matchScore(event, rawSides), matchScore(event, sides));
            if (score > bestScore) {
                bestScore = score;
                best = event;
            }
        }
    }

    if (!best || bestScore < 1) {
        return { key, found: false, fetchedAt, payload: { found: false } };
    }
    const payload = extractPayload(best, fetchedAt);
    return { key, found: true, fetchedAt, payload };
}

/**
 * @param {string[]} requested
 * @param {Map<string, object>} known
 * @param {{ limit?: number }} [opts]
 */
export function keysToFill(requested, known, opts = {}) {
    const limit = opts.limit ?? MAX_FILL_PER_LOOKUP;
    const out = [];
    for (const key of requested) {
        if (out.length >= limit) break;
        if (!known.has(key)) out.push(key);
    }
    return out;
}

async function loadEvents(url, fetcher) {
    try {
        const res = await fetcher(url, { headers: { Accept: "application/json" } });
        if (res.status === 429) {
            const err = new Error("TheSportsDB rate limited");
            err.status = 429;
            throw err;
        }
        if (!res.ok) return [];
        const body = await res.json();
        const list = body?.events ?? body?.event ?? null;
        return Array.isArray(list) ? list : [];
    } catch (e) {
        if (e?.status === 429) throw e;
        return [];
    }
}
