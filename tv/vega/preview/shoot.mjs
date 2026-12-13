// Draws every preview scene at 1920 × 1080 (960 × 540 dp at 2×) into preview/out/screenshots, for the pull request
// and the store listing (docs/decisions/vega.md). Run after `npm run preview:build`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const out = fileURLToPath(new URL("./out", import.meta.url));
const shots = join(out, "screenshots");
mkdirSync(shots, { recursive: true });
const SCENES = [
    "for-you",
    "signin",
    "signin-offline",
    "manual",
    "loading",
    "loading-failed",
    "live",
    "live-refreshing",
    "player",
    "player-zap",
    "player-failed",
    "settings",
    "settings-refreshing",
    "movies",
    "movies-loading",
    "shows",
    "movie",
    "show",
    "movie-player",
    "live-favourites",
    "search",
    "search-guide",
    "movie-details",
    "movie-trailer",
    "movies-sorted",
    "movies-continue",
    "movies-continue-edit",
    "movies-continue-clear",
    "settings-playlists",
    "live-guide",
    "guide-fix",
    "reminder",
    "events",
    "events-reading",
    "tune-trying",
    "tune-found",
    "tune-none",
    "profiles",
    "profiles-pin",
    "profiles-pin-wrong",
    "live-kids",
    "settings-profile",
    "live-lists",
    "add-to-list",
    "add-to-list-new",
    "movie-lists",
    "settings-lists",
    "settings-simkl-code",
    "settings-trakt-code",
    "settings-captions",
    "whats-new",
    "movie-player-captions",
    "movie-player-timing",
    "movie-player-up-next",
];
// A few scenes in other languages: German for long words, Arabic right to left, Chinese for another script.
const LANGUAGE_SCENES = ["de-DE", "ar-EG", "zh-CN"].flatMap((lang) =>
    ["for-you", "live", "movies", "show", "settings"].map((scene) => ({ scene, lang })),
);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };

const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    try {
        const body = await readFile(join(out, path === "/" ? "index.html" : path));
        res.writeHead(200, { "Content-Type": types[extname(path)] ?? "text/html" }).end(body);
    } catch {
        res.writeHead(404).end();
    }
}).listen(0);
const port = server.address().port;
// CHROMIUM_PATH: a Chromium already on the machine, when Playwright's own download isn't there.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const failures = [];
page.on("pageerror", (e) => failures.push(e.message));
for (const scene of SCENES) {
    await page.goto(`http://localhost:${port}/?scene=${scene}`);
    await page.waitForTimeout(400);
    // Settings › Your lists is further down the page: scroll to it, as the remote would.
    const below = {
        "settings-lists": "Your lists",
        "settings-simkl-code": "Trakt",
        "settings-trakt-code": "Trakt",
        "settings-captions": "Captions",
    }[scene];
    if (below) {
        await page.getByText(below, { exact: true }).evaluate((e) => e.scrollIntoView({ block: "start" }));
        await page.waitForTimeout(100);
    }
    if (scene === "search-guide") await page.getByText("Harbour Finals", { exact: true }).waitFor();
    await page.screenshot({ path: join(shots, `vega-${scene}.png`) });
    if (scene === "settings") {
        await page.getByLabel("Search settings", { exact: true }).fill("guide days");
        await page.getByText("Guide days to keep", { exact: true }).waitFor();
        await page.getByText("Start recordings early and end late", { exact: true }).waitFor({ state: "hidden" });
        await page.screenshot({ path: join(shots, "vega-settings-search.png") });
    }
}
await page.goto(`http://localhost:${port}/?scene=movie-player-captions`);
await page.getByRole("button", { name: "Sleep timer", exact: true }).click();
await page.getByRole("button", { name: "15 min", exact: true }).waitFor();
await page.screenshot({ path: join(shots, "vega-sleep-timer.png") });
for (const { scene, lang } of LANGUAGE_SCENES) {
    await page.goto(`http://localhost:${port}/?scene=${scene}&lang=${lang}`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shots, `vega-${lang.slice(0, 2)}-${scene}.png`) });
}
await browser.close();
server.close();
if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
}
console.log(`${SCENES.length + LANGUAGE_SCENES.length + 1} screenshots in ${shots}`);
