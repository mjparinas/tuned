import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES, missingKeys } from "./i18n.ts";
import { bundleReleaseNotes, countReleaseChanges, parseReleaseNotes } from "./release-notes.ts";
import { formatWhatsNewCounts, WHATS_NEW } from "./whats-new-copy.ts";

// Mirrors core/src/test/kotlin/com/tunedplayer/app/core/ReleaseNotesTest.kt.
const RAW_NOTES = `## What's Changed
* fix: the guide skipped a day after midnight (#140) by @mjparinas in https://github.com/mjparinas/tuned/pull/140
* feat: keep playing in the background, with a setting to turn it off (#150) by @mjparinas in https://github.com/mjparinas/tuned/pull/150
* build(deps): bump the gradle group with 3 updates by @dependabot[bot] in https://github.com/mjparinas/tuned/pull/141
* Bump actions/checkout from 4 to 5 by @dependabot[bot] in https://github.com/mjparinas/tuned/pull/142
* perf: Shows open faster by @mjparinas in https://github.com/mjparinas/tuned/pull/143
* feat(player)!: tunnelled playback on Android TV by @mjparinas in https://github.com/mjparinas/tuned/pull/149
* docs: decision record by @mjparinas in https://github.com/mjparinas/tuned/pull/144
* Promote staging to main (2026-11-18) by @mjparinas in https://github.com/mjparinas/tuned/pull/145

## New Contributors
* @someone made their first contribution in https://github.com/mjparinas/tuned/pull/146

**Full Changelog**: https://github.com/mjparinas/tuned/compare/v1.9.0...v1.10.0`;

test("sorts changes by kind and cleans them (ReleaseNotesTest parity)", () => {
    assert.deepEqual(parseReleaseNotes(RAW_NOTES), [
        { kind: "new", text: "Keep playing in the background, with a setting to turn it off" },
        { kind: "new", text: "Tunnelled playback on Android TV" },
        { kind: "improved", text: "Shows open faster" },
        { kind: "fixed", text: "The guide skipped a day after midnight" },
    ]);
});

test("counts each kind", () => {
    assert.deepEqual(countReleaseChanges(parseReleaseNotes(RAW_NOTES)), { new: 2, improved: 1, fixed: 1 });
});

test("plain titles are improvements and empty notes are empty", () => {
    assert.deepEqual(parseReleaseNotes("- smoother posters"), [{ kind: "improved", text: "Smoother posters" }]);
    assert.deepEqual(parseReleaseNotes(""), []);
    assert.deepEqual(parseReleaseNotes("**Full Changelog**: https://example.com"), []);
});

test("parses in-repo whats-new markdown sections and strips frontmatter", () => {
    const post = `---
title: What's new in Tuned 2.33.0
date: 2026-12-02
version: 2.33.0
---

Tuned 2.33.0 is out: 3 new, 1 faster, 1 fixed.

## New

- Quiet loading skeletons and Guides in the header
- Switch website downloads to Google Play and add footer store badges
- Finish Samsung TV parity with Android
- Lazy M3U episodes on Tizen and Vega

## Faster

- Faster live channel switching

## Fixed

- Stop grid guide clipping times at large fonts`;

    assert.deepEqual(parseReleaseNotes(post, { platform: "tizen", storeSafe: true }), [
        { kind: "new", text: "Quiet loading skeletons and Guides in the header" },
        { kind: "new", text: "Finish Samsung TV parity with Android" },
        { kind: "new", text: "Lazy M3U episodes on Tizen and Vega" },
        { kind: "improved", text: "Faster live channel switching" },
        { kind: "fixed", text: "Stop grid guide clipping times at large fonts" },
    ]);

    assert.deepEqual(parseReleaseNotes(post, { platform: "vega", storeSafe: true }), [
        { kind: "new", text: "Quiet loading skeletons and Guides in the header" },
        { kind: "new", text: "Lazy M3U episodes on Tizen and Vega" },
        { kind: "improved", text: "Faster live channel switching" },
        { kind: "fixed", text: "Stop grid guide clipping times at large fonts" },
    ]);
});

test("storeSafe drops real channels, sports brands, providers and non-store installs", () => {
    const notes = `## What's Changed
* feat: add ESPN and NBA highlights channel
* feat: sideload APK from GitHub Releases
* feat: keep filters chosen across restarts`;

    assert.deepEqual(parseReleaseNotes(notes, { platform: "tizen", storeSafe: true }), [
        { kind: "new", text: "Keep filters chosen across restarts" },
    ]);
});

test("platform filter drops phone/web/other-TV-only lines while keeping shared TV changes", () => {
    const notes = `## What's Changed
* feat: add home screen widgets for favourites
* feat: add Premium web player at /watch
* feat: tunnelled playback on Android TV
* feat: adaptive HLS on Vega OS
* feat: Smart Hub preview on Samsung Tizen
* feat: What's new on both TVs
* fix: the guide keeps its place`;

    assert.deepEqual(parseReleaseNotes(notes, { platform: "tizen", storeSafe: true }), [
        { kind: "new", text: "Smart Hub preview on Samsung Tizen" },
        { kind: "new", text: "What's new on both TVs" },
        { kind: "fixed", text: "The guide keeps its place" },
    ]);

    assert.deepEqual(parseReleaseNotes(notes, { platform: "vega", storeSafe: true }), [
        { kind: "new", text: "Adaptive HLS on Vega OS" },
        { kind: "new", text: "What's new on both TVs" },
        { kind: "fixed", text: "The guide keeps its place" },
    ]);
});

test("bundleReleaseNotes builds the offline { version, changes } payload", () => {
    assert.deepEqual(
        bundleReleaseNotes("2.34.0", "## New\n- Remove films and episodes from Continue watching", {
            platform: "tizen",
            storeSafe: true,
        }),
        {
            version: "2.34.0",
            changes: [{ kind: "new", text: "Remove films and episodes from Continue watching" }],
        },
    );
});

test("WHATS_NEW translations cover every language, keep Tuned untranslated, and format plurals", () => {
    for (const lang of LANGUAGES) {
        const w = WHATS_NEW[lang];
        assert.deepEqual(missingKeys(WHATS_NEW.en, w), [], lang);
        assert.match(w.kicker, /Tuned/, lang);
        assert.ok(w.title("2.34.0").includes("2.34.0"), lang);
        for (const n of [0, 1, 2, 3, 5, 11, 22]) {
            const summary = formatWhatsNewCounts(w, { new: n, improved: n, fixed: n });
            assert.ok(summary.trim().length > 0, `${lang}:${n}`);
            assert.ok(!/undefined|NaN|%d|\$\{/.test(summary), `${lang}:${n}: ${summary}`);
        }
        for (const text of [
            w.version,
            w.whatsNew,
            w.kicker,
            w.kinds.new,
            w.kinds.improved,
            w.kinds.fixed,
            w.loading,
            w.failed,
            w.empty,
            w.retry,
            w.done,
        ]) {
            assert.ok(text.trim().length > 0, `${lang}: empty`);
            assert.ok(!/undefined|NaN|\$\{/.test(text), `${lang}: ${text}`);
        }
    }
});

test("each build reads only its own version and platform", async () => {
    const { readWhatsNew } = await import("../scripts/read-whats-new.mjs");
    const tizen = readWhatsNew("tizen", "0.1.0");
    const vega = readWhatsNew("vega", "0.1.0");
    assert.ok(tizen.changes.some(({ text }) => text.includes("programme times")));
    assert.ok(!vega.changes.some(({ text }) => text.includes("programme times")));
    assert.ok(vega.changes.some(({ text }) => text.includes("HLS")));
    assert.ok(!tizen.changes.some(({ text }) => text.includes("HLS")));
    assert.deepEqual(readWhatsNew("tizen", "9.9.9"), { version: "9.9.9", changes: [] });
});
