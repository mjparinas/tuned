// Search for the TV apps, the way core/Search.kt does it on Android: lower case, no accents, single spaces, and every
// distinctive word matches a word of the name ("tele que" finds "Télé-Québec"). Articles are optional, apostrophes
// and joined words still match, so "The Santa Clause" finds "EN - The Santa Clause 1 (1994)". Plain TypeScript, with
// no tv/core, so Vega's Hermes bundle takes it on its own (`@tuned/shared/search`).

const ACCENTS: Record<string, string> = {
    à: "a",
    á: "a",
    â: "a",
    ã: "a",
    ä: "a",
    å: "a",
    ā: "a",
    ą: "a",
    æ: "ae",
    ç: "c",
    ć: "c",
    č: "c",
    è: "e",
    é: "e",
    ê: "e",
    ë: "e",
    ē: "e",
    ę: "e",
    ě: "e",
    ì: "i",
    í: "i",
    î: "i",
    ï: "i",
    ī: "i",
    ı: "i",
    ł: "l",
    ñ: "n",
    ń: "n",
    ň: "n",
    ò: "o",
    ó: "o",
    ô: "o",
    õ: "o",
    ö: "o",
    ø: "o",
    ō: "o",
    ő: "o",
    œ: "oe",
    ř: "r",
    ś: "s",
    š: "s",
    ş: "s",
    ș: "s",
    ß: "ss",
    ť: "t",
    ț: "t",
    ù: "u",
    ú: "u",
    û: "u",
    ü: "u",
    ū: "u",
    ů: "u",
    ű: "u",
    ý: "y",
    ÿ: "y",
    ź: "z",
    ż: "z",
    ž: "z",
    ğ: "g",
};

const STOP = new Set([
    "the",
    "a",
    "an",
    "and",
    "of",
    "le",
    "la",
    "les",
    "el",
    "los",
    "las",
    "un",
    "une",
    "der",
    "die",
    "das",
    "und",
    "de",
    "des",
    "du",
    "del",
    "di",
    "il",
    "lo",
]);

/** Whether `normalize` takes accents off here (Hermes builds without Intl may not have it). */
const decomposes = (() => {
    try {
        return "é".normalize("NFD").length === 2;
    } catch {
        return false;
    }
})();

/** "Télé-Québec HD" is "tele quebec hd". */
export function searchText(text: string): string {
    let out = text.toLowerCase();
    out = decomposes ? out.normalize("NFD").replace(/[̀-ͯ]/g, "") : out;
    out = out.replace(/[^\u0000-\u007f]/g, (c) => ACCENTS[c] ?? c);
    // Spaces and punctuation, spelled out rather than \p{L}, which not every TV's engine has.
    return out.replace(/[\s!-/:-@[-`{-~\u00a0-\u00bf\u2000-\u206f\u3000-\u303f\uff01-\uff0f]+/g, " ").trim();
}

function words(text: string): string[] {
    return searchText(text).split(" ").filter(Boolean);
}

function aliases(name: string): string[] {
    const base = words(name);
    const extra = new Set<string>();
    const compact = words(name.replace(/[''`´’‘ʼ]/g, ""));
    if (compact.join(" ") !== base.join(" ")) {
        for (const word of compact) extra.add(word);
    }
    for (let i = 0; i < base.length - 1; i++) {
        extra.add(base[i] + base[i + 1]);
        if (base[i + 1] === "s") extra.add(base[i] + "s");
    }
    let run = "";
    const flush = () => {
        if (run.length >= 2) extra.add(run);
        run = "";
    };
    for (const word of base) {
        if (word.length === 1) run += word;
        else flush();
    }
    flush();
    if (base.length >= 2 && base.length <= 10) extra.add(base.join(""));
    return [...base, ...extra];
}

function joins(word: string, hay: readonly string[]): boolean {
    for (let i = 0; i < hay.length; i++) {
        let joined = "";
        for (let j = i; j < hay.length; j++) {
            joined += hay[j];
            if (joined.startsWith(word)) return true;
            if (joined.length >= word.length) break;
        }
    }
    return false;
}

function wordHits(word: string, hay: readonly string[]): boolean {
    if (hay.some((token) => token.startsWith(word))) return true;
    if (joins(word, hay)) return true;
    if (word.length >= 4 && word.endsWith("s")) {
        const stem = word.slice(0, -1);
        for (let i = 0; i < hay.length - 1; i++) {
            if (hay[i].startsWith(stem) && hay[i + 1] === "s") return true;
        }
    }
    return false;
}

export function contentWords(query: string): string[] {
    const tokens = words(query);
    const content = tokens.filter((word) => !STOP.has(word));
    return content.length ? content : tokens;
}

/** Every word by its start, including articles: filmography keeps this stricter match. */
function matchesAll(query: string, name: string): boolean {
    const need = words(query);
    if (!need.length) return false;
    const text = ` ${searchText(name)}`;
    return need.every((word) => text.includes(` ${word}`));
}

/** A matcher for what was typed. Null when nothing was typed. */
export function matcher(query: string): ((name: string) => boolean) | null {
    if (!words(query).length) return null;
    const content = contentWords(query);
    const joined = content.join("");
    return (name) => {
        const hay = aliases(name);
        return content.every((word) => wordHits(word, hay)) || (joined.length > 0 && wordHits(joined, hay));
    };
}

/** The items whose name matches, in their own order, at most `limit` of them. */
export function search<T>(items: readonly T[], query: string, name: (item: T) => string, limit = 500): T[] {
    const match = matcher(query);
    if (!match) return [];
    const out: T[] = [];
    for (const item of items) {
        if (match(name(item))) out.push(item);
        if (out.length >= limit) break;
    }
    return out;
}

/** The items whose name has every typed word by its start, including articles. */
export function searchAll<T>(items: readonly T[], query: string, name: (item: T) => string, limit = 500): T[] {
    if (!words(query).length) return [];
    const out: T[] = [];
    for (const item of items) {
        if (matchesAll(query, name(item))) out.push(item);
        if (out.length >= limit) break;
    }
    return out;
}
