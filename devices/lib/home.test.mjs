import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { CHANNELS, CHAPTER_CAPTIONS, TIDY_EXAMPLES, TRY_STEPS, channelForKey, hourProgress } from "../public/home.js";

const pub = new URL("../public/", import.meta.url);

test("the hero phone changes channel with Up, Down and the number keys, and wraps around", () => {
    assert.equal(channelForKey("ArrowDown", 0), 1);
    assert.equal(channelForKey("ArrowDown", CHANNELS.length - 1), 0);
    assert.equal(channelForKey("ArrowUp", 0), CHANNELS.length - 1);
    assert.equal(channelForKey("3", 0), 2);
    assert.equal(channelForKey(String(CHANNELS.length + 1), 0), -1, "a number past the last channel does nothing");
    assert.equal(channelForKey("0", 0), -1);
    assert.equal(channelForKey("a", 0), -1);
});

test("the first channel's progress bar follows the clock through the hour", () => {
    assert.equal(hourProgress(new Date(2026, 11, 5, 20, 0, 0)), 0);
    assert.equal(hourProgress(new Date(2026, 11, 5, 20, 30, 0)), 0.5);
    assert.ok(hourProgress(new Date(2026, 11, 5, 20, 59, 59)) < 1);
});

test("every channel and every phone picture on the landing page has a dark and a light picture", () => {
    for (const c of CHANNELS) {
        assert.ok(existsSync(new URL(`.${c.src}.webp`, pub)), `${c.src}.webp`);
        assert.ok(existsSync(new URL(`.${c.src}-light.webp`, pub)), `${c.src}-light.webp`);
    }
    const html = readFileSync(new URL("index.html", pub), "utf8");
    for (const [, src] of html.matchAll(/srcset="(\/img\/[^"]+-light\.webp)"/g)) assert.ok(existsSync(new URL(`.${src}`, pub)), src);
});

test("only the landing page loads home.js, and its hero has the Google Play QR code", () => {
    const html = readFileSync(new URL("index.html", pub), "utf8");
    assert.ok(html.includes('<script type="module" src="/home.js"></script>'));
    assert.ok(!readFileSync(new URL("blog/index.html", pub), "utf8").includes("/home.js"));
    assert.ok(html.includes('src="/img/play-qr.svg"'));
    assert.ok(existsSync(new URL("img/play-qr.svg", pub)));
});

test("chapter film and try walkthrough use real app screens, and tidy story is rule-based", () => {
    assert.equal(CHAPTER_CAPTIONS.length, CHANNELS.length);
    assert.ok(TRY_STEPS.every((s) => s.channel >= 0 && s.channel < CHANNELS.length));
    assert.ok(TIDY_EXAMPLES.length >= 3, "several rule-based tidy examples");
    assert.ok(TIDY_EXAMPLES.every((e) => e.before && e.after && e.chip));
    const html = readFileSync(new URL("index.html", pub), "utf8");
    assert.ok(html.includes("data-film"), "chaptered product film");
    assert.ok(html.includes("data-try"), "Try Tuned walkthrough");
    assert.ok(html.includes("data-tidy"), "tidy before/after story");
    assert.ok(html.includes("UK | MERIDIAN NEWS [HD]"));
    assert.ok(html.includes("Meridian News"));
    assert.ok(html.includes("no AI") || html.includes("No AI") || html.includes("without hosted AI"));
});
