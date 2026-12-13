// The Samsung TV app end to end in desktop Chromium, driven with the remote's keys: the welcome screen and its code,
// typing a playlist link, the numbered first download, For you, Live TV with the guide, playing, channel up, Back, then Movies,
// Shows and Settings. A local stand-in serves the playlist, the guide, three short clips and the sign-in relay. It
// checks there was never more than one stream connection, in the app and at the server, and saves a picture of each
// screen in test/out/.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { pbkdf2Sync } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium } from "playwright";

const root = new URL("..", import.meta.url).pathname;
const out = join(root, "test/out");
mkdirSync(out, { recursive: true });
if (!existsSync(join(root, "dist/index.html"))) throw new Error("Run `npm run build` first.");

// Three clips of a few seconds, each a different picture; WebM, which every Chromium plays.
const colours = ["testsrc", "smptebars", "rgbtestsrc"];
colours.forEach((src, i) => {
    const file = join(out, `clip${i}.webm`);
    if (!existsSync(file))
        execFileSync("ffmpeg", [
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            `${src}=size=1280x720:rate=25`,
            "-t",
            "60",
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            "libvpx",
            "-b:v",
            "1M",
            file,
        ]);
});

/** Android's id for a stream (`StableId`): FNV-1a 64 of kind, link tail and name, as signed decimal text. */
function androidId(kind, url, name) {
    const tail = url
        .split("?")[0]
        .split("/")
        .pop()
        .replace(/\.[^.]*$/, "");
    let hash = 0xcbf29ce484222325n;
    for (const byte of Buffer.from(`${kind}|${tail}|${name}`)) hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
    return BigInt.asIntN(64, hash).toString();
}
/** A PIN hashed as Android's `PinHash` does. */
const pinHash = (pin) => {
    const salt = Buffer.from("tuned-e2e-salt!!");
    return `v1:${salt.toString("base64")}:${pbkdf2Sync(pin, salt, 120_000, 32, "sha256").toString("base64")}`;
};
/**
 * The account's backup as the phone left it: a grown-up profile with a PIN and a list for game night, a kids one whose
 * favourite is Treehouse, CBC News renamed on the website, and Simkl connected on the phone.
 */
const backup = (base) =>
    `{"fingerprint":"f1","changedAt":1,"copy":{"playlists":[{"playlistUrl":"${base}/get.m3u","guideUrl":"${base}/guide.xml","name":"Home"}],` +
    `"settings":{"adult_pin":{"s":"${pinHash("4321")}"}},` +
    `"simkl":{"access":"s-acc","refresh":"s-ref","expiresAt":${now + 90 * 86400_000},"username":"Robin"},` +
    `"channelEdits":[{"itemId":${androidId(0, `${base}/live/0.webm`, "CBC News")},"name":"CBC National","logo":null}],"profiles":[` +
    `{"id":1,"name":"Sam","colour":1,"kids":false,"pinHash":"${pinHash("1234")}","createdAt":1,"avatar":"fox",` +
    `"lists":[{"id":31,"name":"Game night","position":1,"createdAt":1,"items":[{"itemId":${androidId(0, `${base}/live/1.webm`, "TSN 1")},"addedAt":1,"position":1}]}],` +
    `"history":[{"itemId":${androidId(1, `${base}/movie/1.mp4`, "Northern Lights (2019)")},"positionMs":600000,"durationMs":6000000,"watchedAt":${now - 60_000}},` +
    `{"itemId":${androidId(1, `${base}/movie/2.mp4`, "Harbour Town (2023)")},"positionMs":1200000,"durationMs":6000000,"watchedAt":${now - 120_000}}]},` +
    `{"id":2,"name":"Robin","colour":5,"kids":true,"createdAt":2,"avatar":"dragon","favourites":[{"itemId":${androidId(0, `${base}/live/2.webm`, "Treehouse")},"addedAt":1,"position":0}]}]}}`;
/** The backup as saved last (the TV saves its changes on top), and its version. */
let saved = null;
let savedVersion = 1;
/** Once true, the phone signs the TV in to the account as soon as the code shows. */
let phoneSignsIn = false;

let open = 0;
let highest = 0;
/** What catch-up recordings the app asked for. */
const replays = [];
const now = Date.now();
const xmltvTime = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, "").slice(0, 14) + " +0000";

function playlist(base) {
    const lines = ["#EXTM3U"];
    const channels = [
        ["news.ca", "CBC News", "News"],
        ["sport.ca", "TSN 1", "Sports"],
        ["kids.ca", "Treehouse", "Kids"],
        ["docs.ca", "Documentary Channel", "News"],
    ];
    // CBC News keeps three days of recordings, as a Kodi-style playlist says so (playlist.md › Catch-up).
    const catchUp = `catchup="default" catchup-days="3" catchup-source="${base}/catchup/{utc}-{duration}.webm"`;
    channels.forEach(([id, name, group], i) =>
        lines.push(
            `#EXTINF:-1 tvg-id="${id}" tvg-name="${name}" ${i === 0 ? catchUp + " " : ""}group-title="${group}",${name}`,
            `${base}/live/${i}.webm`,
        ),
    );
    for (const [i, movie] of ["The Long Field (2021)", "Northern Lights (2019)", "Harbour Town (2023)"].entries())
        lines.push(`#EXTINF:-1 group-title="Movies Drama",${movie}`, `${base}/movie/${i}.mp4`);
    for (const ep of ["Coast Guard S01 E01", "Coast Guard S01 E02", "Coast Guard S02 E01"])
        lines.push(`#EXTINF:-1 group-title="Series Drama",${ep}`, `${base}/series/${ep.replace(/\s/g, "")}.mkv`);
    return lines.join("\n");
}

function guide() {
    const shows = {
        "news.ca": ["The National", "Morning Live"],
        "sport.ca": ["Canucks vs Oilers", "SportsCentre"],
        "kids.ca": ["Cartoons", "Story Time"],
    };
    let xml = '<?xml version="1.0"?><tv>';
    for (const id of Object.keys(shows)) xml += `<channel id="${id}"><display-name>${id}</display-name></channel>`;
    // Something CBC News showed earlier, which its recordings can replay.
    xml += `<programme channel="news.ca" start="${xmltvTime(now - 9000_000)}" stop="${xmltvTime(now - 1800_000)}"><title>Morning Show</title></programme>`;
    for (const [id, [a, b]] of Object.entries(shows)) {
        xml += `<programme channel="${id}" start="${xmltvTime(now - 1800_000)}" stop="${xmltvTime(now + 1800_000)}"><title>${a}</title><desc>Tonight's top stories from across the country.</desc></programme>`;
        xml += `<programme channel="${id}" start="${xmltvTime(now + 1800_000)}" stop="${xmltvTime(now + 5400_000)}"><title>${b}</title></programme>`;
    }
    // A documentary starting in two minutes, so a reminder set on it in the grid comes at once (five minutes' lead).
    xml += `<channel id="docs.ca"><display-name>docs.ca</display-name></channel>`;
    xml += `<programme channel="docs.ca" start="${xmltvTime(now - 3600_000)}" stop="${xmltvTime(now + 120_000)}"><title>Nature Hour</title></programme>`;
    xml += `<programme channel="docs.ca" start="${xmltvTime(now + 120_000)}" stop="${xmltvTime(now + 3720_000)}"><title>Arctic Wild</title></programme>`;
    return xml + "</tv>";
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".xml": "text/xml" };

const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    const base = `http://localhost:${server.address().port}`;
    if (url.pathname === "/api/tv/code") {
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ status: "ok", code: "K7QF29MD", secret: "s".repeat(32), seconds: 600 }));
    }
    if (url.pathname === "/api/tv/take") {
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify(phoneSignsIn ? { status: "ok", link: "one-time" } : { status: "waiting" }));
    }
    const signedIn = req.headers.authorization === "Bearer tv-token";
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/api/auth/token")
        return res.end(JSON.stringify({ status: "ok", token: "tv-token", email: "viewer@example.com" }));
    if (url.pathname === "/api/account/seat")
        return signedIn ? res.end(JSON.stringify({ seat: "active", email: "viewer@example.com" })) : res.writeHead(401).end();
    if (url.pathname === "/api/backup") {
        if (!signedIn) return res.writeHead(401).end();
        saved ??= backup(base);
        if (req.method !== "PUT") return res.writeHead(200, { "X-Backup-Version": String(savedVersion) }).end(saved);
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
            if (req.headers["if-match"] !== `"${savedVersion}"`) return res.writeHead(409).end(JSON.stringify({ status: "conflict" }));
            saved = body;
            savedVersion++;
            res.end(JSON.stringify({ status: "ok", version: savedVersion }));
        });
        return;
    }
    res.removeHeader("Content-Type");
    if (url.pathname === "/get.m3u") return res.end(playlist(base));
    if (url.pathname === "/guide.xml") return res.end(guide());
    const stream = url.pathname.match(/^\/(live|movie|series|catchup)\/(.+)$/);
    if (stream) {
        if (stream[1] === "catchup") replays.push(stream[2]);
        const n = Number(stream[2].match(/\d/)?.[0] ?? 0) % 3;
        const file = join(out, `clip${n}.webm`);
        open++;
        highest = Math.max(highest, open);
        let closed = false;
        const done = () => {
            if (!closed) open--;
            closed = true;
        };
        res.on("close", done);
        res.writeHead(200, { "Content-Type": "video/webm", "Content-Length": statSync(file).size });
        return createReadStream(file).pipe(res);
    }
    const path = join(root, "dist", url.pathname === "/" ? "index.html" : url.pathname);
    if (!path.startsWith(join(root, "dist")) || !existsSync(path)) return res.writeHead(404).end();
    res.setHeader("Content-Type", types[extname(path)] ?? "application/octet-stream");
    res.end(readFileSync(path));
});
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch({
    args: ["--autoplay-policy=no-user-gesture-required"],
    // A Chromium already on the machine, when Playwright's own download isn't there.
    executablePath: process.env.CHROMIUM_PATH || undefined,
});
const errors = [];
/** The page's last console lines, printed when a step fails. */
const consoleLines = [];
/** A fresh TV (nothing saved) whose language is `locale`; Tizen hands the TV's menu language to the page the same way. */
const freshTv = async (locale) => {
    const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 }, locale });
    tv.on("pageerror", (e) => errors.push(String(e)));
    tv.on("console", (m) => {
        consoleLines.push(m.text());
        if (consoleLines.length > 30) consoleLines.shift();
        if (process.env.VERBOSE) console.log("page:", m.text());
    });
    return tv;
};
let page = await freshTv("en-CA");

const step = async (what, work) => {
    process.stdout.write(`${what}… `);
    await work();
    console.log("ok");
};
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const key = async (k, times = 1) => {
    for (let i = 0; i < times; i++) {
        await page.keyboard.press(k);
        await page.waitForTimeout(120);
    }
};
/** A key only a Samsung remote has (the colour keys), sent with its Tizen code. */
const remote = async (code) => {
    await page.evaluate((c) => {
        const event = new Event("keydown", { bubbles: true, cancelable: true });
        Object.defineProperty(event, "keyCode", { value: c });
        document.dispatchEvent(event);
    }, code);
    await page.waitForTimeout(150);
};
const GREEN = 404;
const YELLOW = 405;
const BLUE = 406;
/** What the remote is on; nothing when focus fell to the page itself (whose text holds every word on screen). */
const focused = () =>
    page.evaluate(() =>
        document.activeElement && document.activeElement !== document.body ? (document.activeElement.textContent ?? "") : "",
    );
/** For you is Home (docs/decisions/home.md); Live TV is the rail's third item, under Search and For you. */
const openLive = async (toward = "ArrowRight") => {
    await page.locator(".rail .rail-item").nth(2).click();
    await page.locator(".channel").first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(200);
    await key(toward);
    // Right (left in Arabic) from the rail lands on the chips above the list; down goes into the channels.
    const onChannel = () => page.evaluate(() => !!document.activeElement?.querySelector(".channel"));
    for (let i = 0; i < 4 && !(await onChannel()); i++) await key("ArrowDown");
};

try {
    await page.goto(base);
    await step("Welcome screen shows a code", async () => {
        await page.getByText("K7QF-29MD").waitFor({ timeout: 10_000 });
        await page.waitForTimeout(300);
        await shot("1-welcome");
    });
    await step("Type a playlist link with the remote", async () => {
        if (!(await focused()).includes("Type a login")) throw new Error(`Focus is on "${await focused()}"`);
        await key("Enter");
        await page.getByText("Xtream login").waitFor();
        await page.waitForTimeout(200);
        await key("ArrowRight");
        await key("Enter");
        await key("ArrowDown");
        await page.keyboard.type(`${base}/get.m3u`);
        await key("ArrowDown");
        await page.keyboard.type(`${base}/guide.xml`);
        await key("ArrowDown"); // optional name
        await shot("2-type-login");
        await key("ArrowDown");
        if (!(await focused()).includes("Add playlist")) throw new Error(`Focus is on "${await focused()}"`);
        await key("Enter");
    });
    await step("For you after the first download, with Live TV one click away", async () => {
        await page.locator(".for-you").waitFor({ timeout: 20_000 });
        await page.locator(".rail-item.picked", { hasText: "For you" }).waitFor();
        // Today's game, found in the guide, is a shelf; nothing here plays until it is picked.
        await page.locator(".shelf", { hasText: "Live events" }).getByText("Canucks vs Oilers").waitFor({ timeout: 10_000 });
        await page.waitForTimeout(300);
        await shot("3a-for-you");
        if (!(await page.evaluate(() => !!document.activeElement?.closest(".for-you"))))
            throw new Error(`For you left the remote on "${await focused()}"`);
        // Nothing on For you previews a stream: the stand-in provider hasn't had one connection yet.
        if (highest > 0) throw new Error("For you opened a stream");
        await openLive();
    });
    await step("Live TV with the guide", async () => {
        await page.locator(".channel").first().waitFor({ timeout: 20_000 });
        await page.getByText("The National").first().waitFor({ timeout: 10_000 });
        await page.waitForTimeout(300);
        await shot("3-live-tv");
        if (!(await focused()).includes("CBC News")) throw new Error(`Focus is on "${await focused()}"`);
        // A focused element taken off the page (a screen or a list redrawn under the remote) leaves the remote on
        // the screen's likely choice, never on nothing.
        await page.evaluate(() => {
            const temp = document.createElement("button");
            temp.setAttribute("data-focus", "");
            document.querySelector("[data-layer]")?.appendChild(temp);
            temp.focus();
            temp.remove();
        });
        await page.waitForTimeout(200);
        if (!(await focused()).includes("CBC News")) throw new Error(`After a redraw the remote is on "${await focused()}"`);
    });
    await step("OK plays the channel", async () => {
        await key("Enter");
        await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.5, null, { timeout: 15_000 });
        await page.waitForTimeout(500);
        await shot("4-player");
    });
    await step("Sleep timer opens, starts and turns off", async () => {
        await key("ArrowUp");
        await page.getByRole("button", { name: "Sleep timer", exact: true }).click();
        await page.getByRole("button", { name: "15 min", exact: true }).click();
        await page.getByRole("button", { name: "Sleep timer: 15m", exact: true }).click();
        const turnOff = page.getByRole("button", { name: "Turn off", exact: true });
        await turnOff.waitFor();
        await shot("4a-sleep-timer");
        await turnOff.click();
        await page.getByRole("button", { name: "Sleep timer", exact: true }).waitFor();
    });
    await step("Channel up changes channel", async () => {
        await key("PageUp");
        await page.locator(".banner").getByText("TSN 1").waitFor();
        await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.5, null, { timeout: 15_000 });
        await key("PageUp", 3);
        await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.5, null, { timeout: 15_000 });
    });
    await step("Back hides the controls, then stops", async () => {
        await page.waitForTimeout(5500);
        await key("Escape");
        await page.locator(".player").waitFor({ state: "detached", timeout: 5000 });
        await page.waitForTimeout(300);
        const playing = await page.evaluate(() => document.body.classList.contains("playing"));
        if (playing) throw new Error("Still playing after Back");
    });
    await step("Live events lists the game and Back returns to Live TV", async () => {
        await page.getByRole("button", { name: "Live events" }).click();
        await page.getByText("Canucks vs Oilers").waitFor({ timeout: 8000 });
        await page.getByText("Auto-tune").first().waitFor();
        await page.waitForTimeout(300);
        await shot("8b-live-events");
        await key("Escape");
        await page.locator(".channel").first().waitFor();
        // Back returns to the Live events chip. The guide step starts from a channel, which the grid replaces.
        for (let i = 0; i < 6 && !(await focused()).includes("CBC News"); i++) await key("ArrowDown");
        if (!(await focused()).includes("CBC News")) throw new Error(`Back from events left focus on "${await focused()}"`);
    });
    await step("Live TV switches between Guide and List using ordinary remote keys", async () => {
        await key("ArrowUp");
        for (let i = 0; i < 8 && (await focused()).trim() !== "Guide"; i++) await key("ArrowLeft");
        if ((await focused()).trim() !== "Guide") throw new Error(`Cannot reach Guide. Focus is on "${await focused()}"`);
        await key("Enter");
        await page.locator(".grid").waitFor();
        await page.getByRole("button", { name: "List", exact: true }).waitFor();
        // The grid takes focus when it opens; climb back to the List chip before OK.
        for (let i = 0; i < 12 && (await focused()).trim() !== "List"; i++) await key("ArrowUp");
        for (let i = 0; i < 8 && (await focused()).trim() !== "List"; i++) await key("ArrowLeft");
        if ((await focused()).trim() !== "List") throw new Error(`Cannot reach List. Focus is on "${await focused()}"`);
        await key("Enter");
        await page.locator(".channel").first().waitFor();
        await page.getByRole("button", { name: "Guide", exact: true }).waitFor();
        for (let i = 0; i < 6 && !(await focused()).includes("CBC News"); i++) await key("ArrowDown");
        if (!(await focused()).includes("CBC News")) throw new Error(`Focus is on "${await focused()}"`);
    });
    await step("Green shows the guide grid, and a past programme replays from its recording", async () => {
        await remote(GREEN);
        await page.locator(".grid").waitFor();
        await page.locator(".prog.on").getByText("The National").waitFor({ timeout: 5000 });
        await page.waitForTimeout(300);
        await shot("8-guide-grid");
        await key("ArrowLeft");
        await page.locator(".prog.on").getByText("Morning Show").waitFor({ timeout: 5000 });
        await page.getByText("OK plays it from the start").waitFor();
        await page.waitForTimeout(300);
        await shot("9-catch-up");
        await key("Enter");
        await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.5, null, { timeout: 15_000 });
        const start = Math.floor((now - 9000_000) / 1000);
        if (replays[replays.length - 1] !== `${start}-7200.webm`) throw new Error(`Asked for the recording ${replays.join(", ")}`);
        await page.waitForTimeout(5500);
        await key("Escape");
        await page.locator(".player").waitFor({ state: "detached", timeout: 5000 });
    });
    await step("OK on a later programme in the grid sets a reminder, which comes due with Watch", async () => {
        await page.locator(".grid").waitFor();
        await key("ArrowRight");
        await page.locator(".prog.on").getByText("The National").waitFor({ timeout: 5000 });
        for (let i = 0; i < 4 && !(await page.locator(".prog.on").innerText()).includes("Nature Hour"); i++) await key("ArrowDown");
        await key("ArrowRight");
        await page.locator(".prog.on").getByText("Arctic Wild").waitFor({ timeout: 5000 });
        await page.getByText("OK reminds you when it starts · Red records it").waitFor();
        await key("Enter");
        await page.locator(".prog").filter({ hasText: "Arctic Wild" }).getByText("⏰").waitFor({ timeout: 5000 });
        // It starts within the five minutes' lead, so it comes due at once, over the grid.
        await page.getByText("Arctic Wild is starting on Documentary Channel.").waitFor({ timeout: 5000 });
        await page.waitForTimeout(300);
        await shot("9b-guide-reminder");
        await key("Enter");
        await page.locator(".player").waitFor({ timeout: 5000 });
        await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.5, null, { timeout: 15_000 });
        await page.waitForTimeout(5500);
        await key("Escape");
        await page.locator(".player").waitFor({ state: "detached", timeout: 5000 });
        await remote(GREEN);
        await page.locator(".channel").first().waitFor();
        await page.waitForTimeout(300);
    });
    await step("Search finds a programme title in the guide", async () => {
        await key("ArrowLeft", 3);
        // Search sits above For you and Live TV on the rail.
        for (let i = 0; i < 6 && !(await focused()).includes("Search"); i++) await key("ArrowUp");
        // Land on the box itself; the rail can stay focused after ArrowUp onto Search.
        const box = page.locator("input[type=search]");
        await box.waitFor();
        await box.click();
        await page.keyboard.type("National");
        await page.getByText("In the guide").waitFor({ timeout: 10_000 });
        await page.getByText("The National").waitFor();
        await page.getByText(/On now/).waitFor();
        await page.waitForTimeout(300);
        await shot("4b-search-guide");
        await key("ArrowDown");
        await key("Enter");
        await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.5, null, { timeout: 15_000 });
        await page.waitForTimeout(5500);
        await key("Escape");
        await page.locator(".player").waitFor({ state: "detached", timeout: 5000 });
    });
    await step("Movies", async () => {
        await page.locator(".rail").getByText("Movies", { exact: true }).click();
        await page.locator(".poster").first().waitFor({ timeout: 10_000 });
        await page.waitForTimeout(400);
        await shot("5-movies");
    });
    await step("Shows and a show's episodes", async () => {
        await page.locator(".rail").getByText("Shows", { exact: true }).click();
        await page.getByText("Coast Guard").first().waitFor();
        await page.waitForTimeout(300);
        await key("ArrowRight");
        await key("ArrowDown");
        if (!(await focused()).includes("Coast Guard")) throw new Error(`Down left the grid for "${await focused()}"`);
        await key("Enter");
        await page.getByText("Season 2").waitFor({ timeout: 5000 });
        await page.waitForTimeout(300);
        await shot("6-show");
        await key("Escape");
    });
    await step("Settings", async () => {
        await page.locator(".rail").getByText("Settings", { exact: true }).click();
        await page.getByText("Channel numbers").waitFor();
        await page.waitForTimeout(300);
        await shot("7-settings");
        // Settings › Captions with its preview, drawn in the caption style.
        await page.locator(".caption-preview .caption-overlay").scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        await shot("7b-captions");
        const search = page.getByRole("textbox", { name: "Search settings" });
        await search.fill("guide days");
        const days = page.getByRole("button", { name: /Guide days to keep/ });
        await days.waitFor();
        await page.getByText("Channel numbers").waitFor({ state: "hidden" });
        if (!(await days.innerText()).includes("3 days")) throw new Error("Guide days must default to 3");
        await days.focus();
        await key("ArrowRight");
        if (!(await days.innerText()).includes("5 days")) throw new Error("Right did not step guide days");
        await key("ArrowLeft");
        if (!(await days.innerText()).includes("3 days")) throw new Error("Left did not step guide days");
        await shot("7c-settings-search");
        await search.fill("no such setting");
        await page.getByText('Nothing found for "no such setting"').waitFor();
        await search.fill("");
        await page.getByText("Channel numbers").waitFor();
    });
    await step("Settings › What's new", async () => {
        const versionRow = page.locator("button.row", { hasText: "What's new" });
        await versionRow.scrollIntoViewIfNeeded();
        await versionRow.click();
        await page.locator(".whats-new-header").waitFor({ timeout: 5_000 });
        const cards = page.locator(".whats-new-card");
        await page.waitForFunction(() => document.activeElement === document.querySelector(".whats-new-card"));
        await shot("7c-whats-new");
        await key("ArrowDown");
        assert.equal(await cards.nth(1).evaluate((card) => card === document.activeElement), true);
        await key("ArrowLeft");
        assert.equal(await focused(), "Done");
        await key("Enter");
        await versionRow.waitFor();
        await versionRow.click();
        await page.locator(".whats-new-header").waitFor();
        await key("Escape");
        await page.locator(".whats-new-header").waitFor({ state: "detached", timeout: 5_000 });
    });
    // The same TV in other languages (docs/decisions/languages.md): German for long words, Arabic drawn right to left,
    // Chinese for another script. Each adds the playlist by its link, as above, then shows Live TV and Settings.
    for (const [locale, words] of [
        ["de-DE", { settings: "Einstellungen", channelNumbers: "Sendernummern" }],
        ["ar-EG", { settings: "الإعدادات", channelNumbers: "أرقام القنوات" }],
        ["zh-CN", { settings: "设置", channelNumbers: "频道号" }],
    ]) {
        await step(`In ${locale}`, async () => {
            const app = await page.evaluate(() => window.__tuned.connections());
            if (app.highest > 1) throw new Error("More than one stream connection was open at once");
            await page.close();
            page = await freshTv(locale);
            const tag = locale.slice(0, 2);
            // Arabic is mirrored, so what sits to the right in English sits to the left, and the remote follows it.
            const [toward, away] = tag === "ar" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
            await page.goto(base);
            await page.getByText("K7QF-29MD").waitFor({ timeout: 10_000 });
            await page.waitForTimeout(300);
            await shot(`${tag}-1-welcome`);
            await key("Enter");
            await page.locator("input").first().waitFor();
            await page.waitForTimeout(200);
            await key(toward);
            await key("Enter");
            await key("ArrowDown");
            await page.keyboard.type(`${base}/get.m3u`);
            await key("ArrowDown");
            await page.keyboard.type(`${base}/guide.xml`);
            await key("ArrowDown"); // optional name
            await key("ArrowDown");
            await key("Enter");
            await page.locator(".for-you").waitFor({ timeout: 20_000 });
            await page.waitForTimeout(300);
            await shot(`${tag}-2-for-you`);
            await openLive(toward);
            await page.getByText("The National").first().waitFor({ timeout: 10_000 });
            await page.waitForTimeout(300);
            await shot(`${tag}-2-live-tv`);
            await key(away, 4);
            for (let i = 0; i < 7 && !(await focused()).includes(words.settings); i++) await key("ArrowDown");
            await page.getByText(words.channelNumbers).waitFor();
            await page.waitForTimeout(300);
            await shot(`${tag}-3-settings`);
        });
    }
    await step("Who's watching, a kids profile, and a PIN", async () => {
        await page.close();
        page = await freshTv("en-CA");
        phoneSignsIn = true;
        await page.goto(base);
        // Account sign-in restores the playlist saved in the backup, then asks who is watching.
        await page.getByText("Who's watching?").waitFor({ timeout: 20_000 });
        await page.waitForTimeout(300);
        await shot("10-whos-watching");
        if (!(await focused()).includes("Sam")) throw new Error(`Focus is on "${await focused()}"`);
        await key("ArrowRight");
        await key("Enter");
        // A kids profile opens on For you too, with its favourite channel as a shelf.
        await page.locator(".shelf", { hasText: "Favourite channels" }).getByText("Treehouse").waitFor({ timeout: 10_000 });
        await openLive();
        await page.locator(".channel").first().waitFor({ timeout: 10_000 });
        await page.getByText("Favourites").first().waitFor({ timeout: 5000 });
        const names = await page.locator(".channel .name").allTextContents();
        if (names.join() !== "Treehouse") throw new Error(`A kids profile sees ${names.join(", ")}`);
        if (await page.locator(".rail").getByText("Settings").count()) throw new Error("A kids profile has Settings");
        await page.waitForTimeout(300);
        await shot("11-kids-profile");
        await key("ArrowLeft", 3);
        for (let i = 0; i < 7 && !(await focused()).includes("Robin"); i++) await key("ArrowDown");
        await key("Enter");
        await page.getByText("Who's watching?").waitFor();
        await page.waitForTimeout(300);
        await key("ArrowLeft");
        await key("Enter");
        await page.getByText("Enter Sam's PIN").waitFor();
        await page.keyboard.type("1111");
        await page.waitForTimeout(200);
        await key("Enter");
        await page.getByText("That PIN isn't right.").waitFor({ timeout: 10_000 });
        await page.waitForTimeout(300);
        await shot("12-pin");
        await page.keyboard.type("1234");
        await page.waitForTimeout(200);
        await key("Enter");
        await page.getByText("Who's watching?").waitFor({ state: "detached", timeout: 10_000 });
        // Sam's For you: the hero starts on what Sam was watching, the remote on More info, and right moves it on.
        await page.locator(".hero .hero-badge", { hasText: "Continue" }).waitFor({ timeout: 10_000 });
        await page.locator(".shelf", { hasText: "Continue watching" }).getByRole("button", { name: "Harbour Town" }).waitFor();
        await page.waitForTimeout(300);
        if ((await focused()).trim() !== "More info") throw new Error(`For you's hero left the remote on "${await focused()}"`);
        await shot("12b-for-you");
        const first = await page.locator(".hero-title").textContent();
        await key("ArrowRight");
        if ((await page.locator(".hero-title").textContent()) === first) throw new Error("Right didn't move the hero");
        if ((await focused()).trim() !== "More info") throw new Error(`Right moved the remote to "${await focused()}"`);
        await openLive();
        await page.locator(".channel").nth(3).waitFor({ timeout: 10_000 });
        phoneSignsIn = false;
    });
    await step("Your own lists, a renamed channel, and Favourites in the account", async () => {
        await page.getByText("CBC National").first().waitFor({ timeout: 5000 });
        await page.locator(".chip", { hasText: "Game night" }).waitFor({ timeout: 5000 });
        // Live TV was opened from For you with the remote in the list already.
        if (!(await page.evaluate(() => !!document.activeElement?.querySelector(".channel")))) await key("ArrowRight");
        for (let i = 0; i < 4 && !(await focused()).includes("CBC National"); i++) await key("ArrowUp");
        if (!(await focused()).includes("CBC National")) throw new Error(`Focus is on "${await focused()}"`);
        await remote(BLUE);
        await page.getByText("Add CBC National to a list").waitFor();
        await page.waitForTimeout(300);
        await shot("13-add-to-list");
        const cbc = androidId(0, `${base}/live/0.webm`, "CBC News");
        await key("Enter");
        await page.locator('.dialog.lists [role="checkbox"][aria-checked="true"]').waitFor({ timeout: 10_000 });
        if (!saved.includes(`{"itemId":${cbc},`)) throw new Error("Game night didn't get CBC News in the account");
        await key("ArrowDown");
        await key("Enter");
        await page.getByPlaceholder("List name").waitFor();
        await page.keyboard.type("Evening");
        await key("ArrowDown");
        await key("Enter");
        await page.locator(".dialog.lists .row", { hasText: "Evening" }).waitFor({ timeout: 10_000 });
        if (!saved.includes('"name":"Evening"')) throw new Error("The new list isn't in the account");
        await key("Escape");
        await page.locator(".dialog.lists").waitFor({ state: "detached" });
        await remote(YELLOW);
        await page.locator(".chip", { hasText: "Evening" }).waitFor({ timeout: 10_000 });
        await page.waitForTimeout(1500);
        const copy = JSON.parse(saved.replace(/(?<=[:\[,])-?\d{16,}/g, (d) => `"${d}"`)).copy;
        if (!copy.profiles[0].favourites?.some((f) => f.itemId === cbc)) throw new Error("Yellow didn't add a favourite to the account");
        await page.waitForTimeout(300);
        await shot("14-lists-on-live-tv");
        await key("ArrowLeft", 3);
        for (let i = 0; i < 6 && !(await focused()).includes("Settings"); i++) await key("ArrowDown");
        await key("Enter");
        await page.getByText("Your lists").waitFor();
        await page.waitForTimeout(300);
        await shot("15-your-lists");
    });
    await step("Continue watching: Edit removes a film, Clear all asks first, and the account drops them", async () => {
        await key("Escape");
        await key("ArrowLeft", 4);
        for (let i = 0; i < 6 && !(await focused()).includes("Movies"); i++) await key("ArrowUp");
        await page.locator(".chip", { hasText: "Continue watching" }).waitFor({ timeout: 10_000 });
        await key("ArrowRight");
        for (let i = 0; i < 4 && !(await focused()).includes("Continue watching"); i++) await key("ArrowUp");
        for (let i = 0; i < 4 && !(await focused()).includes("Continue watching"); i++) await key("ArrowLeft");
        // Landing on a group picks it after a short pause; then Edit sits where Sort was.
        await page.locator(".chip", { hasText: "Edit" }).waitFor({ timeout: 5000 });
        await key("ArrowRight");
        if ((await focused()) !== "Edit") throw new Error(`Right of Continue watching is "${await focused()}"`);
        await key("Enter");
        await page.locator(".dialog.continue-edit").waitFor();
        await page.waitForTimeout(300);
        if (!(await focused()).includes("Northern Lights")) throw new Error(`Edit opened on "${await focused()}"`);
        await shot("15b-continue-edit");
        const northern = androidId(1, `${base}/movie/1.mp4`, "Northern Lights (2019)");
        const harbour = androidId(1, `${base}/movie/2.mp4`, "Harbour Town (2023)");
        await key("Enter");
        await page.locator(".dialog.continue-edit .row", { hasText: "Northern Lights" }).waitFor({ state: "detached" });
        await page.waitForFunction(() => !document.querySelector(".dialog.continue-edit [aria-busy], .dialog.continue-edit .spinner"));
        await page.waitForTimeout(500);
        if (saved.includes(`"itemId":${northern},`)) throw new Error("Northern Lights is still in the account's history");
        if (!(await focused()).includes("Harbour Town")) throw new Error(`After removing, focus is on "${await focused()}"`);
        await key("ArrowUp");
        if ((await focused()) !== "Clear all") throw new Error(`Up from the list is "${await focused()}"`);
        await key("Enter");
        await page.getByText("Clear Continue watching?").waitFor();
        await page.waitForTimeout(300);
        await shot("15c-continue-clear");
        if ((await focused()) !== "Cancel") throw new Error(`The question opened on "${await focused()}"`);
        await key("Escape");
        await page.getByText("Clear Continue watching?").waitFor({ state: "detached" });
        await page.locator(".dialog.continue-edit .row", { hasText: "Harbour Town" }).waitFor();
        await key("ArrowUp");
        await key("Enter");
        await key("ArrowRight");
        await key("Enter");
        await page.locator(".dialog.continue-edit").waitFor({ state: "detached", timeout: 5000 });
        await page.waitForTimeout(1000);
        if (saved.includes(`"itemId":${harbour},`)) throw new Error("Clear all left Harbour Town in the account's history");
        if (await page.locator(".chip", { hasText: "Edit" }).count()) throw new Error("Continue watching is still there");
        await key("ArrowLeft", 4);
        for (let i = 0; i < 6 && !(await focused()).includes("Settings"); i++) await key("ArrowDown");
        await key("Enter");
        await page.getByText("Your lists").waitFor();
    });
    await step("Trakt with a code, Simkl from the phone, and what plays sent to both", async () => {
        // Stand-ins for Trakt and Simkl: nothing leaves the machine.
        const asked = { trakt: [], simkl: [] };
        let polls = 0;
        const cors = {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "GET, POST",
        };
        const answer = (route, status, body) =>
            route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(body) });
        await page.route("https://api.trakt.tv/**", (route) => {
            const req = route.request();
            if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
            const path = new URL(req.url()).pathname;
            asked.trakt.push(`${req.method()} ${path}`);
            if (path === "/oauth/device/code")
                return answer(route, 200, {
                    device_code: "dev",
                    user_code: "4F7A21C9",
                    verification_url: "https://trakt.tv/activate",
                    expires_in: 600,
                    interval: 1,
                });
            if (path === "/oauth/device/token")
                return ++polls < 2
                    ? answer(route, 400, {})
                    : answer(route, 200, {
                          access_token: "t-acc",
                          refresh_token: "t-ref",
                          expires_in: 7_776_000,
                          created_at: Math.floor(Date.now() / 1000),
                      });
            if (path === "/users/settings") return answer(route, 200, { user: { username: "sam" } });
            if (path.startsWith("/scrobble/")) return answer(route, 201, {});
            return answer(route, 404, {});
        });
        await page.route("https://api.simkl.com/**", (route) => {
            const req = route.request();
            if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
            const path = new URL(req.url()).pathname;
            asked.simkl.push(`${req.method()} ${path}`);
            return answer(route, path.startsWith("/scrobble/") ? 201 : 404, {});
        });
        await page.getByText("Connected to Simkl as Robin").waitFor({ timeout: 10_000 });
        await key("ArrowRight");
        for (let i = 0; i < 20 && !(await focused()).includes("Connect Trakt"); i++) await key("ArrowDown");
        if (!(await focused()).includes("Connect Trakt")) throw new Error(`Focus is on "${await focused()}"`);
        await key("Enter");
        await page.getByText("4F7A21C9").waitFor({ timeout: 5000 });
        await page.waitForTimeout(300);
        await shot("16-trakt-code");
        await page.locator(".dialog.service", { hasText: "Connected to Trakt as sam" }).waitFor({ timeout: 10_000 });
        if (!(await focused()).includes("Done")) throw new Error(`Focus is on "${await focused()}"`);
        await key("Enter");
        await page.locator(".dialog.service").waitFor({ state: "detached" });
        await page.getByText("Connected to Trakt as sam").waitFor();
        await page.waitForTimeout(300);
        if (!(await focused()).includes("Disconnect")) throw new Error(`Focus went to "${await focused()}", not back to Trakt`);
        await shot("17-trakt-and-simkl");
        // A movie plays: both hear it start, and stop where it got to.
        await key("ArrowLeft", 3);
        for (let i = 0; i < 8 && !(await focused()).includes("Movies"); i++) await key("ArrowUp");
        await page.locator(".poster").first().waitFor();
        await key("ArrowRight");
        await key("Enter");
        await page.getByRole("button", { name: "Play" }).waitFor();
        await page.waitForTimeout(200);
        await key("Enter");
        await page.waitForFunction(() => window.__tuned.playback().state === "playing", null, { timeout: 15_000 });
        for (let i = 0; i < 30 && !(asked.trakt.includes("POST /scrobble/start") && asked.simkl.includes("POST /scrobble/start")); i++)
            await page.waitForTimeout(100);
        if (!asked.trakt.includes("POST /scrobble/start")) throw new Error(`Trakt wasn't told the movie started: ${asked.trakt}`);
        if (!asked.simkl.includes("POST /scrobble/start")) throw new Error(`Simkl wasn't told the movie started: ${asked.simkl}`);
        await page.waitForTimeout(3000);
        for (let i = 0; i < 3 && (await page.evaluate(() => window.__tuned.playback().state)) !== "idle"; i++) await key("Escape");
        for (let i = 0; i < 30 && !asked.trakt.includes("POST /scrobble/stop"); i++) await page.waitForTimeout(100);
        if (!asked.trakt.includes("POST /scrobble/stop")) throw new Error(`Trakt wasn't told the movie stopped: ${asked.trakt}`);
    });
    const app = await page.evaluate(() => window.__tuned.connections());
    console.log(`Stream connections at once: app ${app.highest}, server ${highest}`);
    if (app.highest > 1 || highest > 1) throw new Error("More than one stream connection was open at once");
    if (errors.length) throw new Error(`Page errors:\n${errors.join("\n")}`);
    console.log(`Pictures in ${out}`);
} catch (error) {
    await shot("failure").catch(() => undefined);
    // What the player was doing, so a failure says why without a rerun.
    const state = await page
        .evaluate(() => {
            const v = document.querySelector("video");
            const p = window.__tuned.playback();
            return {
                playback: { state: p.state, item: p.item?.name, buffering: p.buffering },
                focused: document.activeElement?.outerHTML.slice(0, 160),
                layers: document.querySelectorAll("[data-layer]").length,
                video: v && {
                    src: v.currentSrc,
                    readyState: v.readyState,
                    networkState: v.networkState,
                    paused: v.paused,
                    time: v.currentTime,
                    error: v.error?.message,
                },
            };
        })
        .catch(() => null);
    console.error("Player:", JSON.stringify(state), "server streams open:", open);
    console.error("Page console:\n" + consoleLines.join("\n"));
    console.error(`\n${error.stack ?? error}`);
    process.exitCode = 1;
} finally {
    await browser.close();
    server.close();
}
