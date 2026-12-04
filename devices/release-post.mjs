// Writes the blog post for a release (docs/decisions/website.md), from `git log` Conventional Commits since the last
// release tag (or from a notes file), so the repo itself is the single source of truth for What's new (Melvin,
// 2026-12-03). Release (release.yml) runs it before building the app (so the notes are bundled) and when publishing the
// website.
//   node devices/release-post.mjs v1.14.0 2026-11-20 --from-git [fromTag]
//   node devices/release-post.mjs v1.14.0 2026-11-20 notes.md
// An existing post for that version is kept as it is, so a hand-edited post is never overwritten.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { releasePost, releasePostPath, versionOf } from "./lib/site-build.mjs";

const parseSemver = (v) => v.split(".").map((n) => Number.parseInt(n, 10));
const cmpSemver = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const releaseTagRe = /^v\d+\.\d+\.\d+(-build\.\d+)?$/;

function notesFromGit(tag, fromRef) {
    const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
    const current = versionOf(tag);
    let base = fromRef;
    if (!base) {
        const tags = git("tag", "--list", "v*")
            .split("\n")
            .filter((t) => releaseTagRe.test(t) && versionOf(t) !== current)
            .sort((a, b) => cmpSemver(parseSemver(versionOf(b)), parseSemver(versionOf(a))));
        base = tags[0];
    }
    const range = base ? `${base}..HEAD` : "HEAD";
    const subjects = git("log", "--format=%s", range)
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    return subjects.map((s) => `* ${s}`).join("\n");
}

const [tag, date, source, fromRef] = process.argv.slice(2);
if (!/^v\d+\.\d+\.\d+/.test(tag ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) {
    console.error("Usage: node devices/release-post.mjs v1.14.0 2026-11-20 [--from-git [fromTag] | notes.md]");
    process.exit(2);
}
const root = dirname(fileURLToPath(import.meta.url));
const file = join(root, "site", "posts", releasePostPath(tag));
if (existsSync(file)) {
    console.log(`${file} already exists; left as it is.`);
} else {
    const notes = !source || source === "--from-git" ? notesFromGit(tag, fromRef) : readFileSync(source, "utf8");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, releasePost({ tag, date, notes }));
    console.log(`Wrote ${file}.`);
}
