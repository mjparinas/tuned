// The Samsung TV app's build: one small bundle with relative paths (a .wgt is opened from the TV's own files), written
// for Chromium 69, the browser of 2020 TVs (Tizen 5.5), the oldest Tuned supports (docs/decisions/tizen.md).
import { readFileSync, writeFileSync } from "node:fs";
import { defineConfig } from "vite";
import { readWhatsNew } from "../shared/scripts/read-whats-new.mjs";

// The app's version is the Android app's (the repository's package.json is its floor; release.yml passes the real one).
const version =
    process.env.TUNED_VERSION ||
    (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;

const whatsNew = readWhatsNew("tizen", version);

// The app's own ids for Trakt and Simkl, from the build's environment (CI passes them from its secrets, as the Android
// release does); never committed. With none, that service stays hidden on a TV (docs/decisions/trakt.md).
const keys = {
    trakt: (process.env.TRAKT_CLIENT_ID ?? "").trim(),
    simkl: (process.env.SIMKL_CLIENT_ID ?? "").trim(),
    tmdb: (process.env.TMDB_API_KEY ?? "").trim(),
    mdblist: (process.env.MDBLIST_API_KEY ?? "").trim(),
    opensubtitles: (process.env.OPENSUBTITLES_API_KEY ?? "").trim(),
};

export default defineConfig({
    base: "./",
    plugins: [
        {
            name: "tuned-widget-version",
            apply: "build",
            writeBundle({ dir }) {
                const manifest = `${dir}/config.xml`;
                const xml = readFileSync(manifest, "utf8");
                writeFileSync(manifest, xml.replace(/version="0\.0\.0"/, `version="${version}"`));
            },
        },
    ],
    define: { __VERSION__: JSON.stringify(version), __KEYS__: JSON.stringify(keys), __WHATS_NEW__: JSON.stringify(whatsNew) },
    build: {
        target: "chrome69",
        outDir: "dist",
        assetsInlineLimit: 0,
        sourcemap: false,
        modulePreload: false,
    },
    server: {
        // The dev harness reaches the account server through Vite, as a browser can't call it across origins; the TV can.
        proxy: { "/api": { target: "https://www.tunedplayer.com", changeOrigin: true } },
    },
});
