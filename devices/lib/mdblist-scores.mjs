// Tomatometer / Popcornmeter / IMDb from MDBList's ratings array (core/Mdblist.scores, @tuned/shared/tmdb).

/**
 * @param {readonly { source?: string | null, value?: number | null, votes?: number | null }[]} ratings
 * @returns {{ tomatoMeter: number | null, popcornMeter: number | null, imdbRating: number | null, imdbVotes: number | null }}
 */
export function mdblistScores(ratings) {
    let tomatoMeter = null;
    let popcornMeter = null;
    let imdbRating = null;
    let imdbVotes = null;
    for (const rating of ratings ?? []) {
        const source = String(rating?.source ?? "")
            .toLowerCase()
            .trim();
        const value = typeof rating?.value === "number" && rating.value > 0 ? rating.value : null;
        if (value == null) continue;
        if (source === "tomatoes") tomatoMeter = Math.min(100, Math.max(0, Math.round(value)));
        else if (source === "popcorn" || source === "tomatoesaudience" || source === "audience") {
            popcornMeter = Math.min(100, Math.max(0, Math.round(value)));
        } else if (source === "imdb") {
            imdbRating = Math.min(10, Math.max(0, Math.round(value * 10) / 10));
            imdbVotes = typeof rating.votes === "number" && rating.votes > 0 ? Math.floor(rating.votes) : null;
        }
    }
    return { tomatoMeter, popcornMeter, imdbRating, imdbVotes };
}

/** Whether any score is present. */
export function hasScores(scores) {
    if (!scores || typeof scores !== "object") return false;
    return scores.tomatoMeter != null || scores.popcornMeter != null || scores.imdbRating != null;
}
