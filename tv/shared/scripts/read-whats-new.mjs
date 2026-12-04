// The store release uses the reviewed notes for this platform and version.
import { existsSync, readFileSync } from "node:fs";
import { bundleReleaseNotes } from "../src/release-notes.ts";

export function readWhatsNew(platform, version) {
    if (!["tizen", "vega"].includes(platform) || !/^\d+\.\d+\.\d+$/.test(version)) {
        throw new Error(`Invalid TV release: ${platform} ${version}`);
    }
    const file = new URL(`../release-notes/${platform}/${version}.md`, import.meta.url);
    return bundleReleaseNotes(version, existsSync(file) ? readFileSync(file, "utf8") : "", { platform });
}
