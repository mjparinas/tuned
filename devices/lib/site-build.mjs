// Builds the public website from devices/site/ (docs/decisions/website.md): the landing page, the blog (one page per
// Markdown post, an index per folder), sitemap.xml, llms.txt and features.json. Plain functions with no file access, so
// the test can check them; devices/build-site.mjs reads the sources and writes devices/public/. No dependencies and no
// build step on Cloudflare: the output is committed, and a test fails when it is out of date.

/** Escapes text for HTML. */
export const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Splits `---` frontmatter (simple `key: value` lines) from the body. */
export function parseFrontmatter(text) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
    if (!m) return { data: {}, body: text };
    const data = {};
    for (const line of m[1].split(/\r?\n/)) {
        const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
        if (!kv) continue;
        let v = kv[2].trim();
        if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1);
        data[kv[1]] = v;
    }
    return { data, body: m[2] };
}

/** Inline Markdown: code, images, links, bold, italic. Text is escaped first. */
export function inline(text) {
    const codes = [];
    let s = esc(text).replace(/`([^`]+)`/g, (_, c) => {
        codes.push(c);
        return `\u0000${codes.length - 1}\u0000`;
    });
    s = s
        .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy" />')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
            const external = /^https?:\/\//.test(href) && !href.startsWith("https://www.tunedplayer.com");
            return `<a href="${href}"${external ? ' rel="noopener"' : ""}>${label}</a>`;
        })
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
        .replace(/(^|[^_\w])_([^_\s][^_]*)_(?!\w)/g, "$1<em>$2</em>");
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

const tableRow = (line) =>
    line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());

/** Block Markdown: headings, paragraphs, lists, tables, quotes, rules; lines starting with < pass through as HTML. */
export function markdown(md) {
    const lines = md.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let i = 0;
    const isBlank = (l) => l === undefined || l.trim() === "";
    while (i < lines.length) {
        const line = lines[i];
        if (isBlank(line)) {
            i++;
            continue;
        }
        const h = /^(#{1,4})\s+(.*)$/.exec(line);
        if (h) {
            const level = Math.max(2, h[1].length); // the page's title is the only h1
            const id = slug(h[2]);
            out.push(`<h${level} id="${id}">${inline(h[2])}</h${level}>`);
            i++;
            continue;
        }
        // A fenced code block (```), kept exactly as written and escaped. It scrolls sideways on a phone, so, like a
        // table, it can take focus and has a name, letting a keyboard scroll it too (WCAG 2.1.1).
        if (/^```/.test(line)) {
            const code = [];
            i++;
            while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
            i++;
            out.push(`<pre tabindex="0" role="region" aria-label="Code"><code>${esc(code.join("\n"))}</code></pre>`);
            continue;
        }
        if (/^\s*</.test(line)) {
            while (i < lines.length && !isBlank(lines[i])) out.push(lines[i++]);
            continue;
        }
        if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
            out.push("<hr />");
            i++;
            continue;
        }
        if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
            const head = tableRow(line);
            const aligns = tableRow(lines[i + 1]).map((c) => (c.endsWith(":") ? (c.startsWith(":") ? "center" : "right") : ""));
            i += 2;
            const rows = [];
            while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(tableRow(lines[i++]));
            // A table whose top-left cell is empty has row headings in its first column (the comparisons' "Platforms",
            // "Price" and so on), so those are <th scope="row"> and the empty corner is a plain cell: a heading with no
            // text reads as nothing to a screen reader (WCAG 1.3.1, 2026-11-20 audit). The box scrolls sideways on a
            // phone, so it can take focus and has a name, letting a keyboard scroll it too (2.1.1).
            const rowHeads = head[0] === "";
            const cell = (tag, c, j, scope) =>
                `<${tag}${scope ? ` scope="${scope}"` : ""}${aligns[j] ? ` style="text-align:${aligns[j]}"` : ""}>${inline(c)}</${tag}>`;
            const headCell = (c, j) => (c === "" ? cell("td", c, j) : cell("th", c, j, "col"));
            const bodyCell = (c, j) => (rowHeads && j === 0 ? cell("th", c, j, "row") : cell("td", c, j));
            out.push(
                `<div class="table" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head.map(headCell).join("")}</tr></thead><tbody>` +
                    rows.map((r) => `<tr>${r.map(bodyCell).join("")}</tr>`).join("") +
                    "</tbody></table></div>",
            );
            continue;
        }
        const list = /^\s*([-*]|\d+\.)\s+/.exec(line);
        if (list) {
            const ordered = /\d/.test(list[1]);
            const items = [];
            while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
                let item = lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, "");
                while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i]))
                    item += ` ${lines[i++].trim()}`;
                items.push(`<li>${inline(item)}</li>`);
            }
            out.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`);
            continue;
        }
        if (/^>\s?/.test(line)) {
            const quote = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ""));
            out.push(`<blockquote>${markdown(quote.join("\n"))}</blockquote>`);
            continue;
        }
        const para = [];
        while (i < lines.length && !isBlank(lines[i]) && !/^(#{1,4}\s|\s*<|\s*\||\s*([-*]|\d+\.)\s+|>)/.test(lines[i]))
            para.push(lines[i++].trim());
        if (para.length === 0) para.push(lines[i++].trim());
        out.push(`<p>${inline(para.join(" "))}</p>`);
    }
    return out.join("\n");
}

/** A URL-safe slug. */
export const slug = (s) =>
    String(s)
        .toLowerCase()
        .replace(/<[^>]+>/g, "")
        .replace(/&[a-z]+;/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-11-19" -> "November 19, 2026". */
export function longDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** What each kind of post is called in the blog's sections, in the order they appear on the help-desk index. */
export const KINDS = [
    {
        kind: "guide",
        title: "Guides",
        blurb: "Getting set up, and getting the most out of Tuned.",
        pageTitle: "IPTV player guides for Tuned: Xtream Codes, M3U, EPG and more",
        description:
            "Step-by-step guides for Tuned: add an Xtream Codes, M3U or MAC portal playlist, set up the TV guide (EPG), fix buffering, and set up Android TV.",
    },
    {
        kind: "release",
        title: "What's new",
        blurb: "What changed in each release of Tuned, and when.",
        pageTitle: "What's new in Tuned: release notes",
        description:
            "Every release of Tuned, the IPTV player for Android phones, tablets and Android TV: what's new, what's faster and what was fixed, with dates.",
    },
    {
        kind: "compare",
        title: "Comparisons",
        blurb: "How Tuned compares with other IPTV players.",
        pageTitle: "Tuned vs other IPTV players: 20 comparisons",
        description:
            "Tuned compared with TiviMate, IPTV Smarters Pro, OTT Navigator, Kodi and 16 more IPTV players: platforms, guide, recording, casting and price, with sources.",
    },
    {
        kind: "roundup",
        title: "Best picks",
        blurb: "The best IPTV players and alternatives, compared.",
        pageTitle: "Best IPTV player picks for Android TV",
        description: "The best IPTV players for Android TV and the best TiviMate alternatives, each compared feature by feature.",
    },
];
const kindTitle = (kind) => KINDS.find((k) => k.kind === kind)?.title ?? kind.charAt(0).toUpperCase() + kind.slice(1);

/**
 * How many posts the blog index shows per kind, and which paths to prefer (popular / start-here) before date order.
 * Folder pages still list every post.
 */
export const INDEX_PREVIEW = {
    guide: {
        limit: 3,
        prefer: [
            "guides/set-up-iptv-on-tv.md",
            "guides/add-xtream-codes-playlist.md",
            "guides/add-m3u-playlist.md",
            "guides/add-mac-portal.md",
            "guides/buffering.md",
            "guides/sign-in-on-tv-with-phone.md",
        ],
    },
    release: { limit: 3, prefer: [] },
    compare: {
        limit: 3,
        prefer: ["vs/tivimate.md", "vs/iptv-smarters-pro.md", "vs/ott-navigator.md", "vs/kodi.md", "vs/iptv-pro.md", "vs/uhf.md"],
    },
    roundup: { limit: 4, prefer: [] },
};

/** Posts for one kind on the blog index: preferred paths first, then by date, capped. */
export function indexPreview(list, kind) {
    const conf = INDEX_PREVIEW[kind] ?? { limit: 3, prefer: [] };
    const prefer = conf.prefer ?? [];
    const rank = (p) => {
        const i = prefer.indexOf(p.path);
        return i === -1 ? prefer.length : i;
    };
    const sorted = [...list].sort((a, b) => rank(a) - rank(b) || byDate(a, b));
    // Empty release blurbs stay off the front page when something with a real change exists.
    if (kind === "release") {
        const withChange = sorted.filter((p) => cardBlurb(p));
        const pool = withChange.length ? withChange : sorted;
        return pool.slice(0, conf.limit);
    }
    return sorted.slice(0, conf.limit);
}

const HOLLOW_RELEASE = /^Tuned [\d.]+, the IPTV player for Android and Android TV, is out\.?\s*$/i;
const RELEASE_OPENER = /^Tuned [\d.]+, the IPTV player for Android and Android TV, is out\.\s*/i;
const MAINTENANCE_RELEASE = /^A small release with no changes that affect watching\.?$/i;

/** Card copy: strip the release SEO opener; empty when a release has nothing useful to say. */
export function cardBlurb(p) {
    if (p.kind !== "release") return p.description;
    const stripped = String(p.description ?? "")
        .replace(RELEASE_OPENER, "")
        .trim();
    if (!stripped || HOLLOW_RELEASE.test(p.description) || MAINTENANCE_RELEASE.test(stripped)) return "";
    return stripped;
}

/** A post from its source path (relative to site/posts, like "whats-new/tuned-1-13.md") and text. */
export function readPost(path, text) {
    const { data, body } = parseFrontmatter(text);
    const parts = path.replace(/\.md$/, "").split("/");
    const url = `/blog/${parts.join("/")}/`;
    for (const key of ["title", "description", "date"]) if (!data[key]) throw new Error(`${path}: frontmatter needs ${key}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) throw new Error(`${path}: date must be YYYY-MM-DD`);
    if (data.updated && !/^\d{4}-\d{2}-\d{2}$/.test(data.updated)) throw new Error(`${path}: updated must be YYYY-MM-DD`);
    const kind = data.kind || "post";
    return {
        ...data,
        kind,
        path,
        url,
        folder: parts.slice(0, -1).join("/"),
        html: markdown(body),
        ...(kind === "release" ? { changes: parseReleaseChanges(body) } : {}),
    };
}

/** Newest first, then by title. */
export const byDate = (a, b) =>
    b.date.localeCompare(a.date) ||
    (b.version ?? "").localeCompare(a.version ?? "", undefined, { numeric: true }) ||
    a.title.localeCompare(b.title);

// ---------------------------------------------------------------- Release posts

const DROP_TYPES = new Set(["ci", "test", "docs", "chore", "build", "refactor", "style", "revert"]);
// Work that only the developer or the server's admin sees.
const BEHIND_THE_SCENES =
    /\b(admin|cloudflare|wrangler|github|ci|decision record|smoke test|lint|baseline profile|commit hash)\b|^promote |^bring main|^bring the what's new|^bump |^merge |first contribution/i;

/** One line of GitHub's generated notes or `git log` ("* feat: x (#1) by @y in url") as { type, text }, or null. */
export function noteLine(line) {
    const m = /^\s*[*-]\s+(.*?)(?:\s+by\s+@\S+(?:\s+in\s+\S+)?)?(?:\s+in\s+https?:\/\/\S+)?\s*$/.exec(line);
    if (!m || /made their first contribution/.test(m[1])) return null;
    const cleaned = m[1].replace(/\s*\(#\d+\)\s*$/, "").trim();
    if (!cleaned || cleaned.startsWith("@")) return null;
    const typed = /^(\w+)(?:\([^)]*\))?!?:\s*(.*)$/.exec(cleaned);
    const type = typed ? typed[1].toLowerCase() : "feat";
    const text = (typed ? typed[2] : cleaned).trim();
    if (DROP_TYPES.has(type) || BEHIND_THE_SCENES.test(text) || !text) return null;
    return { type, text: text.charAt(0).toUpperCase() + text.slice(1) };
}

const RELEASE_SECTION_KIND = {
    new: "new",
    improved: "improved",
    changed: "improved",
    faster: "improved",
    fixed: "fixed",
};

const plainInline = (text) =>
    text
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1$2")
        .replace(/(^|[^_\w])_([^_\s][^_]*)_(?!\w)/g, "$1$2")
        .trim();

/**
 * Structured changes from a release post's Markdown body: `## New`, `## Improved` / `## Changed` / `## Faster`, and
 * `## Fixed` bullet items as `{ kind: "new" | "improved" | "fixed", text }`, ordered new, improved, fixed.
 */
export function parseReleaseChanges(body) {
    const order = { new: 0, improved: 1, fixed: 2 };
    const changes = [];
    let kind = null;
    for (const raw of String(body ?? "")
        .replace(/\r\n/g, "\n")
        .split("\n")) {
        const h = /^##\s+(.+?)\s*$/.exec(raw);
        if (h) {
            kind = RELEASE_SECTION_KIND[h[1].toLowerCase()] ?? null;
            continue;
        }
        if (!kind) continue;
        const item = /^\s*[-*]\s+(.+)$/.exec(raw);
        if (!item) continue;
        const text = plainInline(item[1]);
        if (text) changes.push({ kind, text });
    }
    return changes.sort((a, b) => order[a.kind] - order[b.kind]);
}

/** Structured release notes for `/releases.json`, newest version first. */
export function releasesJson(posts) {
    const releases = posts
        .filter((p) => p.kind === "release" && p.version)
        .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }) || b.date.localeCompare(a.date))
        .map((p) => ({
            version: p.version,
            date: p.date,
            changes: p.changes ?? parseReleaseChanges(p.body),
        }));
    return `${JSON.stringify({ releases }, null, 2)}\n`;
}

/** "v1.13.0" -> "1.13.0"; "v1.1.0-build.4" -> "1.1.0". */
export const versionOf = (tag) => tag.replace(/^v/, "").split("-")[0];

/** The post's file path, under site/posts, for a release tag: whats-new/tuned-1-13-0.md. */
export const releasePostPath = (tag) => `whats-new/tuned-${versionOf(tag).replace(/\./g, "-")}.md`;

/** The Markdown post for a release, from GitHub's generated notes. `intro` is an optional hand-written opening. */
export function releasePost({ tag, date, notes, intro }) {
    const version = versionOf(tag);
    const lines = notes.split("\n").map(noteLine).filter(Boolean);
    const groups = [
        ["New", lines.filter((l) => l.type === "feat")],
        ["Faster", lines.filter((l) => l.type === "perf")],
        ["Fixed", lines.filter((l) => !["feat", "perf"].includes(l.type))],
    ].filter(([, items]) => items.length);
    const counts = [
        groups.find(([g]) => g === "New") && `${groups.find(([g]) => g === "New")[1].length} new`,
        groups.find(([g]) => g === "Faster") && "faster",
        groups.find(([g]) => g === "Fixed") && `${groups.find(([g]) => g === "Fixed")[1].length} fixed`,
    ].filter(Boolean);
    const lead = intro?.trim() || `Tuned ${version} is out${counts.length ? `: ${counts.join(", ")}` : ""}.`;
    const description = releaseDescription(version, lead, lines).replace(/"/g, "'");
    const body = groups.map(([g, items]) => `## ${g}\n\n${items.map((l) => `- ${l.text}`).join("\n")}`).join("\n\n");
    return `---\ntitle: What's new in Tuned ${version}\ndescription: "${description}"\ndate: ${date}\nkind: release\nversion: ${version}\n---\n\n${lead}\n\n${body}${body ? "\n" : ""}`;
}

/**
 * A release post's search description: the opening sentence, then the first changes until about 155 characters, so a
 * patch release reads "Tuned 2.0.1 for Android fixes …" rather than "9 fixed".
 */
export function releaseDescription(version, lead, lines) {
    let d = firstSentence(lead);
    if (/ is out(: [^.]*)?\.$/.test(d)) d = `Tuned ${version}, the IPTV player for Android and Android TV, is out.`;
    for (const l of lines) {
        const next = `${d} ${l.text.replace(/\.$/, "")}.`;
        if (next.length > 158) break;
        d = next;
    }
    // A release with no user-facing lines must still say so, never a hollow "is out." alone.
    if (!lines.length && /is out\.$/.test(d)) {
        d = `Tuned ${version}, the IPTV player for Android and Android TV, is out. A small release with no changes that affect watching.`;
    }
    return d;
}
const firstSentence = (lead) => lead.split(/(?<=\.)\s/)[0];

// ---------------------------------------------------------------- Pages

const ICONS = {
    playlist: '<path d="M4 6h12M4 11h12M4 16h7"/><path d="M17 14v6l4-3z" fill="currentColor" stroke="none"/>',
    live: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m8 2 4 4 4-4"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none"/>',
    tv: '<rect x="2" y="5" width="20" height="13" rx="2"/><path d="M8 21h8"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.5 3-5.5 6-5.5s5.4 2 6 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.6c2.3.3 4 2 4.5 4.9"/>',
    lock: '<rect x="4" y="10.5" width="16" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
};
export const icon = (name, size = 22) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const PLAY_LOGO =
    '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="#4285F4" d="M3.6 1.8 13.5 12l-9.9 10.2c-.4-.2-.6-.6-.6-1.1V2.9c0-.5.2-.9.6-1.1z"/><path fill="#34A853" d="M3.6 1.8c.3-.2.8-.2 1.2.1l11.9 6.8-3.2 3.3z"/><path fill="#EA4335" d="m13.5 12 3.2 3.3-11.9 6.8c-.4.3-.9.3-1.2.1z"/><path fill="#FBBC04" d="m16.7 8.7 3.7 2.1c.9.5.9 1.9 0 2.4l-3.7 2.1-3.2-3.3z"/></svg>';
const TV_LOGO =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>';
const FIRE_TV_LOGO =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/></svg>';
const APPLE_LOGO =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M16.37 1.43c0 1.14-.49 2.27-1.18 3.08-.74.9-1.99 1.57-2.99 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.57-2.27 1.21-2.98.8-.94 2.14-1.64 3.25-1.68.03.13.05.28.05.43zm4.56 15.71c-.03.07-.46 1.58-1.52 3.12-.94 1.34-1.94 2.71-3.43 2.71-1.52 0-1.9-.88-3.63-.88-1.7 0-2.3.91-3.67.91-1.38 0-2.33-1.26-3.43-2.8-1.29-1.82-2.32-4.63-2.32-7.28 0-4.28 2.8-6.55 5.55-6.55 1.45 0 2.68.95 3.6.95.87 0 2.22-1.01 3.9-1.01.61 0 2.89.06 4.37 2.19-.13.09-2.38 1.37-2.38 4.19 0 3.26 2.85 4.42 2.96 4.45z"/></svg>';
const ANDROID_LOGO =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M17.6 9.48 19.44 6.3a.38.38 0 0 0-.66-.38l-1.86 3.22a11.5 11.5 0 0 0-9.84 0L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52M7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5m10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5"/></svg>';

/** The store badges, in the stores' standard black style; a store without a listing yet shows "Soon". */
export function storeBadges(site, place) {
    const badge = (href, store, small, big, logo, cta) => {
        const body = `${logo}<span class="badge-text"><small>${small}</small><b>${big}</b></span>`;
        if (href) return `<a class="store-badge" href="${href}" rel="noopener" data-cta="${cta}-${place}">${body}</a>`;
        return `<span class="store-badge soon" role="img" aria-label="${esc(store)}: coming soon"><span aria-hidden="true" class="badge-inner">${body}</span><span class="soon-pill" aria-hidden="true">Soon</span></span>`;
    };
    return `<div class="badges">
${badge(site.stores.googlePlay, "Google Play", "GET IT ON", "Google Play", PLAY_LOGO, "google-play")}
${badge(site.stores.samsungTv, "Samsung TV", "COMING TO", "Samsung TV", TV_LOGO, "samsung-tv")}
${badge(site.stores.fireTv, "Fire TV", "COMING TO", "Fire TV", FIRE_TV_LOGO, "fire-tv")}
${badge(site.stores.appStore, "App Store for iOS", "Download on the", "App Store", APPLE_LOGO, "app-store")}
</div>`;
}

/** The main download button: Google Play (Melvin, 2026-12-02: no more GitHub APK link). */
export const downloadButton = (site, place, label = "Get it on Google Play") =>
    `<a class="button big" href="${site.stores.googlePlay}" rel="noopener" data-cta="google-play-${place}">${ANDROID_LOGO}<span>${label}</span></a>`;

/** The call to action under every post and at the foot of the landing page. No version number (Melvin, 2026-11-30). */
export function ctaCard(site, place) {
    return `<section class="cta-card" aria-labelledby="cta-${place}">
<img src="/icon.svg" alt="" width="64" height="64" />
<div>
<h2 id="cta-${place}">Get Tuned on Google Play</h2>
<p>Your playlist, tuned in. Free on Android phones, tablets and Android TV — with no ads.</p>
<div class="actions">${downloadButton(site, place)}</div>
<p class="fine">Available on Google Play for Android phones, tablets and Android TV. Samsung TV, Fire TV and iOS are coming soon.</p>
</div>
</section>`;
}

/** Whether a main-nav href is the page the person is on. */
export const navIsCurrent = (href, path = "") => {
    if (!path) return false;
    if (href === "/blog/guides/" || href === "/blog/guides") return path === "/blog/guides/" || path.startsWith("/blog/guides/");
    // Guides has its own header link, so it isn't marked as Blog.
    if (href === "/blog/" || href === "/blog") return (path === "/blog/" || path.startsWith("/blog/")) && !path.startsWith("/blog/guides/");
    if (href === "/account") return path === "/account" || path.startsWith("/account/");
    if (href === "/simulator/") return path === "/simulator/" || path === "/simulator";
    return false;
};

/** The header every page of the website shares: the landing page, the blog, and the account and sign-in pages. */
export const siteHeader = (site, path = "") => {
    const link = (href, label) => `<a href="${href}"${navIsCurrent(href, path) ? ' aria-current="page"' : ""}>${label}</a>`;
    return `<header class="top">
<nav class="wrap nav" aria-label="Main">
<a class="logo" href="/"><img src="/icon.svg" alt="" width="36" height="36" /><span>${site.name}</span></a>
<div class="links">
${link("/#features", "Features")}
${link("/simulator/", "Simulator")}
${link("/blog/guides/", "Guides")}
${link("/blog/", "Blog")}
${link("/account", "Account")}
</div>
<details class="nav-menu">
<summary>Menu</summary>
<div class="nav-menu-panel">
${link("/#features", "Features")}
${link("/simulator/", "Simulator")}
${link("/blog/guides/", "Guides")}
${link("/blog/", "Blog")}
${link("/account", "Account")}
</div>
</details>
<a class="button small" href="${site.stores.googlePlay}" rel="noopener" data-cta="google-play-header">Download</a>
</nav>
</header>`;
};

/** The footer every page shares. */
export const siteFooter = (site) => `<footer class="foot">
<div class="wrap foot-grid">
<div>
<a class="logo" href="/"><img src="/icon.svg" alt="" width="32" height="32" /><span>${site.name}</span></a>
<p>Your playlist, tuned in. Tuned doesn't sell or include any channels — bring one from your TV provider or a Plex, Jellyfin or Emby server.</p>
${storeBadges(site, "footer")}
</div>
<nav aria-label="Tuned"><h2>Tuned</h2><a href="/#features">Features</a><a href="/simulator/">Try it in your browser</a><a href="/blog/whats-new/">What's new</a><a href="${site.stores.googlePlay}" rel="noopener" data-cta="google-play-footer-nav">Google Play</a></nav>
<nav aria-label="Help"><h2>Help</h2><a href="/blog/guides/">Guides</a><a href="/blog/vs/">Compare IPTV players</a><a href="/blog/">Blog</a><a href="/account">Your Tuned account</a><a href="/devices">Lost your devices?</a><a href="${site.privacy}" rel="noopener">Privacy</a></nav>
</div>
<p class="wrap copy" aria-label="Other sites"><a href="https://everydaypane.com/">Everydaypane</a> · <a href="https://www.getliftsmith.com/">Liftsmith</a> · <a href="https://www.gradelings.com/">Gradelings</a> · <a href="https://jetsiege.com/">Jet Siege</a> · <a href="https://todaywecould.com/">Today We Could</a></p>
<p class="wrap copy">© 2026 ${site.name}. Android, Google Play and the Google Play logo are trademarks of Google LLC. Apple, the Apple logo and App Store are trademarks of Apple Inc. Amazon and Fire TV are trademarks of Amazon.com, Inc. Samsung is a trademark of Samsung Electronics.</p>
</footer>`;

/**
 * /chrome.js, for the hand-written pages (account, TV sign-in, devices, provider check, signed in): each includes it
 * twice, `<script src="/chrome.js" data-part="header"></script>` first thing in <body> and `data-part="footer"` last,
 * and it writes the same header and footer as the generated pages in place, before the page draws.
 */
export function chromeScript(site) {
    const parts = { header: siteHeader(site), footer: siteFooter(site) };
    return `// Generated by devices/build-site.mjs (docs/decisions/website.md): the site's shared header and footer.
(() => {
    const parts = ${JSON.stringify(parts)};
    const me = document.currentScript;
    const html = me && parts[me.dataset.part];
    if (!html) return;
    me.insertAdjacentHTML("afterend", html);
    if (me.dataset.part !== "header") return;
    const root = me.nextElementSibling;
    if (!root) return;
    const path = location.pathname;
    for (const a of root.querySelectorAll(".links a[href], .nav-menu-panel a[href]")) {
        const href = a.getAttribute("href");
        if ((href === "/blog/guides/" || href === "/blog/guides") && (path === "/blog/guides/" || path.startsWith("/blog/guides/"))) {
            a.setAttribute("aria-current", "page");
        }
        if (
            (href === "/blog/" || href === "/blog") &&
            (path === "/blog/" || path.startsWith("/blog/")) &&
            !path.startsWith("/blog/guides/")
        ) {
            a.setAttribute("aria-current", "page");
        }
        if (href === "/account" && (path === "/account" || path.startsWith("/account/"))) {
            a.setAttribute("aria-current", "page");
        }
        if (href === "/simulator/" && (path === "/simulator/" || path === "/simulator")) {
            a.setAttribute("aria-current", "page");
        }
    }
})();
`;
}

/** The picture shared links show (1200 by 630, the size Open Graph and X expect). */
export const OG_IMAGE = { src: "/img/og.png", width: 1200, height: 630, alt: "Tuned, the IPTV player for Android, on a phone and a TV" };

/** BreadcrumbList structured data from [name, path] pairs, starting at the home page. */
export const breadcrumbs = (site, trail) => ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [["Home", "/"], ...trail].map(([name, path], i) => ({
        "@type": "ListItem",
        position: i + 1,
        name,
        item: `${site.url}${path}`,
    })),
});

/**
 * The <title> for a post: `seoTitle` from the frontmatter when the heading alone doesn't say what people search for,
 * and for comparisons "Tuned vs X: features and price compared".
 */
export const postTitle = (post) => post.seoTitle || (post.kind === "compare" ? `${post.title}: features and price compared` : post.title);

/** The whole page around a body. */
export function layout(
    site,
    {
        title,
        description,
        path,
        body,
        type = "website",
        jsonLd = [],
        fullTitle = false,
        image = OG_IMAGE,
        published,
        modified,
        noindex = false,
        modules = [],
        styles = [],
    },
) {
    const url = `${site.url}${path}`;
    // The tab and search result title: the name is added unless the title already says it.
    const pageTitle = fullTitle || title.includes(site.name) ? title : `${title} · ${site.name}`;
    const article =
        type === "article" && published
            ? `<meta property="article:published_time" content="${published}" />\n<meta property="article:modified_time" content="${modified ?? published}" />\n`
            : "";
    const ld = jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n");
    return `<!doctype html>
<!-- Generated by devices/build-site.mjs from devices/site/. Edit the sources and run: node devices/build-site.mjs -->
<html lang="en-CA">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(description)}" />
${noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${url}" />\n<link rel="describedby" href="/llms.txt" />`}
<meta property="og:type" content="${type}" />
<meta property="og:site_name" content="${site.name}" />
<meta property="og:locale" content="en_CA" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${site.url}${image.src}" />
<meta property="og:image:width" content="${image.width}" />
<meta property="og:image:height" content="${image.height}" />
<meta property="og:image:alt" content="${esc(image.alt)}" />
${article}<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${site.url}${image.src}" />
<meta name="twitter:image:alt" content="${esc(image.alt)}" />
<meta name="theme-color" content="#fcfaff" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#121018" media="(prefers-color-scheme: dark)" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" href="/icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<link rel="alternate" type="application/rss+xml" title="${site.name} blog" href="/blog/feed.xml" />
<link rel="stylesheet" href="/site.css" />
<link rel="stylesheet" href="/web.css" />
${styles.map((href) => `<link rel="stylesheet" href="${href}" />\n`).join("")}${ld}
</head>
<body class="web">
<a class="skip" href="#main">Skip to the content</a>
${siteHeader(site, path)}
<main id="main">
${body}
</main>
${siteFooter(site)}
<script src="/beacon.js" defer></script>
${modules.map((src) => `<script type="module" src="${src}"></script>\n`).join("")}</body>
</html>
`;
}

/**
 * Every post's top picture when its Markdown has none (Melvin, 2026-11-27: "ensure that every post has a hero image",
 * "blog previews should ALWAYS have an image showing"): release posts (release.yml writes them) share What's new's
 * picture, and any other post the blog's. Both are drawn like the others, from `devices/site/blog-images.mjs`.
 */
export const DEFAULT_COVERS = {
    release: {
        src: "/blog/img/posts/whats-new.jpg",
        alt: "What's new in Tuned: Live TV on a phone and the TV guide on a TV, beside New, Faster and Fixed",
        width: 1200,
        height: 760,
    },
    other: {
        src: "/blog/img/posts/blog.jpg",
        alt: "Tuned, the IPTV player for your own playlists, showing Live TV on a TV and the guide on a phone",
        width: 1200,
        height: 760,
    },
};

/**
 * A post's own top picture (`<figure class="cover">` first in its Markdown; docs/decisions/website.md › The blog), as
 * `{ src, width, height, alt }`, or null when the Markdown has none.
 */
export function coverOf(post) {
    const m = /<figure class="cover"><img src="([^"]+)" alt="([^"]*)" width="(\d+)" height="(\d+)"/.exec(post.html ?? "");
    if (!m) return null;
    const alt = m[2]
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
    return { src: m[1], alt, width: Number(m[3]), height: Number(m[4]) };
}

/**
 * The picture a post's page opens with, its card shows and shared links show (`og:image`): its own cover, or the
 * default for its kind, so it is never missing.
 */
export const heroOf = (post) => coverOf(post) ?? (post.kind === "release" ? DEFAULT_COVERS.release : DEFAULT_COVERS.other);

const coverFigure = (c) =>
    `<figure class="cover"><img src="${c.src}" alt="${esc(c.alt)}" width="${c.width}" height="${c.height}"></figure>`;

/** A card linking to a post. */
// `level` is the card's heading level: 3 under a section's h2, 2 straight under a folder page's h1, so headings never
// skip a level (WCAG 1.3.1, 2026-11-20 audit). `showKind` is off inside a kind section (the h2 already names it).
export const postCard = (p, level = 3, { showKind = true } = {}) => {
    const blurb = cardBlurb(p);
    const kind = showKind ? `<span class="kind">${esc(kindTitle(p.kind))}</span>` : "";
    const body = blurb ? `<p>${esc(blurb)}</p>` : p.kind === "release" ? "" : `<p>${esc(p.description)}</p>`;
    // The picture repeats what the heading says, so it is hidden from screen readers (alt="").
    const hero = heroOf(p);
    const thumb = `<img class="thumb" src="${hero.src}" alt="" width="${hero.width}" height="${hero.height}" loading="lazy">`;
    return `<li class="post-card"><a href="${p.url}">${thumb}${kind}<h${level}>${esc(p.title)}</h${level}>${body}<time datetime="${p.date}">${longDate(p.date)}</time></a></li>`;
};

/** A post's own page. */
export function postPage(site, post, { related = [] } = {}) {
    const section = KINDS.find((k) => k.kind === post.kind);
    const crumbs = [`<a href="/blog/">Blog</a>`];
    const trail = [["Blog", "/blog/"]];
    if (post.folder) {
        crumbs.push(`<a href="/blog/${post.folder}/">${esc(section?.title ?? post.folder)}</a>`);
        trail.push([section?.title ?? post.folder, `/blog/${post.folder}/`]);
    }
    trail.push([post.title, post.url]);
    const body = `<article class="wrap post">
<nav class="crumbs" aria-label="Breadcrumb">${crumbs.join(' <span aria-hidden="true">›</span> ')}</nav>
<h1>${esc(post.title)}</h1>
<p class="meta"><time datetime="${post.date}">${longDate(post.date)}</time>${post.updated && post.updated !== post.date ? ` · Updated <time datetime="${post.updated}">${longDate(post.updated)}</time>` : ""}</p>
<div class="prose">
${coverOf(post) ? "" : `${coverFigure(heroOf(post))}\n`}${post.html}
</div>
${ctaCard(site, "post")}
${related.length ? `<section aria-labelledby="more"><h2 id="more" class="section-title">More from the blog</h2><ul class="post-grid">${related.map((p) => postCard(p)).join("\n")}</ul></section>` : ""}
</article>`;
    const hero = heroOf(post);
    return layout(site, {
        image: hero,
        title: postTitle(post),
        description: post.description,
        path: post.url,
        type: "article",
        published: post.date,
        modified: post.updated,
        body,
        jsonLd: [
            {
                "@context": "https://schema.org",
                "@type": "BlogPosting",
                headline: post.title,
                description: post.description,
                datePublished: post.date,
                dateModified: post.updated ?? post.date,
                inLanguage: "en-CA",
                url: `${site.url}${post.url}`,
                mainEntityOfPage: { "@type": "WebPage", "@id": `${site.url}${post.url}` },
                image: `${site.url}${hero.src}`,
                articleSection: section?.title,
                isPartOf: { "@type": "Blog", name: `${site.name} blog`, url: `${site.url}/blog/` },
                author: { "@type": "Organization", name: site.name, url: site.url },
                publisher: {
                    "@type": "Organization",
                    name: site.name,
                    logo: { "@type": "ImageObject", url: `${site.url}/apple-touch-icon.png` },
                },
            },
            breadcrumbs(site, trail),
        ],
    });
}

/** Jump links under the blog index lede: set up, changelog, compare, and the feed. */
const blogIntents = () => `<nav class="blog-intents" aria-label="Browse the blog">
<a href="#k-guide">Set up</a>
<a href="#k-release">What's new</a>
<a href="#k-compare">Compare</a>
<a href="/blog/feed.xml">RSS</a>
</nav>`;

/** The blog's front page (help desk: guides first, curated previews) or one folder's page. */
export function indexPage(site, { posts, folder }) {
    const sorted = [...posts].sort(byDate);
    let title,
        description,
        pageTitle,
        metaDescription,
        sections,
        intents = "";
    if (folder) {
        const kind = sorted[0]?.kind;
        const meta = KINDS.find((k) => k.kind === kind);
        title = meta?.title ?? folder;
        description = meta?.blurb ?? `${title} from the ${site.name} blog.`;
        pageTitle = meta?.pageTitle ?? `${title} · Blog`;
        metaDescription = meta?.description ?? description;
        sections = `<ul class="post-grid">${sorted.map((p) => postCard(p, 2, { showKind: false })).join("\n")}</ul>`;
    } else {
        title = "Blog";
        description = `Set up ${site.name}, compare IPTV players, and see what changed in each release.`;
        pageTitle = `${site.name} blog: IPTV player guides, comparisons and release notes`;
        metaDescription = `Guides to setting up IPTV on Android and Android TV, honest comparisons with 20 other IPTV players, and what's new in each release of ${site.name}.`;
        intents = blogIntents();
        const kinds = [...KINDS.map((k) => k.kind), ...new Set(sorted.map((p) => p.kind))].filter((k, i, a) => a.indexOf(k) === i);
        sections = kinds
            .map((kind) => {
                const list = sorted.filter((p) => p.kind === kind);
                if (!list.length) return "";
                const meta = KINDS.find((k) => k.kind === kind);
                const folderOf = list[0].folder;
                const preview = indexPreview(list, kind);
                const all =
                    folderOf && list.every((p) => p.folder === folderOf)
                        ? `<a class="more" href="/blog/${folderOf}/">All ${esc(kindTitle(kind).toLowerCase())} ›</a>`
                        : "";
                return `<section aria-labelledby="k-${kind}"><div class="section-head"><h2 id="k-${kind}" class="section-title">${esc(kindTitle(kind))}</h2>${all}</div>${meta ? `<p class="lede">${esc(meta.blurb)}</p>` : ""}<ul class="post-grid">${preview
                    .map((p) => postCard(p, 3, { showKind: false }))
                    .join("\n")}</ul></section>`;
            })
            .join("\n");
    }
    const path = folder ? `/blog/${folder}/` : "/blog/";
    const crumbs = folder ? `<nav class="crumbs" aria-label="Breadcrumb"><a href="/blog/">Blog</a></nav>` : "";
    const body = `<div class="wrap blog">
${crumbs}
<h1>${esc(title)}</h1>
<p class="lede">${esc(description)}</p>
${intents}
${sections}
${ctaCard(site, "blog")}
</div>`;
    const trail = folder
        ? [
              ["Blog", "/blog/"],
              [title, path],
          ]
        : [["Blog", "/blog/"]];
    return layout(site, {
        title: pageTitle,
        description: metaDescription,
        path,
        body,
        jsonLd: [
            {
                "@context": "https://schema.org",
                "@type": folder ? "CollectionPage" : "Blog",
                name: pageTitle,
                description: metaDescription,
                url: `${site.url}${path}`,
                inLanguage: "en-CA",
                publisher: { "@type": "Organization", name: site.name, url: site.url },
            },
            breadcrumbs(site, trail),
        ],
    });
}

/** How many features each group shows before "Show more" (docs/decisions/website.md). */
const FEATURE_PREVIEW = 4;

const featureItem = (f) =>
    `<li><span class="tick">${icon("check", 18)}</span><span><b>${esc(f.title)}</b>${f.premium ? ' <span class="pill">Premium</span>' : ""}<br /><span class="muted">${esc(f.body)}</span></span></li>`;

/** The landing page: the template with the features, the badges and the newest posts filled in. */
export function homePage(site, { template, groups, posts, latestVersion }) {
    const features = groups
        .map((g) => {
            const preview = g.items.slice(0, FEATURE_PREVIEW);
            const rest = g.items.slice(FEATURE_PREVIEW);
            const more =
                rest.length === 0
                    ? ""
                    : `<details class="feature-more"><summary>Show ${rest.length} more</summary><ul>
${rest.map(featureItem).join("\n")}
</ul></details>`;
            return `<section class="feature-group" aria-labelledby="fg-${g.id}">
<h3 id="fg-${g.id}"><span class="fg-icon">${icon(g.icon)}</span>${esc(g.title)}</h3>
<ul>
${preview.map(featureItem).join("\n")}
</ul>
${more}
</section>`;
        })
        .join("\n");
    const count = groups.reduce((n, g) => n + g.items.length, 0);
    const latest = homePosts(site, posts)
        .map((p) => postCard(p))
        .join("\n");
    const body = template
        .replaceAll("<!-- @features -->", features)
        .replaceAll("<!-- @feature-count -->", String(count))
        .replaceAll("<!-- @badges-soon -->", storeBadges(site, "soon"))
        .replaceAll("<!-- @download-hero -->", downloadButton(site, "hero"))
        .replaceAll("<!-- @latest-posts -->", latest)
        .replaceAll("<!-- @cta -->", ctaCard(site, "home"));
    // Sparse, confident marketing voice (docs/decisions/website.md): lead with what Tuned is and isn't, keep length for search.
    const description =
        "Tuned plays the playlist you already have — Xtream, M3U, MAC portals, Plex, Jellyfin or Emby — on Android phones, tablets and TV. Free, no ads, one stream at a time.";
    return layout(site, {
        title: "Tuned: a fast IPTV player for Android and Android TV",
        fullTitle: true,
        description,
        path: "/",
        body,
        modules: ["/home.js"],
        jsonLd: [
            {
                "@context": "https://schema.org",
                "@type": "SoftwareApplication",
                name: site.name,
                operatingSystem: "Android 8.0 or later",
                applicationCategory: "MultimediaApplication",
                applicationSubCategory: "IPTV player",
                description,
                url: site.url,
                downloadUrl: site.stores.googlePlay,
                installUrl: site.stores.googlePlay,
                softwareVersion: latestVersion,
                inLanguage: "en-CA",
                image: `${site.url}/apple-touch-icon.png`,
                screenshot: [...template.matchAll(/<img src="(\/img\/[^"]+\.webp)"/g)]
                    .map(([, src]) => site.url + src)
                    .filter((u, i, a) => a.indexOf(u) === i),
                featureList: groups.flatMap((g) => g.items.map((f) => f.title)),
                publisher: { "@type": "Organization", name: site.name, url: site.url },
                offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            },
            {
                "@context": "https://schema.org",
                "@type": "Organization",
                name: site.name,
                url: site.url,
                logo: `${site.url}/apple-touch-icon.png`,
            },
            { "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: site.url, inLanguage: "en-CA" },
            ...faqJsonLd(template),
        ],
    });
}

/**
 * The three posts in "From the blog" on the landing page: the ones named in site.homePosts, for someone new to Tuned,
 * then the newest posts that aren't release notes to fill any gap (Melvin, 2026-11-20).
 */
export function homePosts(site, posts) {
    const picked = (site.homePosts ?? []).map((path) => posts.find((p) => p.path === path)).filter(Boolean);
    const rest = [...posts].sort(byDate).filter((p) => p.kind !== "release" && !picked.includes(p));
    return [...picked, ...rest].slice(0, 3);
}

/** FAQPage structured data from the landing page's questions (each <details> with a <summary>), so search can show them. */
export function faqJsonLd(template) {
    const text = (html) =>
        html
            .replace(/<[^>]+>/g, "")
            .replace(/\s+/g, " ")
            .trim();
    const questions = [...template.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)].map(([, q, a]) => ({
        "@type": "Question",
        name: text(q),
        acceptedAnswer: { "@type": "Answer", text: text(a) },
    }));
    return questions.length ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: questions }] : [];
}

/**
 * /privacy/, from docs/privacy.md (the one privacy policy, also published with docs/): its "# " title becomes the page's
 * heading and its "Last updated" line the date under it (Melvin, 2026-11-20: "Fix the privacy page").
 */
export function privacyPage(site, text) {
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    const title = (lines.find((l) => l.startsWith("# ")) ?? "# Privacy policy").slice(2).trim();
    const updated = lines
        .find((l) => /^Last updated:/i.test(l))
        ?.replace(/^Last updated:\s*/i, "")
        .trim();
    const rest = lines.filter((l) => !l.startsWith("# ") && !/^Last updated:/i.test(l)).join("\n");
    const body = `<article class="wrap post">
<h1>${esc(title)}</h1>
${updated ? `<p class="meta">Last updated ${esc(updated)}</p>` : ""}
<div class="prose">
${markdown(rest)}
</div>
</article>`;
    return layout(site, {
        title,
        description:
            "What Tuned stores, what it sends and to whom: your logins stay encrypted on your device, and nothing is sold or used for ads.",
        path: "/privacy/",
        body,
    });
}

/**
 * /simulator/ (docs/decisions/website.md#the-simulator-2026-12-14): the app on a practice phone, tablet and TV, drawn by
 * public/simulator/app.js. The lessons come from public/simulator/lessons.js and every feature on the website's list
 * gets a Show me button that opens its place on the device (site/simulator.mjs maps a title to a place in go.js).
 */
export function simulatorPage(site, { template, groups, lessons, targets }) {
    const pad = (n) => String(n).padStart(2, "0");
    const lessonItems = lessons
        .map(
            (l, i) =>
                `<li><button type="button" data-lesson="${esc(l.id)}"><span class="n">${pad(i + 1)}</span><b>${esc(l.title)}</b><small>${l.mins} min · ${l.steps.length} steps · ${{ phone: "Phone", tablet: "Tablet", tv: "TV" }[l.device]}</small></button></li>`,
        )
        .join("\n");
    const features = groups
        .map(
            (g) => `<section aria-labelledby="sf-${g.id}">
<h3 id="sf-${g.id}">${icon(g.icon)}${esc(g.title)}</h3>
<ul>
${g.items
    .map(
        (f) =>
            `<li><span><b>${esc(f.title)}</b><small>${esc(f.body)}</small>${f.premium ? '<span class="premium-mark">Premium</span>' : ""}</span><button type="button" class="button small ghost" data-go="${esc(targets[f.title] ?? "foryou")}" data-title="${esc(f.title)}" data-body="${esc(f.body)}" aria-label="Show me ${esc(f.title)}">Show me</button></li>`,
    )
    .join("\n")}
</ul>
</section>`,
        )
        .join("\n");
    const body = template
        .replace(/<!--[\s\S]*?-->\n/, "")
        .replaceAll("<!-- @sim-lessons -->", lessonItems)
        .replaceAll("<!-- @sim-features -->", features)
        .replaceAll("<!-- @cta -->", ctaCard(site, "simulator"));
    return layout(site, {
        title: "Try Tuned in your browser: the IPTV player simulator",
        description:
            "Tap through Tuned on a practice phone, tablet and TV: add a playlist, Live TV, the guide, live events, the player, movies, shows and Settings, with made-up channels.",
        path: "/simulator/",
        body,
        styles: ["/simulator/sim.css"],
        modules: ["/simulator/app.js"],
        jsonLd: [breadcrumbs(site, [["Simulator", "/simulator/"]])],
    });
}

/** sitemap.xml: the landing page, the blog's indexes and every post. */
export function sitemap(site, { posts, folders, simulator = false }) {
    const newest = [...posts].sort(byDate)[0]?.date;
    const entry = (path, lastmod, priority) =>
        `  <url><loc>${site.url}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<priority>${priority}</priority></url>`;
    const lines = [entry("/", newest, "1.0"), entry("/blog/", newest, "0.8"), entry("/privacy/", undefined, "0.3")];
    if (simulator) lines.splice(1, 0, entry("/simulator/", undefined, "0.9"));
    for (const f of folders) lines.push(entry(`/blog/${f}/`, [...posts].filter((p) => p.folder === f).sort(byDate)[0]?.date, "0.6"));
    for (const p of [...posts].sort(byDate)) lines.push(entry(p.url, p.updated ?? p.date, p.kind === "release" ? "0.5" : "0.7"));
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join("\n")}\n</urlset>\n`;
}

/** Markdown-safe link text: square brackets would close the `[name](url)` early. */
const llmsLabel = (s) => String(s).replaceAll("[", "").replaceAll("]", "");

const llmsItem = (site, title, path, note) => {
    const href = /^https?:\/\//.test(path) ? path : `${site.url}${path}`;
    return `- [${llmsLabel(title)}](${href})${note ? `: ${note}` : ""}`;
};

const llmsPosts = (posts, kind) => {
    const list = posts.filter((p) => p.kind === kind);
    const prefer = INDEX_PREVIEW[kind]?.prefer ?? [];
    return [...list].sort((a, b) => {
        const ai = prefer.indexOf(a.path);
        const bi = prefer.indexOf(b.path);
        if (ai !== -1 || bi !== -1) return (ai === -1 ? prefer.length : ai) - (bi === -1 ? prefer.length : bi);
        return a.title.localeCompare(b.title);
    });
};

/**
 * /llms.txt (llmstxt.org): a short, curated map of the public site for agents. Sitemap lists every URL; this file names
 * what Tuned is, which pages to read first, and every guide, comparison and best-picks post, so a new post appears here
 * on the next site build. Account, admin and API pages stay out.
 */
export function llmsTxt(site, { posts, simulator = false }) {
    const releases = posts.filter((p) => p.kind === "release").sort(byDate);
    const lines = [
        `# ${site.name}`,
        "",
        `> ${site.name} is a fast, quiet IPTV player for Android phones, tablets, Android TV and Google TV. It plays the playlist you already have. It does not sell or include channels.`,
        "",
        `Base URL: ${site.url}/`,
        "",
        `${site.name} is free, with no ads. Premium is an optional upgrade. The player opens one stream connection at a time. Install it from Google Play on Android 8.0 or later. Samsung TV, Fire TV and iOS apps are coming soon.`,
        "",
        "Facts agents often get wrong:",
        "",
        `- ${site.name} is a player, not a TV provider. You bring an Xtream Codes login, an M3U link or file, a MAC (Stalker) portal, or Plex, Jellyfin or Emby.`,
        "- The playlist login is encrypted on the device and stays there until you sign out.",
        "- Public pages on this site are HTML. Follow a link below when you need the full page. Account, sign-in, admin and API addresses are private.",
        "",
        "## Product",
        "",
        "Start here for what the product is and how to try it.",
        "",
        llmsItem(site, `${site.name} home`, "/", "What Tuned is, how it works, the feature list, questions, and the Google Play download."),
    ];
    if (simulator)
        lines.push(
            llmsItem(
                site,
                "Simulator",
                "/simulator/",
                "Try Tuned in the browser on a practice phone, tablet and TV, with made-up channels and no stream.",
            ),
        );
    lines.push(
        llmsItem(site, "Feature list", "/features.json", "Every feature, grouped, with Premium marked."),
        llmsItem(site, "Release list", "/releases.json", "Structured What's new notes for every release."),
        llmsItem(site, "Blog", "/blog/", "Guides, What's new, comparisons and best picks."),
        llmsItem(site, "Blog RSS", "/blog/feed.xml", "The newest posts."),
        llmsItem(site, "Google Play", site.stores.googlePlay, "The Android app listing."),
        "",
        "## Getting started",
        "",
        KINDS.find((k) => k.kind === "guide").description,
        "",
        llmsItem(site, "Guides", "/blog/guides/", "Every setup and how-to guide."),
    );
    const start = INDEX_PREVIEW.guide.prefer.map((path) => posts.find((p) => p.path === path)).filter(Boolean);
    for (const p of start) lines.push(llmsItem(site, p.title, p.url, p.description));
    const startPaths = new Set(start.map((p) => p.path));
    const restGuides = llmsPosts(posts, "guide").filter((p) => !startPaths.has(p.path));
    if (restGuides.length) {
        lines.push("", "## Guides", "", "The rest of the help centre.", "");
        for (const p of restGuides) lines.push(llmsItem(site, p.title, p.url, p.description));
    }
    const comparisons = llmsPosts(posts, "compare");
    if (comparisons.length) {
        lines.push(
            "",
            "## Comparisons",
            "",
            KINDS.find((k) => k.kind === "compare").description,
            "",
            llmsItem(site, "Comparisons", "/blog/vs/", "Every comparison with another IPTV player."),
        );
        for (const p of comparisons) lines.push(llmsItem(site, postTitle(p), p.url, p.description));
    }
    const picks = llmsPosts(posts, "roundup");
    if (picks.length) {
        lines.push(
            "",
            "## Best picks",
            "",
            KINDS.find((k) => k.kind === "roundup").description,
            "",
            llmsItem(site, "Best picks", "/blog/roundups/", "The best-player and alternatives roundups."),
        );
        for (const p of picks) lines.push(llmsItem(site, p.title, p.url, p.description));
    }
    lines.push(
        "",
        "## What's new",
        "",
        KINDS.find((k) => k.kind === "release").description,
        "",
        llmsItem(site, "What's new", "/blog/whats-new/", "Every release, newest first."),
    );
    for (const p of releases.slice(0, 3)) lines.push(llmsItem(site, p.title, p.url, p.description));
    lines.push(
        "",
        "## Policies",
        "",
        llmsItem(
            site,
            "Privacy policy",
            "/privacy/",
            "What Tuned stores, what it sends and to whom: logins stay encrypted on the device, and nothing is sold or used for ads.",
        ),
        "",
    );
    return lines.join("\n");
}

/** An RSS feed of the newest 30 posts. */
export function feed(site, posts) {
    const items = [...posts]
        .sort(byDate)
        .slice(0, 30)
        .map(
            (p) =>
                `<item><title>${esc(p.title)}</title><link>${site.url}${p.url}</link><guid>${site.url}${p.url}</guid><pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`,
        )
        .join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${site.name} blog</title><link>${site.url}/blog/</link><description>News, guides and what's new in ${site.name}.</description><language>en-ca</language>\n${items}\n</channel></rss>\n`;
}

const STOP = new Set(
    "a an and the to of in on for with your you is it its how what tuned vs or by from at be are can more best".split(" "),
);
const words = (p) =>
    new Set(
        `${p.title} ${p.description}`
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length > 2 && !STOP.has(w)),
    );
const overlap = (a, b) => [...a].filter((w) => b.has(w)).length;

/**
 * The three posts under "More from the blog", so every post links to others on the same subject rather than the same
 * newest three (search engines and readers follow these). A release links to the releases before and after it and a
 * guide; a guide, comparison or roundup links to the two closest posts of its kind (by shared words, then the next ones
 * in order so each post gets linked) and the closest post of another kind that isn't release notes.
 */
export function relatedPosts(post, posts) {
    const others = posts.filter((o) => o !== post);
    const mine = words(post);
    const rank = (list) => {
        const ordered = [...list].sort((a, b) => a.path.localeCompare(b.path));
        const at = ordered.findIndex((o) => o.path.localeCompare(post.path) > 0);
        const rotated = at < 0 ? ordered : [...ordered.slice(at), ...ordered.slice(0, at)];
        return rotated
            .map((o, i) => ({ o, i, score: overlap(mine, words(o)) }))
            .sort((a, b) => b.score - a.score || a.i - b.i)
            .map(({ o }) => o);
    };
    if (post.kind === "release") {
        const releases = posts
            .filter((o) => o.kind === "release")
            .sort((a, b) => (a.version ?? "").localeCompare(b.version ?? "", undefined, { numeric: true }));
        const i = releases.indexOf(post);
        const near = [releases[i + 1], releases[i - 1]].filter(Boolean);
        return [...near, ...rank(others.filter((o) => o.kind === "guide")).slice(0, 3 - near.length)];
    }
    const same = rank(others.filter((o) => o.kind === post.kind)).slice(0, 2);
    const other = rank(others.filter((o) => o.kind !== post.kind && o.kind !== "release")).slice(0, 3 - same.length);
    return [...same, ...other];
}

/**
 * The 404's drawing (docs/decisions/website.md#the-404): a TV with rabbit ears showing test bars and
 * a "no signal" bar, drawn here so there's no stock picture. The bars flicker unless motion is turned down.
 */
const NO_SIGNAL_ART = `<svg class="no-signal-art" viewBox="0 0 240 200" width="240" height="200" aria-hidden="true" focusable="false">
<path class="ears" d="M120 46 92 8M120 46l30-36" />
<circle class="ears-tip" cx="92" cy="8" r="4" /><circle class="ears-tip" cx="150" cy="10" r="4" />
<rect class="set" x="20" y="44" width="200" height="134" rx="20" />
<g class="bars">
<rect x="36" y="58" width="24" height="84" fill="#8466ff" /><rect x="60" y="58" width="24" height="84" fill="#5fdcc3" />
<rect x="84" y="58" width="24" height="84" fill="#f2c94c" /><rect x="108" y="58" width="24" height="84" fill="#ff8a80" />
<rect x="132" y="58" width="24" height="84" fill="#5ff5da" /><rect x="156" y="58" width="24" height="84" fill="#c9beff" />
<rect x="180" y="58" width="24" height="84" fill="#48454f" />
</g>
<rect class="static" x="36" y="58" width="168" height="84" />
<rect class="screen-edge" x="36" y="58" width="168" height="104" rx="6" />
<rect class="bar-low" x="36" y="142" width="168" height="20" />
<path class="wave" d="M58 152h10l4-6 6 12 6-12 6 12 4-6h10" />
<path class="feet" d="M64 178l-8 16M176 178l8 16" />
</svg>`;

/** /404.html, which the Worker serves for an address with no page: kept out of search, with a way back in. */
export function notFoundPage(site) {
    const body = `<div class="wrap blog no-signal">
${NO_SIGNAL_ART}
<p class="no-signal-code">Error 404</p>
<h1>No signal on this channel</h1>
<p class="lede">That address doesn't match a page on the ${esc(site.name)} website. It may have moved, or the link may be mistyped. Try one of these instead:</p>
<ul>
<li><a href="/">The ${esc(site.name)} home page</a></li>
<li><a href="/blog/guides/">Guides to setting up ${esc(site.name)}</a></li>
<li><a href="/blog/vs/">How ${esc(site.name)} compares with other IPTV players</a></li>
<li><a href="/blog/">The blog</a></li>
</ul>
</div>`;
    return layout(site, {
        title: "Page not found",
        description: `That page isn't on the ${site.name} website. Try the home page, the guides or the comparisons with other IPTV players.`,
        path: "/404.html",
        body,
        noindex: true,
    });
}

/**
 * Everything the site is built from, as { path under public/: contents }. `posts` is [{ path, text }] from site/posts,
 * `template` is site/home.html.
 */
export function buildSite(site, { template, groups, posts: sources, privacy, simulator }) {
    const posts = sources.map(({ path, text }) => readPost(path, text));
    const seen = new Set();
    for (const p of posts) {
        if (seen.has(p.url)) throw new Error(`Two posts at ${p.url}`);
        seen.add(p.url);
    }
    const latestVersion = posts
        .filter((p) => p.kind === "release" && p.version)
        .map((p) => p.version)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    const folders = [...new Set(posts.map((p) => p.folder).filter(Boolean))].sort();
    const files = {
        "index.html": homePage(site, { template, groups, posts, latestVersion }),
        ...(privacy ? { "privacy/index.html": privacyPage(site, privacy) } : {}),
        ...(simulator ? { "simulator/index.html": simulatorPage(site, { groups, ...simulator }) } : {}),
        "blog/index.html": indexPage(site, { posts }),
        "blog/feed.xml": feed(site, posts),
        "sitemap.xml": sitemap(site, { posts, folders, simulator: !!simulator }),
        "llms.txt": llmsTxt(site, { posts, simulator: !!simulator }),
        "features.json": `${JSON.stringify({ groups }, null, 2)}\n`,
        "releases.json": releasesJson(posts),
        "chrome.js": chromeScript(site),
    };
    for (const f of folders) files[`blog/${f}/index.html`] = indexPage(site, { posts: posts.filter((p) => p.folder === f), folder: f });
    files["404.html"] = notFoundPage(site);
    for (const p of posts) files[`${p.url.slice(1)}index.html`] = postPage(site, p, { related: relatedPosts(p, posts) });
    return files;
}
