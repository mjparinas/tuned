// The names and rows of Settings › Countries and languages on the TV apps (Android `Regions.displayName`,
// `RegionSettingsScreen`). Kept apart from `@tuned/shared/regions`, which every list uses, so only the Settings screen
// carries the name tables (the Samsung app's first-paint budget). `@tuned/shared/region-names`.
import { following, groupByLanguage, NO_COUNTRY } from "./regions.ts";
import { searchText } from "./search.ts";

/** Display names for the tags that aren't ISO countries, and English names when the TV can't name one itself. */
const NAMES: Readonly<Record<string, string>> = {
    AF: "Afghanistan",
    AL: "Albania",
    AR: "Arabic",
    AT: "Austria",
    AU: "Australia",
    BE: "Belgium",
    BG: "Bulgaria",
    BR: "Brazil",
    CA: "Canada",
    CH: "Switzerland",
    CN: "China",
    CZ: "Czechia",
    DE: "Germany",
    DK: "Denmark",
    EN: "English",
    ES: "Spain",
    EX: "Ex-Yugoslavia",
    FI: "Finland",
    FR: "France",
    GR: "Greece",
    HK: "Hong Kong",
    HR: "Croatia",
    HU: "Hungary",
    ID: "Indonesia",
    IE: "Ireland",
    IL: "Israel",
    IN: "India",
    IR: "Iran",
    IT: "Italy",
    JP: "Japan",
    KR: "Korea",
    KU: "Kurdish",
    LAT: "Latino",
    MX: "Mexico",
    MY: "Malaysia",
    NL: "Netherlands",
    NO: "Norway",
    NZ: "New Zealand",
    PH: "Philippines",
    PK: "Pakistan",
    PL: "Poland",
    PT: "Portugal",
    RO: "Romania",
    RS: "Serbia",
    RU: "Russia",
    SA: "Saudi Arabia",
    SE: "Sweden",
    SG: "Singapore",
    SK: "Slovakia",
    SO: "Somalia",
    TH: "Thailand",
    TR: "Turkey",
    TW: "Taiwan",
    UA: "Ukraine",
    UK: "United Kingdom",
    US: "United States",
    VN: "Vietnam",
    ZA: "South Africa",
    AFR: "Africa",
    ASIA: "Asia",
    EUR: "Europe",
    NORDIC: "Nordic",
    AE: "United Arab Emirates",
};

/** English names for the languages above, when the TV's `Intl` can't name them. */
const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
    en: "English",
    fr: "French",
    es: "Spanish",
    pt: "Portuguese",
    de: "German",
    it: "Italian",
    nl: "Dutch",
    ar: "Arabic",
    tr: "Turkish",
    ru: "Russian",
    uk: "Ukrainian",
    pl: "Polish",
    el: "Greek",
    ro: "Romanian",
    hu: "Hungarian",
    cs: "Czech",
    sk: "Slovak",
    hr: "Croatian",
    sr: "Serbian",
    bg: "Bulgarian",
    sq: "Albanian",
    sv: "Swedish",
    no: "Norwegian",
    da: "Danish",
    fi: "Finnish",
    fa: "Persian",
    he: "Hebrew",
    ku: "Kurdish",
    ur: "Urdu",
    zh: "Chinese",
    ja: "Japanese",
    ko: "Korean",
    vi: "Vietnamese",
    th: "Thai",
    id: "Indonesian",
    ms: "Malay",
    so: "Somali",
};

type DisplayNames = { of(code: string): string | undefined };

/** `Intl.DisplayNames` where the engine has it (Hermes and Chromium 69 may not), else null. */
function displayNames(locale: string | undefined, type: "region" | "language"): DisplayNames | null {
    if (!locale) return null;
    try {
        const ctor = (Intl as unknown as { DisplayNames?: new (l: string[], o: object) => DisplayNames }).DisplayNames;
        return ctor ? new ctor([locale], { type, fallback: "none" }) : null;
    } catch {
        return null;
    }
}

/** A language's name in the TV's language where it knows it ("Français"), else English, else the code. */
export function languageDisplayName(code: string, locale?: string): string {
    try {
        const name = displayNames(locale, "language")?.of(code);
        if (name && name !== code) return name.charAt(0).toLocaleUpperCase() + name.slice(1);
    } catch {
        // An unknown code: the English name or the code.
    }
    return LANGUAGE_NAMES[code] ?? code.toUpperCase();
}

/** Tags that are areas rather than countries; their English name stands, as Android's strings do. */
const AREAS = new Set(["AFR", "ASIA", "EUR", "NORDIC", "LAT", "EX"]);
/** Tags that name a language, not a country ("AR" is Arabic here, not Argentina). */
const LANGUAGE_TAG_CODES: Readonly<Record<string, string>> = { AR: "ar", EN: "en", KU: "ku" };

/** The name people read for a tag: "Canada", "Latino", `none` excepted (the caller words that one). */
export function regionDisplayName(tag: string, locale?: string): string {
    if (AREAS.has(tag)) return NAMES[tag] ?? tag;
    const lang = LANGUAGE_TAG_CODES[tag];
    if (lang) return languageDisplayName(lang, locale);
    const iso = tag === "UK" ? "GB" : tag;
    if (/^[A-Z]{2}$/.test(iso) && !(locale ?? "").toLowerCase().startsWith("en")) {
        try {
            const name = displayNames(locale, "region")?.of(iso);
            if (name && name !== iso) return name;
        } catch {
            // Fall through to the English name.
        }
    }
    return NAMES[tag] ?? displayNames(locale ?? "en", "region")?.of(iso) ?? tag;
}

/**
 * Whether Settings' search finds a row (Android `Regions.matchesSearch`): case and accents don't matter, the text is
 * anywhere in a name or tag, and a blank search finds everything.
 */
export function regionSearchMatches(query: string, texts: readonly string[]): boolean {
    const q = searchText(query);
    return !q || texts.some((t) => searchText(t).includes(q));
}

/** Tags A to Z by the name people read, then by tag (Android `Regions.sortedByName`). */
export function sortByRegionName(tags: Iterable<string>, name: (tag: string) => string): string[] {
    return [...tags].sort((a, b) => {
        const byName = name(a).localeCompare(name(b), undefined, { sensitivity: "base" });
        return byName || (a < b ? -1 : a > b ? 1 : 0);
    });
}

/** One language's switch on Settings › Countries and languages. */
export interface LanguageRow {
    readonly code: string;
    readonly name: string;
    /** Every tag the switch turns on or off, the following EN included. */
    readonly tags: readonly string[];
    /** The tags that count towards its state (EN, which follows them, left out). */
    readonly countries: readonly string[];
    /** The countries still shown. */
    readonly shown: readonly string[];
    readonly on: boolean;
    /** Some countries on, some off. */
    readonly partial: boolean;
    readonly streams: number;
}

/** One country's switch, `none` last. */
export interface CountryRow {
    readonly tag: string;
    readonly name: string;
    readonly on: boolean;
    readonly streams: number;
}

export interface RegionRows {
    readonly languages: LanguageRow[];
    readonly countries: CountryRow[];
    /** Every tag with a switch, for Hide all. */
    readonly all: string[];
}

/**
 * Settings › Countries and languages, as Android draws it: one switch per language first (on only while every country
 * in it is on), then one per country A to Z with its stream count, and No country last. A hidden tag the playlist no
 * longer has keeps its switch, so it can be turned back on. `query` filters both lists as it's typed.
 */
export function regionRows(
    counts: ReadonlyMap<string, number>,
    hidden: readonly string[],
    names: { region: (tag: string) => string; language: (code: string) => string; none: string },
    query = "",
): RegionRows {
    const hiddenSet = new Set(hidden);
    const all = new Set(counts.keys());
    for (const tag of hidden) all.add(tag);
    const tags = [...all];
    const follow = following(tags);
    const languages: LanguageRow[] = [];
    for (const { code, tags: langTags } of groupByLanguage(tags)) {
        const name = names.language(code);
        if (!regionSearchMatches(query, [...langTags, name])) continue;
        const countries = langTags.filter((t) => !follow.has(t));
        const shown = countries.filter((t) => !hiddenSet.has(t));
        languages.push({
            code,
            name,
            tags: langTags,
            countries,
            shown,
            on: shown.length === countries.length,
            partial: shown.length > 0 && shown.length < countries.length,
            streams: langTags.reduce((n, t) => n + (counts.get(t) ?? 0), 0),
        });
    }
    const countries: CountryRow[] = sortByRegionName(
        tags.filter((t) => t !== NO_COUNTRY && !follow.has(t)),
        names.region,
    )
        .filter((tag) => regionSearchMatches(query, [names.region(tag), tag]))
        .map((tag) => ({ tag, name: names.region(tag), on: !hiddenSet.has(tag), streams: counts.get(tag) ?? 0 }));
    if (all.has(NO_COUNTRY) && regionSearchMatches(query, [names.none])) {
        countries.push({ tag: NO_COUNTRY, name: names.none, on: !hiddenSet.has(NO_COUNTRY), streams: counts.get(NO_COUNTRY) ?? 0 });
    }
    return { languages, countries, all: tags.sort() };
}
