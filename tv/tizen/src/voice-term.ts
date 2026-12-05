// Pure helpers for Samsung VoiceInteraction search terms (no DOM / player imports), so unit tests stay plain JVM.

export type VoiceSearchTermApi = {
    getDataFromSearchTerm?(term: unknown, key: string): string | undefined;
};

/** Pulls the spoken words from the assistant's search-term object (Samsung VIF sample / Kick). */
export function spokenFromSearchTerm(term: unknown, api?: VoiceSearchTermApi): string {
    if (term == null) return "";
    if (typeof term === "string") return term.trim();
    try {
        const utterance = api?.getDataFromSearchTerm?.(term, "SEARCH_TERM_UTTERANCE");
        if (utterance?.trim()) return utterance.trim();
        const title = api?.getDataFromSearchTerm?.(term, "SEARCH_TERM_TITLE");
        if (title?.trim()) return title.trim();
    } catch {
        // Older firmware without getDataFromSearchTerm.
    }
    if (typeof term === "object") {
        const record = term as Record<string, unknown>;
        for (const key of ["utterance", "title", "SEARCH_TERM_UTTERANCE", "SEARCH_TERM_TITLE", "text", "query"]) {
            const value = record[key];
            if (typeof value === "string" && value.trim()) return value.trim();
        }
    }
    return "";
}
