// Settings › Countries and languages for the TV apps, by the same rules as Android's :core `RegionLanguages`,
// `Regions` and `AppSettings.hiddenCountries` (docs/decisions/playlist.md › Languages). The account backup's
// `hidden_regions` is the set of country, language and area tags turned off on any device; a stream whose tag is in it
// is left out of Live TV, Movies, Shows, search and the guide. Plain TypeScript with no tuned-core, so Vega's Hermes
// bundle can use it as well as the Samsung app. `@tuned/shared/regions`.

/**
 * The switch for streams with no country or language Tuned can read (Android `Regions.NONE`). Stored in the hidden
 * set like a tag; lower case, so no real tag matches it.
 */
export const NO_COUNTRY = "none";

/**
 * Each language (ISO 639-1) and the tags that speak it, first the one that stands for it (Android
 * `RegionLanguages.languages`). Countries with more than one common language (Belgium, Switzerland, India) stay out,
 * so a language switch never hides more than it says.
 */
export const LANGUAGE_TAGS: Readonly<Record<string, readonly string[]>> = {
    en: ["EN", "US", "UK", "CA", "AU", "IE", "NZ"],
    fr: ["FR"],
    es: ["ES", "MX", "LAT"],
    pt: ["PT", "BR"],
    de: ["DE", "AT"],
    it: ["IT"],
    nl: ["NL"],
    ar: ["AR", "SA"],
    tr: ["TR"],
    ru: ["RU"],
    uk: ["UA"],
    pl: ["PL"],
    el: ["GR"],
    ro: ["RO"],
    hu: ["HU"],
    cs: ["CZ"],
    sk: ["SK"],
    hr: ["HR"],
    sr: ["RS"],
    bg: ["BG"],
    sq: ["AL"],
    sv: ["SE"],
    no: ["NO"],
    da: ["DK"],
    fi: ["FI"],
    fa: ["IR"],
    he: ["IL"],
    ku: ["KU"],
    ur: ["PK"],
    zh: ["CN", "TW", "HK"],
    ja: ["JP"],
    ko: ["KR"],
    vi: ["VN"],
    th: ["TH"],
    id: ["ID"],
    ms: ["MY"],
    so: ["SO"],
};

// Built on first use rather than at load, so a bundle that only filters (the Samsung app's first chunk) can leave the
// language table out.
let byRegion: Record<string, string> | null = null;

/** The language a region tag speaks, or null when it has several or isn't known (Android `RegionLanguages.of`). */
export function languageOf(region: string): string | null {
    if (!byRegion) {
        const built: Record<string, string> = {};
        for (const [lang, tags] of Object.entries(LANGUAGE_TAGS)) for (const tag of tags) built[tag] = lang;
        byRegion = built;
    }
    return byRegion[region] ?? null;
}

/**
 * Tags that name a language rather than a country ("EN - Action"), each with the countries that speak it (Android
 * `RegionLanguages.followers`). Only EN qualifies: the other languages' first tag is a country (ES, FR, AR) or has
 * none beside it.
 */
const FOLLOWERS: Readonly<Record<string, readonly string[]>> = { EN: ["US", "UK", "CA", "AU", "IE", "NZ"] };

/**
 * The language tags among `regions` that follow their countries: those with at least one of their countries there
 * too. Settings leaves them out of the countries, since the language switch covers them.
 */
export function following(regions: Iterable<string>): Set<string> {
    const have = new Set(regions);
    const out = new Set<string>();
    for (const [tag, countries] of Object.entries(FOLLOWERS)) {
        if (have.has(tag) && countries.some((c) => have.has(c))) out.add(tag);
    }
    return out;
}

/**
 * The tags to hide, with each language tag following its countries (Android `RegionLanguages.effectiveHidden`): it
 * shows while any of its countries the playlist has (`seen`) is on, and hides when all of them are off. With none of
 * its countries seen, its own switch in `hidden` decides.
 */
export function effectiveHidden(hidden: Iterable<string>, seen: Iterable<string>): Set<string> {
    const result = new Set(hidden);
    const seenSet = new Set(seen);
    for (const [tag, countries] of Object.entries(FOLLOWERS)) {
        const known = countries.filter((c) => seenSet.has(c));
        if (!known.length) continue;
        if (known.every((c) => result.has(c))) result.add(tag);
        else result.delete(tag);
    }
    return result;
}

/** The languages among `regions`, each with the tags from `regions` that speak it, most tags first (Android `group`). */
export function groupByLanguage(regions: Iterable<string>): { code: string; tags: string[] }[] {
    const byLang = new Map<string, string[]>();
    for (const r of new Set(regions)) {
        const lang = languageOf(r);
        if (!lang) continue;
        const list = byLang.get(lang) ?? [];
        list.push(r);
        byLang.set(lang, list);
    }
    return [...byLang.entries()]
        .map(([code, tags]) => ({ code, tags: [...tags].sort() }))
        .sort((a, b) => b.tags.length - a.tags.length || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
}

/** A stream's key in the hidden set: its tag, or `none` when Tuned couldn't place it. */
export function regionKey(region: string | null | undefined): string {
    return region ? region : NO_COUNTRY;
}

/** How many streams each region key has, `none` included. */
export function regionCounts<T>(items: Iterable<T>, regionOf: (item: T) => string | null | undefined): Map<string, number> {
    const counts = new Map<string, number>();
    for (const item of items) {
        const key = regionKey(regionOf(item));
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
}

/**
 * The set the lists hide by, as Android's `AppSettings.hiddenCountries()`: the stored switches with EN following the
 * English-speaking countries. `seen` is every region the TV's playlist has; Android keeps it on the device
 * (`seen_regions`, not backed up), and a TV reads it from its own catalogue the same way.
 */
export function hiddenRegionSet(hidden: readonly string[] | null | undefined, seen: Iterable<string>): Set<string> {
    if (!hidden || !hidden.length) return new Set();
    return effectiveHidden(hidden, seen);
}

/** Keeps the items whose country or language isn't hidden. Cheap when nothing is hidden. */
export function withoutHiddenRegions<T>(
    items: readonly T[],
    hidden: ReadonlySet<string>,
    regionOf: (item: T) => string | null | undefined,
): T[] {
    if (!hidden.size) return items.slice();
    return items.filter((item) => !hidden.has(regionKey(regionOf(item))));
}

/** Turns one country (or `none`) on or off. Returns a new sorted list for storing. */
export function setRegionShown(hidden: readonly string[], tag: string, show: boolean): string[] {
    const next = new Set(hidden);
    if (show) next.delete(tag);
    else next.add(tag);
    return [...next].sort();
}

/** Turns every tag of a language on or off together (the language needs nothing stored of its own). */
export function setLanguageShown(hidden: readonly string[], tags: readonly string[], show: boolean): string[] {
    const next = new Set(hidden);
    for (const tag of tags) {
        if (show) next.delete(tag);
        else next.add(tag);
    }
    return [...next].sort();
}

/** Reads a stored list of hidden tags, dropping anything that isn't a string. */
export function hiddenRegionsFrom(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((t): t is string => typeof t === "string" && t.length > 0) : [];
}
