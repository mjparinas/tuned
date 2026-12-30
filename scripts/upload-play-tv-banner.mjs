// Replaces the Play Console Android TV banner with Tuned's mark and name (docs/play-store/assets/tv-banner-1280x720.png).
// Google TV and the Shield show that listing banner on the TV; the APK's mipmap/tv_banner is the same picture
// (docs/decisions/branding.md). Needs PLAY_SERVICE_ACCOUNT_JSON, the same Play service account Release uses.
//
// Usage: PLAY_SERVICE_ACCOUNT_JSON="$(cat key.json)" node scripts/upload-play-tv-banner.mjs
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE = "com.tunedplayer.app";
const BANNER = join(dirname(fileURLToPath(import.meta.url)), "..", "docs/play-store/assets/tv-banner-1280x720.png");
const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const UPLOAD = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications";

function base64url(data) {
    return Buffer.from(data).toString("base64url");
}

async function accessToken(account) {
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64url(
        JSON.stringify({
            iss: account.client_email,
            scope: "https://www.googleapis.com/auth/androidpublisher",
            aud: "https://oauth2.googleapis.com/token",
            iat: now,
            exp: now + 3600,
        }),
    );
    const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(account.private_key, "base64url");
    const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
            assertion: `${header}.${claims}.${signature}`,
        }),
    });
    if (!response.ok) throw new Error(`Google sign-in answered ${response.status}`);
    const { access_token: token } = await response.json();
    return token;
}

async function play(token, method, url, body, headers = {}) {
    const response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...headers },
        body,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${url} answered ${response.status}: ${text.slice(0, 400)}`);
    return text ? JSON.parse(text) : {};
}

const raw = process.env.PLAY_SERVICE_ACCOUNT_JSON;
if (!raw) {
    console.error("PLAY_SERVICE_ACCOUNT_JSON is not set, so the Play TV banner was not uploaded.");
    process.exit(1);
}

const token = await accessToken(JSON.parse(raw));
const png = readFileSync(BANNER);
const edit = await play(token, "POST", `${API}/${PACKAGE}/edits`);
const editId = edit.id;
try {
    const listings = await play(token, "GET", `${API}/${PACKAGE}/edits/${editId}/listings`);
    const languages = (listings.listings ?? []).map((listing) => listing.language).filter(Boolean);
    if (languages.length === 0) languages.push("en-US");
    for (const language of languages) {
        const current = await play(token, "GET", `${API}/${PACKAGE}/edits/${editId}/listings/${language}/tvBanner`);
        const had = (current.images ?? []).length;
        await play(token, "DELETE", `${API}/${PACKAGE}/edits/${editId}/listings/${language}/tvBanner`);
        await play(token, "POST", `${UPLOAD}/${PACKAGE}/edits/${editId}/listings/${language}/tvBanner?uploadType=media`, png, {
            "Content-Type": "image/png",
        });
        console.log(`Replaced ${had} TV banner(s) on the ${language} listing.`);
    }
    await play(token, "POST", `${API}/${PACKAGE}/edits/${editId}:commit`);
    console.log("Play listing committed.");
} catch (error) {
    await play(token, "DELETE", `${API}/${PACKAGE}/edits/${editId}`).catch(() => {});
    throw error;
}
