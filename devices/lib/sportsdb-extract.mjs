// Maps one scoreboard event into a sports cache payload (schedules, scores and badges).

/**
 * @param {object} event ESPN event normalised by parseScoreboard (older SportsDB field names still accepted)
 * @param {number} fetchedAt
 * @returns {object} payload for a found row
 */
export function extractPayload(event, fetchedAt) {
    return {
        found: true,
        sportsDbEventId: str(event.id) || str(event.idEvent),
        league: str(event.league) || str(event.strLeague),
        season: str(event.season) || str(event.strSeason),
        homeTeam: str(event.homeTeam) || str(event.strHomeTeam) || "Home",
        awayTeam: str(event.awayTeam) || str(event.strAwayTeam) || "Away",
        homeBadge: url(event.homeBadge) || url(event.strHomeTeamBadge),
        awayBadge: url(event.awayBadge) || url(event.strAwayTeamBadge),
        startTime: str(event.startTime) || str(event.strTime) || str(event.strTimestamp),
        startTimeUtc: str(event.startTimeUtc) || str(event.strTimestamp) || combine(event.dateEvent, event.strTime),
        venue: str(event.venue) || str(event.strVenue),
        thumb: url(event.thumb) || url(event.strThumb) || url(event.strPoster),
        sport: str(event.sport) || str(event.strSport),
        homeScore: score(event.homeScore),
        awayScore: score(event.awayScore),
        scoreState: state(event.scoreState),
        fetchedAt,
    };
}

function str(v) {
    if (v == null || v === "") return null;
    const s = String(v).trim();
    return s || null;
}

function url(v) {
    const s = str(v);
    if (!s || !/^https?:\/\//i.test(s)) return null;
    return s;
}

function score(v) {
    const s = str(v);
    if (!s || !/^[0-9]{1,8}$/.test(s)) return null;
    return s;
}

function state(v) {
    return v === "pre" || v === "in" || v === "post" ? v : null;
}

function combine(date, time) {
    const d = str(date);
    if (!d) return null;
    const t = str(time);
    if (!t || t === "00:00:00" || t === "null") return `${d}T00:00:00`;
    return `${d}T${t.length === 5 ? `${t}:00` : t}`;
}
