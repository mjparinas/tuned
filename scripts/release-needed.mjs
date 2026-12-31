// Whether a push to main should start a Play release (docs/decisions/updates.md).
// A What's new landing writes the post and the generated site around it; that is not an app change, and shipping
// Play for it is how 3.2.1 went out after the 3.2.0 post merged (2026-12-22).
//
//   git diff --name-only "$BEFORE" "$SHA" | node scripts/release-needed.mjs
// Prints skip=true or skip=false. An empty list is not a blog-only push.

const BLOG_ONLY = [
    /^devices\/site\/posts\//,
    /^devices\/public\/blog\//,
    /^devices\/public\/index\.html$/,
    /^devices\/public\/sitemap\.xml$/,
    /^devices\/public\/llms\.txt$/,
    /^devices\/public\/releases\.json$/,
];

/** True when every changed file is a blog post or a page the site rebuild writes for one. */
export function blogOnly(files) {
    const list = files.map((file) => file.trim()).filter(Boolean);
    return list.length > 0 && list.every((file) => BLOG_ONLY.some((pattern) => pattern.test(file)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const { readFileSync } = await import("node:fs");
    const files = readFileSync(0, "utf8").split("\n");
    process.stdout.write(`skip=${blogOnly(files)}\n`);
}
