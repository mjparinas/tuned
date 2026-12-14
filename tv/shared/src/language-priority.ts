// Ordered preferred languages for audio and captions, matching Android's LanguagePriority
// (docs/decisions/player.md). Stored as a comma-separated string under `audio_language` / `cc_language`.

/** Blank means "any" / stream default. Commas never appear in ISO language codes. */
export function encodeLanguages(codes: readonly string[]): string {
    return normalizeLanguages(codes).join(",");
}

export function decodeLanguages(stored: string | null | undefined): string[] {
    return normalizeLanguages((stored ?? "").split(","));
}

/**
 * Trims and lowercases codes, drops duplicates (keeps the first), and allows a trailing blank for "any". A list that
 * is only "any" becomes empty, matching the old blank default.
 */
export function normalizeLanguages(codes: readonly string[]): string[] {
    const out: string[] = [];
    let any = false;
    for (const raw of codes) {
        const c = raw.trim().toLowerCase();
        if (!c) {
            any = true;
            continue;
        }
        if (!out.includes(c)) out.push(c);
    }
    if (any) out.push("");
    return out.length === 1 && out[0] === "" ? [] : out;
}

/** Non-blank codes in order, for track pickers. */
export function preferredLanguages(codes: readonly string[] | string | null | undefined): string[] {
    const list = typeof codes === "string" || codes == null ? decodeLanguages(codes) : normalizeLanguages(codes);
    return list.filter((c) => c.length > 0);
}

/** First non-blank code, or blank for any. */
export function primaryLanguage(codes: readonly string[] | string | null | undefined): string {
    return preferredLanguages(codes)[0] ?? "";
}

function languagePrefix(raw: string | null | undefined): string | null {
    const value = raw?.trim().toLowerCase().replace(/_/g, "-");
    if (!value || value === "und") return null;
    return value.split("-")[0] ?? null;
}

/**
 * First item whose language matches the earliest preferred code (BCP-47 prefix). Null when there is no preferred
 * language or nothing matches.
 */
export function firstLanguageMatch<T>(
    codes: readonly string[] | string | null | undefined,
    items: readonly T[],
    languageOf: (item: T) => string | null | undefined,
): T | null {
    for (const pref of preferredLanguages(codes)) {
        const hit = items.find((item) => {
            const lang = languagePrefix(languageOf(item));
            return !!lang && (lang === pref || lang.startsWith(pref) || pref.startsWith(lang));
        });
        if (hit) return hit;
    }
    return null;
}
