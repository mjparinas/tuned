import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "../build-site.mjs";
import { SITE } from "../site/config.mjs";
import {
    buildSite,
    cardBlurb,
    faqJsonLd,
    heroOf,
    coverOf,
    DEFAULT_COVERS,
    homePosts,
    indexPage,
    indexPreview,
    inline,
    markdown,
    navIsCurrent,
    noteLine,
    parseFrontmatter,
    parseReleaseChanges,
    postPage,
    postCard,
    readPost,
    relatedPosts,
    releaseDescription,
    releasePost,
    releasePostPath,
    releasesJson,
    sitemap,
    llmsTxt,
} from "./site-build.mjs";
const here = dirname(fileURLToPath(import.meta.url));

test("the committed website matches its sources (run node devices/build-site.mjs)", () => {
    assert.deepEqual(check(), []);
});

test("the site CLI runs its check when invoked by filesystem path", async () => {
    const { execFileSync } = await import("node:child_process");
    const output = execFileSync(process.execPath, [fileURLToPath(new URL("../build-site.mjs", import.meta.url)), "--check"], {
        encoding: "utf8",
    });
    assert.match(output, /The website is up to date\./);
});

test("frontmatter", () => {
    const { data, body } = parseFrontmatter('---\ntitle: "A: b"\ndate: 2026-11-19\n---\n\nHello');
    assert.equal(data.title, "A: b");
    assert.equal(data.date, "2026-11-19");
    assert.equal(body.trim(), "Hello");
});

test("inline Markdown escapes text and keeps code literal", () => {
    assert.equal(inline("a <b> & **c** `**d**`"), "a &lt;b&gt; &amp; <strong>c</strong> <code>**d**</code>");
    assert.equal(inline("[Tuned](/blog/)"), '<a href="/blog/">Tuned</a>');
    assert.equal(inline("[x](https://example.com)"), '<a href="https://example.com" rel="noopener">x</a>');
});

test("block Markdown: headings never make a second h1, lists, tables and raw HTML", () => {
    assert.equal(markdown("# Top"), '<h2 id="top">Top</h2>');
    assert.equal(markdown("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
    assert.equal(
        markdown('```xml\n<tv>\n  <a b="1">x & y</a>\n</tv>\n```\n\nAfter'),
        '<pre tabindex="0" role="region" aria-label="Code"><code>&lt;tv&gt;\n  &lt;a b=&quot;1&quot;&gt;x &amp; y&lt;/a&gt;\n&lt;/tv&gt;</code></pre>\n<p>After</p>',
    );
    assert.equal(markdown("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
    assert.match(
        markdown("| A | B |\n|---|:-:|\n| 1 | 2 |"),
        /<th scope="col">A<\/th><th scope="col" style="text-align:center">B<\/th>.*<td>1<\/td>/,
    );
    // A sideways-scrolling table can take focus and has a name, so a keyboard can scroll it (WCAG 2.1.1).
    assert.match(markdown("| A | B |\n|---|---|\n| 1 | 2 |"), /^<div class="table" tabindex="0" role="region" aria-label="Table">/);
    // An empty corner makes the first column row headings, and is a plain cell, never an empty heading (WCAG 1.3.1).
    assert.match(
        markdown("|  | Them | Us |\n|---|---|---|\n| Price | $5 | Free |"),
        /<thead><tr><td><\/td><th scope="col">Them<\/th>.*<tr><th scope="row">Price<\/th><td>\$5<\/td>/,
    );
    assert.equal(markdown('<img src="/x.png" alt="">'), '<img src="/x.png" alt="">');
    assert.equal(markdown("one\ntwo\n\nthree"), "<p>one two</p>\n<p>three</p>");
});

test("post cards never skip a heading level", () => {
    const p = { url: "/blog/x/", kind: "guide", title: "T", description: "D", date: "2026-11-20" };
    assert.match(postCard(p), /<h3>T<\/h3>/);
    assert.match(postCard(p, 2), /<h2>T<\/h2>/);
    // As a map callback it must not take the index as its level.
    assert.match([p, p].map((x) => postCard(x))[1], /<h3>T<\/h3>/);
});

test("a post's top picture is its card's picture and the picture shared links show", () => {
    const post = readPost(
        "guides/x.md",
        `---\ntitle: T\ndescription: D\ndate: 2026-11-26\nkind: guide\n---\n<figure class="cover"><img src="/blog/img/posts/x.jpg" alt="Tuned's guide" width="1200" height="760"></figure>\n\nBody`,
    );
    assert.deepEqual(heroOf(post), { src: "/blog/img/posts/x.jpg", alt: "Tuned's guide", width: 1200, height: 760 });
    assert.match(postCard(post), /<img class="thumb" src="\/blog\/img\/posts\/x.jpg" alt="" width="1200" height="760"/);
    const page = postPage(SITE, post, {});
    assert.match(page, /<meta property="og:image" content="https:\/\/www.tunedplayer.com\/blog\/img\/posts\/x.jpg" \/>/);
    assert.match(page, /<meta property="og:image:height" content="760" \/>/);
});

test("every post opens with a picture and every card shows one, even without a cover of its own (Melvin, 2026-11-27)", () => {
    const plain = readPost("guides/y.md", `---\ntitle: T\ndescription: D\ndate: 2026-11-26\nkind: guide\n---\nBody`);
    assert.deepEqual(heroOf(plain), DEFAULT_COVERS.other);
    assert.match(postCard(plain), /<img class="thumb" src="\/blog\/img\/posts\/blog.jpg" alt=""/);
    assert.match(
        postPage(SITE, plain, {}),
        /<div class="prose">\n<figure class="cover"><img src="\/blog\/img\/posts\/blog.jpg" alt="Tuned, /,
    );
    const release = readPost(
        "whats-new/tuned-9-0-0.md",
        `---\ntitle: T\ndescription: D\ndate: 2026-11-26\nkind: release\nversion: 9.0.0\n---\nBody`,
    );
    const page = postPage(SITE, release, {});
    assert.match(page, /<figure class="cover"><img src="\/blog\/img\/posts\/whats-new.jpg"/);
    assert.match(page, /<meta property="og:image" content="https:\/\/www.tunedplayer.com\/blog\/img\/posts\/whats-new.jpg" \/>/);
    // A post with its own cover isn't given a second one.
    const own = readPost(
        "guides/z.md",
        `---\ntitle: T\ndescription: D\ndate: 2026-11-26\nkind: guide\n---\n<figure class="cover"><img src="/blog/img/posts/x.jpg" alt="A" width="1200" height="760"></figure>`,
    );
    assert.equal((postPage(SITE, own, {}).match(/class="cover"/g) || []).length, 1);
});

test("every guide, comparison and pick has a cover of its own, and every picture a card shows exists", () => {
    const posts = join(here, "..", "site", "posts");
    for (const folder of readdirSync(posts)) {
        for (const name of readdirSync(join(posts, folder)).filter((f) => f.endsWith(".md"))) {
            const post = readPost(`${folder}/${name}`, readFileSync(join(posts, folder, name), "utf8"));
            if (post.kind !== "release") assert.ok(coverOf(post), `${folder}/${name} has no <figure class="cover">`);
            assert.ok(existsSync(join(here, "..", "public", heroOf(post).src)), `${heroOf(post).src} is missing`);
        }
    }
});

test("a post's address is its file's path", () => {
    const p = readPost("vs/other-app.md", "---\ntitle: T\ndescription: D\ndate: 2026-11-19\nkind: compare\n---\nBody");
    assert.equal(p.url, "/blog/vs/other-app/");
    assert.equal(p.folder, "vs");
    assert.throws(() => readPost("x.md", "---\ntitle: T\n---\n"), /description/);
});

test("release notes become a post with only what people see", () => {
    assert.deepEqual(noteLine("* feat: favourites widget by @mjparinas in https://github.com/x/pull/1"), {
        type: "feat",
        text: "Favourites widget",
    });
    assert.deepEqual(noteLine("* fix: guide midnight rollover (#412)"), {
        type: "fix",
        text: "Guide midnight rollover",
    });
    assert.equal(noteLine("* ci: faster CI by @mjparinas in https://x"), null);
    assert.equal(noteLine("* feat: admin at /admin with reports by @mjparinas in https://x"), null);
    assert.equal(noteLine("* @dependabot[bot] made their first contribution in https://x"), null);
    assert.equal(noteLine("* Merge pull request #99 from mjparinas/staging"), null);
    assert.equal(noteLine("* Bring the What's new post for 3.2.0 into staging"), null);
    const md = releasePost({
        tag: "v1.14.0",
        date: "2026-11-20",
        notes: "* feat: a thing by @a in u\n* fix: a bug by @a in u\n* test: more by @a in u",
    });
    assert.match(md, /^---\ntitle: What's new in Tuned 1.14.0\n/);
    assert.match(md, /## New\n\n- A thing\n\n## Fixed\n\n- A bug\n$/);
    assert.equal(releasePostPath("v1.14.0"), "whats-new/tuned-1-14-0.md");
    assert.equal(releasePostPath("v1.1.0-build.4"), "whats-new/tuned-1-1-0.md");
});

test("parseReleaseChanges and releasesJson emit structured release notes for /releases.json", () => {
    const body = `Tuned 2.0 is out.

## Moving from 1.13

1. Back up first.

## Fixed

- Fix \`EPG\` sync

## Changed

- **Faster** channel switching

## New

- [Live guide](/blog/guides/) improvements
`;
    assert.deepEqual(parseReleaseChanges(body), [
        { kind: "new", text: "Live guide improvements" },
        { kind: "improved", text: "Faster channel switching" },
        { kind: "fixed", text: "Fix EPG sync" },
    ]);
    const posts = [
        readPost(
            "whats-new/tuned-1-9-0.md",
            "---\ntitle: 1.9\ndescription: D\ndate: 2026-11-18\nkind: release\nversion: 1.9.0\n---\n\n## Fixed\n\n- A bug\n",
        ),
        readPost(
            "whats-new/tuned-1-10-0.md",
            "---\ntitle: 1.10\ndescription: D\ndate: 2026-11-19\nkind: release\nversion: 1.10.0\n---\n\n## New\n\n- A feature\n",
        ),
        readPost("guides/start.md", "---\ntitle: Start\ndescription: D\ndate: 2026-11-19\nkind: guide\n---\nHi"),
    ];
    const parsed = JSON.parse(releasesJson(posts));
    assert.deepEqual(parsed, {
        releases: [
            { version: "1.10.0", date: "2026-11-19", changes: [{ kind: "new", text: "A feature" }] },
            { version: "1.9.0", date: "2026-11-18", changes: [{ kind: "fixed", text: "A bug" }] },
        ],
    });
    const built = buildSite(SITE, {
        template: "<!-- @cta -->",
        groups: [],
        posts: [
            {
                path: "whats-new/tuned-1-10-0.md",
                text: "---\ntitle: 1.10\ndescription: D\ndate: 2026-11-19\nkind: release\nversion: 1.10.0\n---\n\n## New\n\n- A feature\n",
            },
        ],
    });
    assert.ok(built["releases.json"]);
    assert.equal(JSON.parse(built["releases.json"]).releases[0].version, "1.10.0");
});

test("every page carries the Google Play link, and the sitemap lists every post", () => {
    const posts = [
        {
            path: "whats-new/tuned-1-0-0.md",
            text: "---\ntitle: One\ndescription: D\ndate: 2026-11-17\nkind: release\nversion: 1.0.0\n---\nHi",
        },
        { path: "guides/start.md", text: "---\ntitle: Start\ndescription: D\ndate: 2026-11-18\nkind: guide\n---\nHi" },
    ];
    const files = buildSite(SITE, { template: "<!-- @cta -->", groups: [], posts });
    for (const page of [
        "index.html",
        "blog/index.html",
        "blog/guides/start/index.html",
        "blog/whats-new/tuned-1-0-0/index.html",
        "blog/guides/index.html",
    ]) {
        assert.ok(files[page], page);
        assert.ok(files[page].includes(SITE.stores.googlePlay), `${page} links Google Play`);
        assert.ok(!files[page].includes('href="/download"'), `${page} does not link the GitHub APK`);
        assert.ok(!/\bGitHub\b|unlocked/i.test(files[page].replace(/https:\/\/github\.com\/[^"]*/g, "")), `${page} names GitHub`);
        assert.ok(files[page].includes(`<link rel="canonical" href="${SITE.url}/`), `${page} has a canonical`);
    }
    for (const url of ["/", "/blog/", "/blog/guides/", "/blog/guides/start/", "/blog/whats-new/tuned-1-0-0/"])
        assert.ok(files["sitemap.xml"].includes(`<loc>${SITE.url}${url}</loc>`), url);
    assert.ok(sitemap(SITE, { posts: [], folders: [] }).startsWith('<?xml version="1.0"'));
});

test("every hand-written page has the shared header and footer", async () => {
    const { readFileSync } = await import("node:fs");
    for (const page of [
        "account/index.html",
        "account/playlists/index.html",
        "tv/index.html",
        "devices/index.html",
        "app/signed-in.html",
        "check/index.html",
        "account/channels/index.html",
        "watch/index.html",
    ]) {
        const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
        assert.match(html, /<body>\s*<script src="\/chrome.js" data-part="header"><\/script>/, page);
        assert.match(html, /<script src="\/chrome.js" data-part="footer"><\/script>\s*<\/body>/, page);
        assert.ok(html.includes('href="/web.css"'), `${page} loads web.css`);
    }
});

test("no committed page outside /blog/vs/ names GitHub or says everything is unlocked (Melvin, 2026-11-20)", async () => {
    const { readdir, readFile } = await import("node:fs/promises");
    const root = new URL("../public/", import.meta.url);
    const pages = (await readdir(root, { recursive: true }))
        .map((f) => f.replaceAll("\\", "/"))
        .filter(
            (f) => /\.(html|js|json)$/.test(f) && !f.startsWith("blog/vs/") && !f.startsWith("admin/") && !f.startsWith("check/vendor/"),
        );
    for (const page of pages) {
        const text = (await readFile(new URL(page, root), "utf8")).replace(/https:\/\/github\.com\/[^"'\s)]*/g, "");
        assert.ok(!/\bGitHub\b/.test(text), `${page} names GitHub`);
        assert.ok(!/everything unlocked|has everything|every feature unlocked/i.test(text), `${page} says everything is unlocked`);
    }
});

test("llms.txt names Tuned, lists every public guide, and stays out of private pages", async () => {
    const { expected } = await import("../build-site.mjs");
    const { readFileSync } = await import("node:fs");
    const files = expected();
    const text = files["llms.txt"];
    assert.ok(text.startsWith("# Tuned\n"), "H1 is the site name");
    assert.match(text, /^> Tuned is a fast, quiet IPTV player/m);
    assert.ok(text.includes(`Base URL: ${SITE.url}/`));
    assert.ok(text.includes("does not sell or include channels"));
    assert.ok(text.includes(`${SITE.url}/simulator/`));
    assert.ok(text.includes(`${SITE.url}/features.json`));
    assert.ok(text.includes(`${SITE.url}/privacy/`));
    assert.ok(text.includes(SITE.stores.googlePlay));
    for (const banned of ["/account", "/admin", "/api/", "/watch", "/review", "/devices"])
        assert.ok(!text.includes(`${SITE.url}${banned}`), `llms.txt lists ${banned}`);
    assert.ok(!/\bGitHub\b/.test(text), "llms.txt names GitHub");
    const sitemap = files["sitemap.xml"];
    for (const loc of sitemap.matchAll(/<loc>(https:\/\/www\.tunedplayer\.com\/blog\/(?:guides|vs|roundups)\/[^<]+)<\/loc>/g))
        assert.ok(text.includes(loc[1]), loc[1]);
    const sample = llmsTxt(SITE, {
        posts: [
            readPost("guides/start.md", "---\ntitle: Start\ndescription: How to start.\ndate: 2026-11-18\nkind: guide\n---\nHi"),
            readPost(
                "whats-new/tuned-1-0-0.md",
                "---\ntitle: What's new in Tuned 1.0.0\ndescription: First release.\ndate: 2026-11-17\nkind: release\nversion: 1.0.0\n---\nHi",
            ),
        ],
        simulator: true,
    });
    assert.ok(sample.includes("[Start](https://www.tunedplayer.com/blog/guides/start/): How to start."));
    assert.equal(readFileSync(new URL("../public/llms.txt", import.meta.url), "utf8"), text);
    const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
    assert.ok(robots.includes("https://www.tunedplayer.com/llms.txt"));
});

test("the privacy policy is a page on the site, linked from every footer", async () => {
    const { expected } = await import("../build-site.mjs");
    const files = expected();
    assert.match(files["privacy/index.html"], /<h1>Tuned privacy policy<\/h1>/);
    assert.match(files["privacy/index.html"], /Last updated /);
    assert.ok(files["chrome.js"].includes('href=\\"/privacy/\\"'));
    assert.ok(files["sitemap.xml"].includes("/privacy/</loc>"));
});

test("the landing page links Google Play everywhere and shows coming soon badges in Platforms and the footer (Melvin, 2026-12-02)", async () => {
    const { readFile } = await import("node:fs/promises");
    const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
    const hero = html.slice(html.indexOf('class="wrap hero"'), html.indexOf('aria-labelledby="how"'));
    assert.ok(hero.includes('data-cta="google-play-hero"'));
    assert.ok(hero.includes(SITE.stores.googlePlay));
    assert.equal((hero.match(/class="button/g) || []).length, 1, "hero has only the primary Play Store button");
    assert.ok(!hero.includes("features-hero"), "no secondary features CTA in the hero");
    assert.ok(hero.includes("hero-install"), "platform availability sits under the primary CTA");
    assert.ok(!hero.includes("store-badge"), "no store badges in the hero");
    assert.ok(!html.includes('class="facts"'), "no facts strip on the landing page (Melvin, 2026-12-12)");
    assert.ok(!html.includes("Tuned at a glance"), "no facts strip label on the landing page");
    assert.equal(html.split('class="badges"').length - 1, 2, "store badges appear in Platforms and the shared footer");
    const footer = html.slice(html.indexOf('<footer class="foot">'));
    assert.ok(footer.includes('data-cta="google-play-footer"'), "footer links Google Play badge");
    assert.ok(footer.includes('aria-label="Samsung TV: coming soon"'), "footer lists Samsung TV coming soon");
    assert.ok(footer.includes('aria-label="Fire TV: coming soon"'), "footer lists Fire TV coming soon");
    assert.ok(footer.includes('aria-label="App Store for iOS: coming soon"'), "footer lists App Store (iOS) coming soon");
    assert.ok(!html.includes('href="/download"'), "no GitHub APK /download links on the landing page");
    assert.ok(html.includes('id="coming-soon"'), "Platforms section keeps #coming-soon anchor");
    assert.ok(!html.includes('id="download"'), "no dead #download section");
    assert.ok(!html.includes("See every feature"), "closing CTA is download-only");
    assert.ok(html.includes("feature-more"), "feature groups progressive-disclose after a short list");
    assert.ok(html.includes("nav-menu"), "narrow nav keeps Features, Simulator, Guides, Blog and Account in a Menu");
    assert.match(html, /class="links"[\s\S]*href="\/blog\/guides\/">Guides<\/a>/);
    const menu = html.slice(html.indexOf('class="nav-menu-panel"'), html.indexOf("</details>"));
    assert.equal((menu.match(/>Simulator</g) || []).length, 1, "phone Menu lists Simulator once");
});

test("From the blog shows the chosen posts, then the newest that aren't release notes", async () => {
    const post = (path, kind, date = "2026-11-19") =>
        readPost(path, `---\ntitle: ${path}\ndescription: D\ndate: ${date}\nkind: ${kind}\n---\nBody`);
    const posts = [
        post("whats-new/tuned-9-0-0.md", "release", "2026-12-01"),
        post("guides/a.md", "guide"),
        post("vs/b.md", "compare"),
        post("guides/c.md", "guide"),
    ];
    const paths = (site) => homePosts(site, posts).map((p) => p.path);
    assert.deepEqual(paths({ homePosts: ["guides/c.md", "gone.md"] }), ["guides/c.md", "guides/a.md", "vs/b.md"]);
    assert.deepEqual(paths({}), ["guides/a.md", "guides/c.md", "vs/b.md"]);
    const { existsSync } = await import("node:fs");
    for (const path of SITE.homePosts) assert.ok(existsSync(new URL(`../site/posts/${path}`, import.meta.url)), `${path} exists`);
});

test("the landing page's questions become FAQPage structured data", () => {
    const [ld] = faqJsonLd(
        '<details>\n<summary>Is it free?</summary>\n<p class="muted">Yes. See <a href="/x/">the  guide</a>.</p>\n</details>',
    );
    assert.equal(ld["@type"], "FAQPage");
    assert.deepEqual(ld.mainEntity[0], {
        "@type": "Question",
        name: "Is it free?",
        acceptedAnswer: { "@type": "Answer", text: "Yes. See the guide." },
    });
    assert.deepEqual(faqJsonLd("<p>none</p>"), []);
});

// Search (docs/decisions/website.md › Search): every public page has one h1, its own title and description, a canonical
// address, social cards and breadcrumbs, and every picture has words and a size.
test("every generated page is ready for search", async () => {
    const { expected } = await import("../build-site.mjs");
    const pages = Object.entries(expected()).filter(([path]) => path.endsWith(".html"));
    const titles = new Map();
    for (const [path, html] of pages) {
        assert.equal(html.match(/<h1[\s>]/g)?.length, 1, `${path}: one h1`);
        const title = /<title>([^<]+)<\/title>/.exec(html)?.[1];
        assert.ok(title, `${path}: title`);
        assert.ok(!titles.has(title), `${path}: same title as ${titles.get(title)}`);
        titles.set(title, path);
        const description = /<meta name="description" content="([^"]+)"/.exec(html)?.[1] ?? "";
        assert.ok(description.length >= 50 && description.length <= 200, `${path}: description is ${description.length} characters`);
        for (const tag of [
            'property="og:title"',
            'property="og:image"',
            'property="og:image:alt"',
            'name="twitter:card"',
            'name="twitter:title"',
        ])
            assert.ok(html.includes(tag), `${path}: ${tag}`);
        if (path === "404.html") assert.match(html, /<meta name="robots" content="noindex" \/>/);
        else {
            assert.ok(html.includes('<link rel="canonical" href="https://www.tunedplayer.com/'), `${path}: canonical`);
            assert.ok(html.includes('<link rel="describedby" href="/llms.txt" />'), `${path}: describedby llms.txt`);
        }
        if (path.startsWith("blog/")) assert.ok(html.includes('"@type":"BreadcrumbList"'), `${path}: breadcrumbs`);
        for (const img of html.match(/<img\b[^>]*>/g) ?? []) {
            assert.match(img, /\salt="/, `${path}: ${img} needs alt`);
            assert.match(img, /\swidth="\d+"[^>]*\sheight="\d+"|\sheight="\d+"[^>]*\swidth="\d+"/, `${path}: ${img} needs a size`);
        }
        for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)) JSON.parse(json);
    }
});

test("comparisons get a searchable title, and the name isn't added twice", async () => {
    const { expected } = await import("../build-site.mjs");
    const files = expected();
    assert.match(files["blog/vs/tivimate/index.html"], /<title>Tuned vs TiviMate: features and price compared<\/title>/);
    assert.match(files["blog/guides/buffering/index.html"], /<title>How to fix IPTV buffering in Tuned<\/title>/);
    assert.match(files["blog/guides/buffering/index.html"], /<h1>How to fix buffering in Tuned<\/h1>/);
    assert.match(files["404.html"], /<title>Page not found · Tuned<\/title>/);
    assert.match(files["404.html"], /<h1>No signal on this channel<\/h1>/);
    assert.match(files["404.html"], /<svg class="no-signal-art"[^>]*aria-hidden="true"/);
});

test("More from the blog links to posts on the same subject, not the same newest three", () => {
    const post = (path, title, kind, extra = {}) => ({ path, title, description: "", kind, date: "2026-11-19", ...extra });
    const xtream = post("guides/xtream.md", "Add an Xtream Codes playlist", "guide");
    const m3u = post("guides/m3u.md", "Add an M3U playlist", "guide");
    const subs = post("guides/subs.md", "Subtitles", "guide");
    const tivimate = post("vs/tivimate.md", "Tuned vs TiviMate", "compare");
    const smarters = post("vs/smarters.md", "Tuned vs IPTV Smarters, Xtream Codes player", "compare");
    const r1 = post("whats-new/1.md", "What's new in 1.0", "release", { version: "1.0.0" });
    const r2 = post("whats-new/2.md", "What's new in 1.1", "release", { version: "1.1.0" });
    const r3 = post("whats-new/3.md", "What's new in 1.2", "release", { version: "1.2.0" });
    const all = [xtream, m3u, subs, tivimate, smarters, r1, r2, r3];
    assert.deepEqual(relatedPosts(xtream, all), [m3u, subs, smarters]);
    assert.deepEqual(relatedPosts(r2, all).slice(0, 2), [r3, r1]);
    assert.ok(!relatedPosts(tivimate, all).some((p) => p.kind === "release"));
});

test("a release's search description names what changed", () => {
    const d = releaseDescription("2.0.1", "Tuned 2.0.1 is out: 2 fixed.", [{ text: "Subtitle timing" }, { text: "The splash screen." }]);
    assert.equal(d, "Tuned 2.0.1, the IPTV player for Android and Android TV, is out. Subtitle timing. The splash screen.");
    assert.match(releaseDescription("2.13.3", "Tuned 2.13.3 is out.", []), /no changes that affect watching/);
});

test("blog index is a help desk: guides first, curated previews, no kind on cards", () => {
    const post = (path, kind, title, description = "A useful description for the card.") => ({
        path,
        url: `/blog/${path.replace(/\.md$/, "")}/`,
        folder: path.split("/")[0],
        kind,
        title,
        description,
        date: "2026-11-19",
        version: kind === "release" ? title.replace(/.* /, "") : undefined,
    });
    const posts = [
        post(
            "whats-new/tuned-2-0-0.md",
            "release",
            "What's new in Tuned 2.0.0",
            "Tuned 2.0.0, the IPTV player for Android and Android TV, is out.",
        ),
        post(
            "whats-new/tuned-2-1-0.md",
            "release",
            "What's new in Tuned 2.1.0",
            "Tuned 2.1.0, the IPTV player for Android and Android TV, is out. Favourites on the home screen.",
        ),
        post("guides/add-xtream-codes-playlist.md", "guide", "Xtream"),
        post("guides/casting.md", "guide", "Casting"),
        post("guides/add-m3u-playlist.md", "guide", "M3U"),
        post("vs/duplecast.md", "compare", "Tuned vs Duplecast"),
        post("vs/tivimate.md", "compare", "Tuned vs TiviMate"),
        post("roundups/best-iptv-player-android-tv.md", "roundup", "Best IPTV player"),
    ];
    assert.equal(cardBlurb(posts[0]), "");
    assert.equal(cardBlurb(posts[1]), "Favourites on the home screen.");
    assert.deepEqual(
        indexPreview(
            posts.filter((p) => p.kind === "compare"),
            "compare",
        ).map((p) => p.path),
        ["vs/tivimate.md", "vs/duplecast.md"],
    );
    assert.deepEqual(
        indexPreview(
            posts.filter((p) => p.kind === "release"),
            "release",
        ).map((p) => p.path),
        ["whats-new/tuned-2-1-0.md"],
    );
    assert.equal(navIsCurrent("/blog/", "/blog/whats-new/"), true);
    assert.equal(navIsCurrent("/blog/", "/blog/guides/android-tv/"), false);
    assert.equal(navIsCurrent("/blog/guides/", "/blog/guides/android-tv/"), true);
    assert.equal(navIsCurrent("/account", "/blog/"), false);
    const html = indexPage(SITE, { posts });
    assert.match(html, /aria-current="page">Blog<\/a>/);
    assert.match(html, /class="blog-intents"/);
    assert.match(html, /href="#k-guide">Set up/);
    assert.match(html, /href="\/blog\/feed\.xml">RSS/);
    // Guides section before What's new.
    assert.ok(html.indexOf('id="k-guide"') < html.indexOf('id="k-release"'));
    // TiviMate before Duplecast; no kind label inside a kind section.
    const compare = html.slice(html.indexOf('id="k-compare"'));
    assert.ok(compare.indexOf("TiviMate") < compare.indexOf("Duplecast"));
    assert.doesNotMatch(compare.slice(0, compare.indexOf("</section>")), /class="kind"/);
    assert.match(html, /Best picks/);
});
