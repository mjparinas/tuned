// Fills shared sports schedules, scores and badges from ESPN when Tuned's cache misses
// (docs/decisions/events.md). One league scoreboard is reused across every fixture on that day.
import { boardsFor, dayBefore, parseScoreboard, scoreboardUrl } from "./espn.mjs";
import { extractPayload } from "./sportsdb-extract.mjs";
import { parseKey } from "./sportsdb-cache.mjs";
import { expandSides, sportFromTitle } from "./sportsdb-nicknames.mjs";
import { matchScore, parseSides, sportParam } from "./sportsdb-query.mjs";

/** Most keys one lookup may fill. */
export const MAX_FILL_PER_LOOKUP = 12;
/** Most ESPN scoreboards one lookup may fetch. Seven soccer leagues plus the day before still fit. */
export const MAX_BOARD_FETCHES = 16;
/** Shared upstream lookups per hour across every account (Redis). */
export const UPSTREAM_PER_HOUR = 800;

/**
 * Infer a sport name from a guide title (mirrors Events.sportKind + TeamNicknames).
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
 * Fills every [keys] entry from ESPN league scoreboards. A 403 or 429 stops the rest of the batch
 * and does not store those keys as misses.
 *
 * @param {string[]} keys
 * @param {{ fetcher?: typeof fetch, now?: () => number, budget?: number, cache?: Map<string, object[]> }} [opts]
 */
export async function fillKeys(keys, opts = {}) {
    const fetcher = opts.fetcher ?? fetch;
    const now = opts.now ?? Date.now;
    const cache = opts.cache ?? new Map();
    let budget = opts.budget ?? MAX_BOARD_FETCHES;
    const fetchedAt = Math.floor(now());
    /** @type {Map<string, object[]>} */
    const byDate = new Map();
    for (const key of keys) {
        const parsed = parseKey(key);
        if (!parsed) continue;
        const list = byDate.get(parsed.date) ?? [];
        list.push({ key, title: parsed.title, date: parsed.date, sport: inferSport(parsed.title) });
        byDate.set(parsed.date, list);
    }

    const rows = [];
    let limited = false;
    for (const [date, group] of byDate) {
        if (limited || budget <= 0) break;
        const boards = uniqueBoards(group);
        if (boards.length === 0) {
            for (const item of group) rows.push(miss(item.key, fetchedAt));
            continue;
        }
        const primary = await pull(boards, date, fetcher, cache, budget);
        budget = primary.budget;
        limited = primary.limited;
        let events = primary.events;
        let askedAll = primary.finished && !limited;
        let left = unmatched(group, date, events);
        const prev = dayBefore(date);
        if (left.length && askedAll && prev && budget > 0 && !limited) {
            const second = await pull(boards, prev, fetcher, cache, budget);
            budget = second.budget;
            limited = second.limited;
            events = events.concat(second.events);
            askedAll = second.finished && !limited;
            left = unmatched(left, date, events);
        }
        for (const item of group) {
            if (left.includes(item)) continue;
            const hit = best(item.title, date, events);
            if (hit) rows.push(found(item.key, hit, fetchedAt));
        }
        if (askedAll && !limited) {
            for (const item of left) rows.push(miss(item.key, fetchedAt));
        }
    }
    return rows;
}

/**
 * One key. Tests and a single miss use this; a lookup uses [fillKeys] so boards are shared.
 * @param {string} key
 * @param {{ fetcher?: typeof fetch, now?: () => number, key?: string }} [opts]
 */
export async function fetchForKey(key, opts = {}) {
    const rows = await fillKeys([key], opts);
    return rows[0] ?? null;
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

function uniqueBoards(group) {
    const seen = new Set();
    const boards = [];
    for (const item of group) {
        for (const b of boardsFor(item.sport, item.title)) {
            const id = `${b.sport}/${b.league}`;
            if (seen.has(id)) continue;
            seen.add(id);
            boards.push(b);
        }
    }
    return boards;
}

async function pull(boards, date, fetcher, cache, budget) {
    const events = [];
    let left = budget;
    for (const b of boards) {
        const url = scoreboardUrl(b, date);
        if (cache.has(url)) {
            events.push(...cache.get(url));
            continue;
        }
        if (left <= 0) return { events, budget: left, finished: false, limited: false };
        left -= 1;
        try {
            const list = await loadEvents(url, fetcher);
            cache.set(url, list);
            events.push(...list);
        } catch (e) {
            if (e?.status === 429 || e?.status === 403) {
                return { events, budget: left, finished: false, limited: true };
            }
            cache.set(url, []);
        }
    }
    return { events, budget: left, finished: true, limited: false };
}

function unmatched(group, date, events) {
    return group.filter((item) => !best(item.title, date, events));
}

function best(title, date, events) {
    const raw = parseSides(title);
    const sides = raw ? expandSides(raw) : null;
    let winner = null;
    let winnerScore = 0;
    for (const event of events) {
        if (event.dateEvent !== date) continue;
        const score = Math.max(matchScore(event, raw), matchScore(event, sides));
        if (score > winnerScore) {
            winnerScore = score;
            winner = event;
        }
    }
    return winnerScore >= 1 ? winner : null;
}

function found(key, event, fetchedAt) {
    return { key, found: true, fetchedAt, payload: extractPayload(event, fetchedAt) };
}

function miss(key, fetchedAt) {
    return { key, found: false, fetchedAt, payload: { found: false } };
}

async function loadEvents(url, fetcher) {
    const res = await fetcher(url, { headers: { Accept: "application/json" } });
    if (res.status === 429 || res.status === 403) {
        const err = new Error("ESPN rate limited");
        err.status = res.status;
        throw err;
    }
    if (!res.ok) return [];
    return parseScoreboard(await res.json());
}
