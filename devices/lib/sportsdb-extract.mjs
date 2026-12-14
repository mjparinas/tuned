// Maps one TheSportsDB event object into a sportsdb_cache payload (schedules + badges only).

/**
 * @param {object} event TheSportsDB event row
 * @param {number} fetchedAt
 * @returns {object} payload for a found row
 */
export function extractPayload(event, fetchedAt) {
    return {
        found: true,
        sportsDbEventId: str(event.idEvent),
        league: str(event.strLeague),
        season: str(event.strSeason),
        homeTeam: str(event.strHomeTeam) || "Home",
        awayTeam: str(event.strAwayTeam) || "Away",
        homeBadge: url(event.strHomeTeamBadge),
        awayBadge: url(event.strAwayTeamBadge),
        startTime: str(event.strTime) || str(event.strTimestamp),
        startTimeUtc: str(event.strTimestamp) || combine(event.dateEvent, event.strTime),
        venue: str(event.strVenue),
        thumb: url(event.strThumb) || url(event.strPoster),
        sport: str(event.strSport),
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

function combine(date, time) {
    const d = str(date);
    if (!d) return null;
    const t = str(time);
    if (!t || t === "00:00:00" || t === "null") return `${d}T00:00:00`;
    return `${d}T${t.length === 5 ? `${t}:00` : t}`;
}
