// AGENTS.md: the website never names a provider, channel or sports brand. These are the
// broadcaster names most likely to slip into a search hint or an example; the match is
// whole-word and case-sensitive so ordinary words ("a fox avatar", "sky") still pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export const BRANDS = [
    "CBC",
    "CTV",
    "TSN",
    "Sportsnet",
    "BBC",
    "ITV",
    "ESPN",
    "NBC",
    "CNN",
    "HBO",
    "DAZN",
    "Sky Sports",
    "Sky News",
    "Fox Sports",
    "Fox News",
    "beIN",
];

const BRAND_RE = new RegExp(`\\b(${BRANDS.map((b) => b.replace(/ /g, "\\s+")).join("|")})\\b`);

/** What a person reads on a page: text between tags and the attributes shown or spoken. */
export function visibleCopy(html) {
    const body = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
    const attrs = [...body.matchAll(/\b(?:placeholder|title|alt|aria-label|aria-description|content)="([^"]*)"/gi)].map((m) => m[1]);
    const text = body.replace(/<[^>]*>/g, " ");
    return [text, ...attrs].join("\n");
}

export function brandsIn(html) {
    const found = new Set();
    for (const line of visibleCopy(html).split("\n")) {
        const m = line.match(new RegExp(BRAND_RE.source, "g"));
        if (m) for (const b of m) found.add(b);
    }
    return [...found];
}

function htmlFiles(dir) {
    const out = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) {
            if (e.name !== "vendor") out.push(...htmlFiles(p));
        } else if (e.name.endsWith(".html")) out.push(p);
    }
    return out;
}

test("brandsIn finds a broadcaster in a placeholder and ignores ordinary words", () => {
    assert.deepEqual(brandsIn('<input placeholder="Hockey, CBC, news…">'), ["CBC"]);
    assert.deepEqual(brandsIn("<p>Watch Fox Sports tonight</p>"), ["Fox Sports"]);
    assert.deepEqual(brandsIn('<img alt="a fox avatar under a blue sky">'), []);
    assert.deepEqual(brandsIn('<script>const x = "CBC";</script><p>News</p>'), []);
});

test("no page on the website names a broadcaster", () => {
    const hits = [];
    for (const file of htmlFiles(join(ROOT, "public"))) {
        const found = brandsIn(readFileSync(file, "utf8"));
        if (found.length) hits.push(`${relative(ROOT, file)}: ${found.join(", ")}`);
    }
    assert.deepEqual(hits, []);
});

test("the simulator's practice channels, films and lessons name no broadcaster", () => {
    const dir = join(ROOT, "public/simulator");
    const hits = [];
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
        const m = readFileSync(join(dir, name), "utf8").match(new RegExp(BRAND_RE.source, "g"));
        if (m) hits.push(`public/simulator/${name}: ${[...new Set(m)].join(", ")}`);
    }
    assert.deepEqual(hits, []);
});
