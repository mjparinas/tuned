// Which parts of CI a change needs (Melvin, 2026-11-19: "if there are only changes to the web app, only build the
// webapp and skip mobile builds and vice versa", and "dont run ci if there are only markdown file changes").
// ci.yml pipes the changed files in, one per line, and gates its jobs on what this prints.

/**
 * What a changed file belongs to: "docs" (needs nothing), "web" (devices/), "mobile" (the Gradle build), "tizen"
 * (tv/tizen/, the Samsung TV app), "vega" (tv/vega/, the Vega OS app), "tv" (tv/shared/ and tv/core/, which both TV
 * apps use), "apple" (apple/, iPhone / iPad / Apple TV), "mac" (desktop/mac/, Tuned Helper for Mac) or "both".
 */
export function area(file) {
    if (file.startsWith("desktop/mac/")) return file.endsWith(".md") ? "docs" : "mac";
    if (file.startsWith("tv/tizen/")) return file.endsWith(".md") ? "docs" : "tizen";
    if (file.startsWith("tv/vega/")) return file.endsWith(".md") ? "docs" : "vega";
    if (file.startsWith("tv/")) return file.endsWith(".md") ? "docs" : "tv";
    if (file.startsWith("apple/")) return file.endsWith(".md") ? "docs" : "apple";
    // The website is built from Markdown too: its posts, and the privacy policy behind /privacy/.
    if (file.startsWith("devices/site/") || file === "docs/privacy.md") return "web";
    if (file.endsWith(".md") || file.startsWith("docs/")) return "docs";
    if (file.startsWith("devices/")) return "web";
    if (/^(app|core|data|smoketest|fakeprovider|baselineprofile|gradle|config)\//.test(file)) return "mobile";
    if (file.startsWith(".github/actions/")) return "mobile"; // setup-android and the Robolectric cache
    if (/^[^/]+\.gradle\.kts$/.test(file) || /^(gradle\.properties|gradlew|gradlew\.bat|\.editorconfig)$/.test(file)) {
        return "mobile";
    }
    // Workflows, scripts/, package.json, Prettier's config and the like: anything could depend on them.
    return "both";
}

/**
 * tv/core compiles :core's own files to JavaScript with the Gradle build's versions, so a change there can break the
 * TV apps too.
 */
const buildsTvCore = (file) => /^(core|gradle)\//.test(file) || /^[^/]+\.gradle\.kts$/.test(file) || file === "gradle.properties";

/**
 * apple/TunedCore shares cross-platform test vectors in core/test-vectors/ and mirrors :core's rules, so changes under
 * core/ run the Swift tests too.
 */
const buildsApple = (file) => file.startsWith("core/") && !file.endsWith(".md");

/** desktop/mac depends on apple/TunedCore as a local Swift package. */
const buildsMac = (file) => file.startsWith("apple/TunedCore/") && !file.endsWith(".md");

/**
 * Whether staging should rebuild to refresh the Gradle cache. The Actions cache key comes from the Gradle scripts,
 * the version catalog and the wrapper. A source-only change misses those task outputs and still reuses the rest, so
 * it does not spend three runners rebuilding (2026-12-05).
 */
export function warmsGradleCache(files) {
    return files
        .filter(Boolean)
        .some(
            (file) =>
                file.startsWith("gradle/") ||
                file.endsWith(".gradle.kts") ||
                file === "gradle.properties" ||
                file === "gradlew" ||
                file === "gradlew.bat",
        );
}

/** Whether the mobile app's jobs, the website's tests, each TV / Apple job and the Mac helper's need to run. */
export function needs(files) {
    const list = files.filter(Boolean);
    const areas = new Set(list.map(area));
    const tv = areas.has("tv") || areas.has("both") || list.some(buildsTvCore);
    return {
        mobile: areas.has("mobile") || areas.has("both"),
        // The website's tests keep /watch's HELPER_LATEST equal to the helper's VERSION.
        web: areas.has("web") || areas.has("both") || list.includes("desktop/mac/VERSION"),
        tizen: tv || areas.has("tizen"),
        vega: tv || areas.has("vega"),
        apple: areas.has("apple") || areas.has("both") || list.some(buildsApple),
        mac: areas.has("mac") || areas.has("both") || list.some(buildsMac),
    };
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const { readFileSync } = await import("node:fs");
    const files = readFileSync(0, "utf8")
        .split("\n")
        .map((f) => f.trim());
    if (process.argv.includes("--gradle-cache")) {
        console.log(`warm=${warmsGradleCache(files)}`);
    } else {
        const { mobile, web, tizen, vega, apple, mac } = needs(files);
        console.log(`mobile=${mobile}\nweb=${web}\ntizen=${tizen}\nvega=${vega}\napple=${apple}\nmac=${mac}`);
    }
}
