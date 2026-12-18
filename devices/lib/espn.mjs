// ESPN site scoreboards for Live events (docs/decisions/events.md). One board is a league's games for a
// day, with scores and crests. No key. Keep the league list in step with core/Espn.kt.

const COLLEGE = /\b(college|ncaa|ncaaf|ncaab)\b/i;

const SOCCER_ONE = [
    [/\b(champions league|ucl)\b/i, ["soccer", "uefa.champions"]],
    [/\beuropa league\b/i, ["soccer", "uefa.europa"]],
    [/\b(premier league|epl)\b/i, ["soccer", "eng.1"]],
    [/\b(la liga|laliga)\b/i, ["soccer", "esp.1"]],
    [/\bbundesliga\b/i, ["soccer", "ger.1"]],
    [/\bserie a\b/i, ["soccer", "ita.1"]],
    [/\bligue 1\b/i, ["soccer", "fra.1"]],
    [/\bmls\b/i, ["soccer", "usa.1"]],
    [/\bnwsl\b/i, ["soccer", "usa.nwsl"]],
    [/\bliga mx\b/i, ["soccer", "mex.1"]],
    [/\beredivisie\b/i, ["soccer", "ned.1"]],
];

/** Big leagues when a soccer title doesn't name one. `soccer/all` stops at 50 games, so it isn't used. */
const SOCCER_DEFAULT = [
    ["soccer", "eng.1"],
    ["soccer", "esp.1"],
    ["soccer", "ger.1"],
    ["soccer", "ita.1"],
    ["soccer", "fra.1"],
    ["soccer", "usa.1"],
    ["soccer", "uefa.champions"],
];

/**
 * League boards for a TheSportsDB-style sport name from inferSport (`Ice_Hockey`, `Soccer`, …).
 * @param {string | null} sport
 * @param {string} title
 * @returns {{ sport: string, league: string }[]}
 */
export function boardsFor(sport, title) {
    const t = String(title ?? "");
    switch (sport) {
        case "Ice_Hockey":
            return [board("hockey", "nhl")];
        case "Basketball":
            return [
                board("basketball", "nba"),
                board("basketball", "wnba"),
                ...(COLLEGE.test(t) ? [board("basketball", "mens-college-basketball")] : []),
            ];
        case "American_Football":
            return [board("football", "nfl"), ...(COLLEGE.test(t) ? [board("football", "college-football")] : [])];
        case "Baseball":
            return [board("baseball", "mlb")];
        case "Soccer":
            return soccerBoards(t);
        case "Fighting":
            return [board("mma", "ufc")];
        default:
            return [];
    }
}

/**
 * @param {string} title
 * @returns {{ sport: string, league: string }[]}
 */
export function soccerBoards(title) {
    for (const [pattern, pair] of SOCCER_ONE) {
        if (pattern.test(title)) return [board(pair[0], pair[1])];
    }
    return SOCCER_DEFAULT.map(([sport, league]) => board(sport, league));
}

/**
 * @param {string} sport
 * @param {string} league
 */
function board(sport, league) {
    return { sport, league };
}

/**
 * @param {{ sport: string, league: string }} b
 * @param {string} isoDate yyyy-MM-dd
 */
export function scoreboardUrl(b, isoDate) {
    const day = String(isoDate).replaceAll("-", "");
    return `https://site.api.espn.com/apis/site/v2/sports/${b.sport}/${b.league}/scoreboard?dates=${day}`;
}

/** @param {string} isoDate @returns {string | null} */
export function dayBefore(isoDate) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate));
    if (!m) return null;
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    dt.setUTCDate(dt.getUTCDate() - 1);
    return dt.toISOString().slice(0, 10);
}

/** UTC calendar day of an ESPN date instant, or null. */
export function utcDay(iso) {
    if (typeof iso !== "string" || !iso) return null;
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return null;
    return new Date(t).toISOString().slice(0, 10);
}

/**
 * Flattens a scoreboard. A fight card is many competitions; a team game is one.
 * Events with no start instant are dropped.
 * @param {object} body
 * @returns {object[]}
 */
export function parseScoreboard(body) {
    const leagues = Array.isArray(body?.leagues) ? body.leagues : [];
    const league = str(leagues[0]?.abbreviation) || str(leagues[0]?.name);
    const season = str(leagues[0]?.season?.year);
    const events = Array.isArray(body?.events) ? body.events : [];
    const out = [];
    for (const event of events) {
        const whenUtc = str(event?.date);
        const day = utcDay(whenUtc);
        if (!day) continue;
        const competitions = Array.isArray(event?.competitions) ? event.competitions : [];
        for (const comp of competitions) {
            const sides = pair(comp?.competitors);
            if (!sides) continue;
            const state = str(comp?.status?.type?.state);
            out.push({
                id: str(comp?.id) || str(event?.id),
                league,
                season,
                homeTeam: sides.home.name,
                awayTeam: sides.away.name,
                homeBadge: sides.home.logo,
                awayBadge: sides.away.logo,
                startTimeUtc: whenUtc,
                venue: str(comp?.venue?.fullName),
                sport: league,
                dateEvent: day,
                homeScore: sides.home.score,
                awayScore: sides.away.score,
                scoreState: state === "pre" || state === "in" || state === "post" ? state : null,
            });
        }
    }
    return out;
}

function pair(competitors) {
    if (!Array.isArray(competitors)) return null;
    const mapped = competitors.map(side).filter(Boolean);
    if (mapped.length < 2) return null;
    const home = mapped.find((s) => s.homeAway === "home");
    const away = mapped.find((s) => s.homeAway === "away");
    if (home && away && home.name !== away.name) return { home, away };
    return { home: mapped[0], away: mapped[1] };
}

function side(c) {
    const team = c?.team;
    const athlete = c?.athlete;
    const name = str(team?.displayName) || str(athlete?.displayName) || str(athlete?.fullName);
    if (!name) return null;
    return {
        name,
        logo: str(team?.logo) || str(athlete?.flag?.href),
        score: score(c?.score),
        homeAway: str(c?.homeAway),
    };
}

function str(v) {
    if (v == null || v === "") return null;
    const s = String(v).trim();
    return s && s !== "null" ? s : null;
}

function score(v) {
    const s = str(v);
    if (!s || !/^[0-9]{1,8}$/.test(s)) return null;
    return s;
}
