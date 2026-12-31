// The website's accessibility check (docs/decisions/website.md › Accessibility and standards; Melvin, 2026-11-20:
// "check the website for wcag, accessability, and other web standards"). CI runs it on every change to devices/:
// `node devices/a11y-check.mjs`. It serves devices/public as the Worker does, opens every page in Chromium in light and
// dark with reduced motion, and runs axe-core's WCAG 2.2 A and AA rules and its best practices. The account page is
// checked signed out and signed in (with a made-up account and library), and the admin with admin-preview.mjs's sample data.
// It also checks that no page scrolls sideways at 320 px wide (WCAG 1.4.10) and that everything Tab reaches shows a
// focus ring (2.4.7), and that the site's own dropdown works from the keyboard. At 320 px the admin's main column
// fills the screen and a list title stays at least 96 px wide, so Overview, To do and Flags cannot squeeze a row to
// one letter a line. Any finding fails, with the page, the rule and the elements.
import { spawn } from "node:child_process";
import { readFile, readdir, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axeSource = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");

const here = fileURLToPath(new URL(".", import.meta.url));
const root = join(here, "public");
const TYPES = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".json": "application/json",
    ".xml": "application/xml",
    ".txt": "text/plain",
};
const day = 86_400_000;
const sampleAccount = {
    status: "ok",
    name: "Sam Example",
    email: "sam@example.com",
    premium: "yearly",
    seats: { used: 2, limit: 3, canBuy: 5, seatKind: "seat_yearly" },
    devices: [
        { id: 1, name: "Pixel 8", kind: "phone", seated: true, lastSeen: Date.now() - day },
        { id: 2, name: "Living room", kind: "tv", seated: true, lastSeen: Date.now() - 3 * day },
    ],
    purchases: [{ source: "stripe" }],
    backup: { savedAt: Date.now() - day, device: "Pixel 8" },
};
const webSettings = JSON.parse(await readFile(join(fileURLToPath(new URL(".", import.meta.url)), "lib/web-settings.json"), "utf8"));
const sampleLibrary = {
    status: "ok",
    exists: true,
    playlists: [
        {
            id: "a",
            kind: "xtream",
            name: "Living room",
            detail: "provider.example",
            server: "http://provider.example",
            username: "sam",
            mac: "",
        },
        { id: "b", kind: "link", name: "", detail: "lists.example", server: "", username: "", mac: "" },
    ],
    settings: webSettings.map((g) => ({ group: g.group, settings: g.settings.map((s) => ({ ...s, value: s.default })) })),
};

/**
 * The copy the app keeps in the account, with 64-bit channel ids, and a profile with one favourite, so the star on
 * each row, the Favourites toggle and the logos are checked on Channels and guide and on Watch.
 */
const favouriteId = "-4611686018427387904";
const sampleCopy = () => {
    const now = Math.floor(Date.now() / 1000);
    const link = "http://localhost:4192/provider/live/{user}/{pass}/";
    return {
        v: 1,
        savedAt: Date.now() - 3_600_000,
        channels: [
            ["News 24", "News", "", "news", 1, `${link}1.ts`, "CA", 0, favouriteId],
            ["Sports One HD", "Sports", "", "sports", 2, `${link}2.ts`, "CA", 0, "9007199254740993"],
            ["Kids Club", "Kids", "", "", 3, `${link}3.ts`, "US", 0, "123"],
        ],
        guide: {
            news: [[now - 1800, now + 1800, "The evening news", 3]],
            sports: [[now - 600, now + 5400, "Hockey night", 1]],
        },
    };
};
const sampleProfiles = [{ id: 1, name: "Sam", favourites: [favouriteId], lists: [] }];

/** A made-up Xtream provider on the same server, for the channel list: a few channels and a guide around now. */
const sampleLogin = {
    status: "ok",
    kind: "xtream",
    name: "Living room",
    server: "http://localhost:4191/provider",
    username: "sam",
    password: "example",
    guide: "",
    extraGuides: [],
};
const sampleCategories = [
    { category_id: "1", category_name: "Canada" },
    { category_id: "2", category_name: "Sports" },
    { category_id: "3", category_name: "News" },
];
const sampleStreams = [
    ["CBC Toronto", "1", "cbc.ca"],
    ["CTV", "1", "ctv.ca"],
    ["Global", "1", "global.ca"],
    ["TSN 1", "2", "tsn1.ca"],
    ["Sportsnet One", "2", "sn1.ca"],
    ["CBC News Network", "3", "cbcnn.ca"],
    ["CP24", "3", ""],
].map(([name, cat, epg], i) => ({ stream_id: 100 + i, num: i + 1, name, category_id: cat, epg_channel_id: epg, stream_icon: "" }));
const sampleShows = {
    "cbc.ca": ["The National", "Hockey Night in Canada", "Hockey Night in Canada", "Coronation Street", "CBC News"],
    "ctv.ca": ["CTV Evening News", "Etalk", "The Amazing Race Canada", "Shark Tank", "CTV News"],
    "global.ca": ["Global News Hour", "Entertainment Tonight Canada", "Survivor", "Survivor", "Global National"],
    "tsn1.ca": ["SportsCentre", "NHL: Oilers at Flames", "NHL: Oilers at Flames", "That's Hockey", "SportsCentre"],
    "sn1.ca": ["Hockey Central", "NHL: Canadiens at Maple Leafs", "NHL: Canadiens at Maple Leafs", "Post-game", "Tim and Friends"],
    "cbcnn.ca": ["Power and Politics", "The National", "About That", "The National", "Overnight"],
};
function sampleGuide() {
    const half = 1_800_000;
    const first = Math.floor(Date.now() / half) * half - half;
    const t = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, "").slice(0, 14) + " +0000";
    const rows = Object.entries(sampleShows).flatMap(([id, titles], c) =>
        titles.map((title, i) => {
            const start = first + i * 2 * half - (c % 2) * half;
            return `<programme start="${t(start)}" stop="${t(start + 2 * half)}" channel="${id}"><title>${title}</title></programme>`;
        }),
    );
    return `<?xml version="1.0"?><tv>${rows.join("")}</tv>`;
}

/** devices/public as the Worker serves it: folders to index.html, `/tv` to tv/index.html, the API answering signed out. */
function serve(port, { signedIn, copy = false }) {
    return new Promise((resolve) => {
        const server = createServer(async (req, res) => {
            const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
            if (path === "/api/account/me" && signedIn) {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify(sampleAccount));
            }
            if (path === "/api/account/email" && signedIn) {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ status: "ok", tips: true }));
            }
            if (path === "/api/account/library" && signedIn) {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify(copy ? { ...sampleLibrary, profiles: sampleProfiles, channelEdits: {} } : sampleLibrary));
            }
            if (path === "/api/account/check" && signedIn) {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify(sampleLogin));
            }
            if (path === "/provider/player_api.php" && signedIn) {
                const action = new URL(req.url, "http://localhost").searchParams.get("action");
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify(action === "get_live_categories" ? sampleCategories : sampleStreams));
            }
            if (path === "/provider/xmltv.php" && signedIn) {
                res.writeHead(200, { "Content-Type": "application/xml" });
                return res.end(sampleGuide());
            }
            if (path === "/api/account/channels" && signedIn && copy) {
                res.writeHead(200, { "Content-Type": "application/json", "X-Saved-By": "Pixel%208" });
                return res.end(JSON.stringify(sampleCopy()));
            }
            if (path === "/api/account/channels" && signedIn) {
                // No copy from the app yet: the page says so and reads the made-up provider instead.
                res.writeHead(404, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ status: "none" }));
            }
            if (path === "/api/account/watch" && signedIn) {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ status: "ok", premium: "yearly", holder: null, yours: true, leaseSeconds: 45 }));
            }
            if (path === "/api/flags") {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ flags: { web_player: true } }));
            }
            if (path.startsWith("/api/")) {
                res.writeHead(200, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ status: "signed out" }));
            }
            let file = join(root, path);
            try {
                if ((await stat(file)).isDirectory()) file = join(file, "index.html");
            } catch {
                file = (await stat(`${file}.html`).catch(() => null)) ? `${file}.html` : join(file, "index.html");
            }
            try {
                const body = await readFile(file);
                res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
                res.end(body);
            } catch {
                res.writeHead(404);
                res.end("Not found");
            }
        }).listen(port, () => resolve(server));
    });
}

/** Every page: the generated ones (each index.html under public/) and the hand-written ones. */
async function pages() {
    const found = [];
    async function walk(dir, url) {
        for (const entry of await readdir(dir, { withFileTypes: true })) {
            if (entry.isDirectory()) {
                if (!["admin", "img", "vendor"].includes(entry.name)) await walk(join(dir, entry.name), `${url}${entry.name}/`);
            } else if (entry.name === "index.html") found.push(url);
        }
    }
    await walk(root, "/");
    return [...found, "/app/signed-in.html"];
}

async function waitFor(url) {
    for (let i = 0; i < 50; i++) {
        if (
            await fetch(url).then(
                (r) => r.ok,
                () => false,
            )
        )
            return;
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`${url} didn't start`);
}

const findings = [];
const note = (where, what) => findings.push(`${where}: ${what}`);

async function axe(page, where) {
    if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ content: axeSource });
    const result = await page.evaluate(() =>
        // eslint-disable-next-line no-undef
        axe.run(document, {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
        }),
    );
    for (const v of result.violations) {
        const nodes = v.nodes
            .slice(0, 3)
            .map((n) => `${n.target.join(" ")}${n.any[0]?.message ? ` (${n.any[0].message})` : ""}`)
            .join("; ");
        note(where, `${v.id}: ${v.help}, ${v.nodes.length} element(s): ${nodes}`);
    }
}

/** At 320 px the admin fills the screen and list titles stay readable, not one letter a line. */
async function adminLayout(page, where) {
    const issues = await page.evaluate(() => {
        const found = [];
        const main = document.querySelector(".main");
        if (main && main.getBoundingClientRect().width < window.innerWidth - 2)
            found.push(`main column is ${Math.round(main.getBoundingClientRect().width)}px wide`);
        const tab = document.querySelector(".tabs-row .nav-label");
        if (tab && tab.getBoundingClientRect().width < 20) found.push("section tabs hide their names");
        for (const title of document.querySelectorAll(".item .title")) {
            const width = title.getBoundingClientRect().width;
            if (width > 0 && width < 96) found.push(`"${title.textContent.trim().slice(0, 40)}" is ${Math.round(width)}px wide`);
        }
        return found;
    });
    for (const issue of issues) note(where, issue);
}

/** At 320 px nothing scrolls sideways, and each element Tab reaches shows an outline or ring. */
async function reflowAndFocus(page, where) {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 1) note(where, `scrolls sideways by ${wide}px at 320px wide (WCAG 1.4.10)`);
    for (let i = 0; i < 60; i++) {
        await page.keyboard.press("Tab");
        const focus = await page.evaluate(() => {
            const e = document.activeElement;
            if (!e || e === document.body) return null;
            const s = getComputedStyle(e);
            const ring =
                (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ||
                s.boxShadow !== "none" ||
                [...document.querySelectorAll(":focus-within")].some(
                    (p) =>
                        p !== e &&
                        p.contains(e) &&
                        getComputedStyle(p).outlineStyle !== "none" &&
                        p !== document.documentElement &&
                        p !== document.body,
                );
            return {
                ring,
                name: `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""} "${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 30)}"`,
            };
        });
        if (!focus) break;
        if (!focus.ring) note(where, `${focus.name} shows no focus ring (WCAG 2.4.7)`);
    }
}

/**
 * Tuned's own dropdown (public/select.js) works from the keyboard as a native select does: its label focuses it, ↓
 * opens it on the chosen option, ↓ and Enter choose the next one and close it, Escape closes it without choosing, and
 * the hidden <select> the page reads follows along. Checked on the account's More seats card.
 */
async function dropdownKeys(context) {
    const where = "/account (signed in) › Extra seats dropdown";
    const page = await context.newPage();
    try {
        await page.goto("http://localhost:4191/account/", { waitUntil: "networkidle" });
        const box = page.locator("#buy-seats .tselect-button");
        const expanded = () => box.getAttribute("aria-expanded");
        const value = () => page.locator("#seat-count").inputValue();
        await page.evaluate(() => {
            window.changes = 0;
            document.getElementById("seat-count").addEventListener("change", () => window.changes++);
        });
        await page.locator('label[for="seat-count"]').click();
        if (!(await box.evaluate((el) => el === document.activeElement))) note(where, "its label doesn't focus it");
        if ((await box.getAttribute("role")) !== "combobox") note(where, "isn't a combobox");
        await page.keyboard.press("ArrowDown");
        if ((await expanded()) !== "true") note(where, "↓ doesn't open it");
        await page.keyboard.press("ArrowDown");
        const active = await box.getAttribute("aria-activedescendant");
        if (!active || (await page.locator(`#${active}`).getAttribute("role")) !== "option") note(where, "↓ doesn't highlight an option");
        await page.keyboard.press("Enter");
        if ((await expanded()) !== "false" || (await value()) !== "2") note(where, "Enter doesn't choose the highlighted option");
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("End");
        await page.keyboard.press("Escape");
        if ((await expanded()) !== "false" || (await value()) !== "2") note(where, "Escape doesn't close it without choosing");
        if ((await page.evaluate(() => window.changes)) !== 1) note(where, "the page isn't told of a choice once, by a change event");
        if ((await box.innerText()).trim() !== "2 seats") note(where, "doesn't show the chosen option");
    } catch (e) {
        note(where, `couldn't be checked: ${e.message}`);
    } finally {
        await page.close();
    }
}

const site = await serve(4190, { signedIn: false });
const signedIn = await serve(4191, { signedIn: true });
const withCopy = await serve(4192, { signedIn: true, copy: true });
const admin = spawn(process.execPath, [join(here, "admin-preview.mjs")], { stdio: "ignore" });
const browser = await chromium.launch();
try {
    await waitFor("http://localhost:4173/admin");
    const targets = [
        ...(await pages()).map((p) => ({ name: p, url: `http://localhost:4190${p}` })),
        { name: "/account (signed in)", url: "http://localhost:4191/account/" },
        { name: "/account (welcome to Premium)", url: "http://localhost:4191/account/?bought=premium_yearly&n=1" },
        { name: "/account/playlists (signed in)", url: "http://localhost:4191/account/playlists/" },
        { name: "/account/channels (signed in)", url: "http://localhost:4191/account/channels/" },
        { name: "/account/channels (app's copy)", url: "http://localhost:4192/account/channels/" },
        { name: "/watch (signed in)", url: "http://localhost:4192/watch/" },
        { name: "/admin", url: "http://localhost:4173/admin", sections: true },
    ];
    // Eight pages at a time, so the whole site takes well under a minute.
    const pool = async (items, run) => {
        const queue = [...items];
        await Promise.all(
            Array.from({ length: 8 }, async () => {
                while (queue.length) await run(queue.shift());
            }),
        );
    };
    const light = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce" });
    const dark = await browser.newContext({ colorScheme: "dark", reducedMotion: "reduce" });
    const phone = await browser.newContext({ viewport: { width: 320, height: 640 }, reducedMotion: "reduce" });
    const jobs = targets.flatMap((t) => [
        { t, context: light, scheme: "light" },
        { t, context: dark, scheme: "dark" },
        { t, context: phone, scheme: "320px" },
    ]);
    await pool(jobs, async ({ t, context, scheme }) => {
        const page = await context.newPage();
        try {
            await page.goto(t.url, { waitUntil: "networkidle" });
            if (scheme === "320px") {
                await reflowAndFocus(page, `${t.name} (320px)`);
                if (!t.sections) return;
                await adminLayout(page, `${t.name} (320px)`);
                const buttons = page.locator(".tabs-row button");
                for (let i = 0; i < (await buttons.count()); i++) {
                    const label = (await buttons.nth(i).innerText()).split("\n")[0];
                    await buttons.nth(i).click();
                    await page.waitForFunction((name) => (document.querySelector("h1")?.textContent || "").includes(name), label);
                    await reflowAndFocus(page, `${t.name} › ${label} (320px)`);
                    await adminLayout(page, `${t.name} › ${label} (320px)`);
                }
                return;
            }
            await axe(page, `${t.name} (${scheme})`);
            // The admin draws each of its sections when its button in the side menu is pressed.
            if (t.sections) {
                const buttons = page.locator(".nav button");
                for (let i = 0; i < (await buttons.count()); i++) {
                    const label = (await buttons.nth(i).innerText()).split("\n")[0];
                    await buttons.nth(i).click();
                    await page.waitForLoadState("networkidle");
                    await axe(page, `${t.name} › ${label} (${scheme})`);
                }
            }
        } catch (e) {
            note(`${t.name} (${scheme})`, `couldn't be checked: ${e.message}`);
        } finally {
            await page.close();
        }
    });
    await dropdownKeys(dark);
    const unique = [...new Set(findings)];
    if (unique.length) {
        console.error(`${unique.length} accessibility finding(s):\n${unique.map((f) => `  ${f}`).join("\n")}`);
        process.exitCode = 1;
    } else console.log(`Accessibility: ${targets.length} pages in light and dark, no findings.`);
} finally {
    await browser.close();
    admin.kill();
    site.close();
    signedIn.close();
    withCopy.close();
}
