import assert from "node:assert/strict";
import { test } from "node:test";
import { blogOnly } from "./release-needed.mjs";

const postLanding = [
    "devices/site/posts/whats-new/tuned-3-2-2.md",
    "devices/public/blog/feed.xml",
    "devices/public/blog/index.html",
    "devices/public/blog/whats-new/index.html",
    "devices/public/blog/whats-new/tuned-3-2-2/index.html",
    "devices/public/index.html",
    "devices/public/releases.json",
    "devices/public/sitemap.xml",
    "devices/public/llms.txt",
];

test("a What's new landing is blog-only", () => assert.equal(blogOnly(postLanding), true));
test("a guide post is blog-only", () =>
    assert.equal(blogOnly(["devices/site/posts/guides/buffering.md", "devices/public/blog/guides/buffering/index.html"]), true));
test("an empty diff still releases", () => assert.equal(blogOnly([]), false));
test("an app change still releases", () =>
    assert.equal(blogOnly([...postLanding, "app/src/main/kotlin/com/tunedplayer/app/MainActivity.kt"]), false));
test("a website Worker change still releases", () => assert.equal(blogOnly(["devices/worker.mjs"]), false));
test("a workflow change still releases", () => assert.equal(blogOnly([".github/workflows/release.yml"]), false));
