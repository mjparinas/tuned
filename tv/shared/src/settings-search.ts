// Settings search for the TV apps, matching Android's SettingsSearch.kt: lower case, no accents, single spaces, and
// every typed word must appear in the row's searchable text (its title, section, and current value or summary). Each
// row checks itself while searching so new rows are found without maintaining a second list.
import { searchText } from "./search.ts";

/** Normalized search words from what was typed or spoken; empty when nothing was entered. */
export function settingsWords(typed: string): string[] {
    const clean = searchText(typed);
    return clean ? clean.split(" ").filter(Boolean) : [];
}

/** True when no search is active, or when every word in `words` appears in the joined `texts`. */
export function matchesSettingsQuery(words: readonly string[], ...texts: Array<string | null | undefined>): boolean {
    if (!words.length) return true;
    const hay = searchText(texts.filter((s): s is string => Boolean(s)).join(" "));
    if (!hay) return false;
    return words.every((w) => hay.includes(w));
}
