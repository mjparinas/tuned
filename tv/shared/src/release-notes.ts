// What's new in a release (docs/decisions/updates.md#whats-new, docs/decisions/tv-parity.md): plain TypeScript twin of
// :core's ReleaseNotes.kt so both TV apps (Samsung Tizen and Fire TV on Vega OS, where Hermes cannot load tuned-core)
// share the exact same parser, store-safety filter, and TV-relevance filter.
//
// Per Melvin (2026-12-03), GitHub Releases will be deprecated; the repo itself is the source of truth and each build
// bundles its own `{ version, changes }` at build time (offline-first, instant, zero network dependency).

export type ReleaseChangeKind = "new" | "improved" | "fixed";

export interface ReleaseChange {
    readonly kind: ReleaseChangeKind;
    readonly text: string;
}

export interface ReleaseCounts {
    readonly new: number;
    readonly improved: number;
    readonly fixed: number;
}

export type ReleasePlatform = "all" | "tizen" | "vega";

/** Build-time bundled release notes for the installed TV app version. */
export interface BundledWhatsNew {
    readonly version: string;
    readonly changes: readonly ReleaseChange[];
}

export interface ParseReleaseNotesOptions {
    /** Keep only changes relevant to this TV platform ("all" keeps everything). */
    readonly platform?: ReleasePlatform;
    /** Drop lines naming providers, channels, sports brands or non-store installs (store builds rule). */
    readonly storeSafe?: boolean;
}

const ITEM = /^\s*[*-]\s+(.+)$/;
const CREDIT = /\s+by\s+@\S+(\s+in\s+\S+)?\s*$/;
const LINK = /\s+in\s+https?:\/\/\S+\s*$/;
const PR_NUMBER = /\s*\(#\d+\)\s*$/;
const TYPE = /^(\w+)(\([^)]*\))?(!)?:\s*(.+)$/;
const HEADING = /^#{1,3}\s+(.+?)\s*$/;
const UPKEEP = new Set(["build", "chore", "ci", "docs", "style", "test", "tests", "deps"]);

const KIND_ORDER: Record<ReleaseChangeKind, number> = { new: 0, improved: 1, fixed: 2 };

/**
 * Store builds never name a real provider, channel or sports brand, and never promote sideloaded APKs or GitHub
 * releases (AGENTS.md, docs/decisions/premium.md).
 */
const STORE_UNSAFE =
    /\b(github|apk|sideload\w*|espn|nba|nfl|nhl|mlb|ufc|f1|formula\s*1|premier\s+league|champions\s+league|bbc|cnn|hbo|netflix|disney\+?|tivimate|iptv\s+smarters|xciptv)\b/i;

/** Changes that only apply to the website, server admin, or Android phone/tablet features absent on Tizen and Vega. */
const NON_TV_ONLY =
    /(?:^|\s)\/(?:watch|account|admin)\b|\b(website|web\s+player|blog|footer\s+store\s+badges|cloudflare|wrangler|neon\s+db|android\s+auto|google\s+play|play\s+store|play\s+billing|in-app\s+updates?|new\s+versions\s+offered\s+in\s+the\s+app|home\s+screen\s+widgets?|widgets?|picture-in-picture|pip|chromecast|google\s+cast|dlna|offline\s+downloads?|phone\s+only|tablets?|baseline\s+profile|roborazzi|smoke\s+test|decision\s+record)\b/i;

const MENTIONS_TIZEN = /\b(tizen|samsung)\b/i;
const MENTIONS_VEGA = /\b(vega|fire\s*tv|fire\s*os)\b/i;
const MENTIONS_ANDROID_ONLY = /\b(android\s+tv|android|nvidia\s+shield|chromecast\s+with\s+google\s+tv)\b/i;
const MENTIONS_ALL_TVS = /\b(tvs|tv\s+apps|both\s+tvs)\b/i;

function isRelevantForPlatform(text: string, platform: ReleasePlatform): boolean {
    if (platform === "all") return true;
    if (NON_TV_ONLY.test(text)) return false;
    if (MENTIONS_ALL_TVS.test(text)) return true;
    if (platform === "tizen") {
        if (MENTIONS_TIZEN.test(text)) return true;
        if (MENTIONS_VEGA.test(text) || MENTIONS_ANDROID_ONLY.test(text)) return false;
        return true;
    }
    if (platform === "vega") {
        if (MENTIONS_VEGA.test(text)) return true;
        if (MENTIONS_TIZEN.test(text) || MENTIONS_ANDROID_ONLY.test(text)) return false;
        return true;
    }
    return true;
}

function sectionKindFor(heading: string): ReleaseChangeKind | "skip" | null {
    const h = heading.trim().toLowerCase();
    if (h === "new") return "new";
    if (h === "improved" || h === "faster") return "improved";
    if (h === "fixed") return "fixed";
    if (h === "new contributors") return "skip";
    return null;
}

function stripFrontmatter(notes: string): string {
    if (!notes.startsWith("---\n") && !notes.startsWith("---\r\n")) return notes;
    const end = notes.indexOf("\n---", 3);
    if (end < 0) return notes;
    const after = notes.indexOf("\n", end + 4);
    return after < 0 ? "" : notes.slice(after + 1);
}

function capitalizeFirst(s: string): string {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function parseLine(raw: string, sectionKind: ReleaseChangeKind | null): ReleaseChange | null {
    let text = raw.trim().replace(CREDIT, "").replace(LINK, "").replace(PR_NUMBER, "").trim();
    // "@someone made their first contribution" lines are thanks, not changes.
    if (!text || text.startsWith("@")) return null;
    // Dependabot's titles ("Bump the gradle group …", "build(deps): bump …") are upkeep.
    if (/^bump\s/i.test(text)) return null;

    let kind: ReleaseChangeKind;
    const m = TYPE.exec(text);
    if (m) {
        const t = m[1].toLowerCase();
        const scope = m[2] ?? "";
        const rest = m[4];
        if (UPKEEP.has(t) || scope.toLowerCase().includes("deps")) return null;
        kind = t === "feat" ? "new" : t === "fix" ? "fixed" : "improved";
        text = rest.trim();
    } else {
        if (/^(promote|merge)\s/i.test(text)) return null;
        kind = sectionKind ?? "improved";
    }
    if (!text) return null;
    return { kind, text: capitalizeFirst(text) };
}

/**
 * The changes in `notes` (Conventional Commits bullet list or in-repo `devices/site/posts/whats-new/*.md`), new first,
 * then improved, then fixed, each in the order the notes list them. Matches `:core`'s `ReleaseNotes.parse`.
 */
export function parseReleaseNotes(notes: string, options: ParseReleaseNotesOptions = {}): ReleaseChange[] {
    const platform = options.platform ?? "all";
    const storeSafe = options.storeSafe ?? false;
    const body = stripFrontmatter(notes);
    const seen = new Set<string>();
    const out: ReleaseChange[] = [];
    let section: ReleaseChangeKind | "skip" | null = null;

    for (const line of body.split(/\r?\n/)) {
        const h = HEADING.exec(line.trim());
        if (h) {
            section = sectionKindFor(h[1]);
            continue;
        }
        if (section === "skip") continue;
        const m = ITEM.exec(line);
        if (!m) continue;
        const change = parseLine(m[1], section);
        if (!change) continue;
        if (storeSafe && STORE_UNSAFE.test(change.text)) continue;
        if (!isRelevantForPlatform(change.text, platform)) continue;
        const key = `${change.kind}:${change.text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(change);
    }

    return out.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

/** How many of each kind there are, for the header. */
export function countReleaseChanges(changes: readonly ReleaseChange[]): ReleaseCounts {
    let n = 0;
    let improved = 0;
    let fixed = 0;
    for (const c of changes) {
        if (c.kind === "new") n++;
        else if (c.kind === "improved") improved++;
        else fixed++;
    }
    return { new: n, improved, fixed };
}

/** Build-time helper: turn a version's in-repo markdown into the bundled `{ version, changes }` payload. */
export function bundleReleaseNotes(version: string, notes: string, options: ParseReleaseNotesOptions = {}): BundledWhatsNew {
    return {
        version: version.trim(),
        changes: parseReleaseNotes(notes, {
            platform: options.platform ?? "all",
            storeSafe: options.storeSafe ?? true,
        }),
    };
}
