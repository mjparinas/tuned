// Who is asking (docs/decisions/accounts.md): a signed-in browser (a session cookie, kept in Redis) or a signed-in
// device (a bearer token, kept hashed in Postgres). Also Google/Apple sign-in and the one-time link codes that turn a
// website sign-in into a device sign-in.
import { createHash, randomBytes } from "node:crypto";
import { command } from "./redis.mjs";
import {
    appleClaims,
    appleClientSecret,
    appleUserName,
    cookie,
    googleClaims,
    newToken,
    sameSite,
    sha,
    stateCookie,
    stateMatches,
    validChallenge,
} from "./accounts.mjs";
import { accountFor, deviceFor } from "./account-store.mjs";
import { guarded as httpGuarded, json, readJsonBody as body } from "./http.mjs";
import { fromOurPage } from "./library.mjs";
import { overIpLimit } from "./rate-limit.mjs";
import { reportError } from "./sentry.mjs";
import { normalizeCode } from "./tv.mjs";

export const SESSION_COOKIE = "tuned_session";
const SESSION_SECONDS = 30 * 86_400;
const STATE_SECONDS = 600;
/** A link code from a browser sign-in back to the app lasts two minutes; one for a TV lasts as long as its code. */
const LINK_SECONDS = 120;
const OAUTH_THEN = new Set(["check", "watch"]);

export { body, json, validChallenge };

/** Any failure on our side answers 503, which the app takes as "try later", never as being signed out. */
export const guarded = (work, scope = "auth") => httpGuarded(work, { scope });

/** True when `what` was done more than `max` times this hour by this visitor (kept only hashed, for the hour). */
export const overLimit = (request, what, max) => overIpLimit(request, `rl:${what}`, max);

/** The account of a signed-in browser, or null. */
export async function webAccount(request) {
    const token = cookie(request.headers.get("cookie"), SESSION_COOKIE);
    if (!token) return null;
    return (await command("GET", `web:${sha(token)}`)) ?? null;
}

/** A signed-in browser asking from our own page (`Sec-Fetch-Site: same-origin`), or null. */
export async function pageAccount(request) {
    if (!fromOurPage(request.headers)) return null;
    return webAccount(request);
}

/** The signed-in device making the request, or null. */
export async function deviceCaller(request) {
    const header = request.headers.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    return token.length >= 40 ? deviceFor(token) : null;
}

/** The account of a signed-in device (always) or a signed-in browser from our own page, or null. */
export async function deviceOrPageAccount(request) {
    const device = await deviceCaller(request);
    if (device) return device.account;
    return pageAccount(request);
}

/**
 * The account behind a request: a device's token, or a browser's session for a request from our own pages (a
 * change from a browser must also pass the same-site check). `{ account, device }`, or null.
 */
export async function caller(request, { changing = false } = {}) {
    const device = await deviceCaller(request);
    if (device) return { account: device.account, device };
    if (changing && !sameSite(request)) return null;
    const account = await webAccount(request);
    return account ? { account, device: null } : null;
}

export async function newSession(account) {
    const token = newToken();
    await command("SET", `web:${sha(token)}`, account, "EX", SESSION_SECONDS);
    return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`;
}

export async function endSession(request) {
    const token = cookie(request.headers.get("cookie"), SESSION_COOKIE);
    if (token) await command("DEL", `web:${sha(token)}`);
    return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/** A one-time code that signs a device in to `account`; `challenge` is the app's PKCE challenge, if it sent one. */
export async function newLink(account, challenge = null, seconds = LINK_SECONDS) {
    const code = newToken();
    await command("SET", `link:${sha(code)}`, JSON.stringify({ account, challenge }), "EX", seconds);
    return code;
}

/** Uses up a link code: `{ account, challenge }`, or null. */
export async function takeLink(code) {
    if (typeof code !== "string" || code.length < 40) return null;
    const raw = await command("GETDEL", `link:${sha(code)}`);
    return raw ? JSON.parse(raw) : null;
}

const googleConfig = () => {
    const id = process.env.GOOGLE_WEB_CLIENT_ID;
    const secret = process.env.GOOGLE_WEB_CLIENT_SECRET;
    return id && secret ? { id, secret } : null;
};

const appleConfig = () => {
    const id = process.env.APPLE_CLIENT_ID;
    const teamId = process.env.APPLE_TEAM_ID;
    const keyId = process.env.APPLE_KEY_ID;
    const privateKey = process.env.APPLE_PRIVATE_KEY;
    if (!id || !teamId || !keyId || !privateKey) return null;
    const secret = appleClientSecret({ teamId, clientId: id, keyId, privateKey });
    return secret ? { id, secret } : null;
};

export const signInReady = () => googleConfig() !== null && Boolean(process.env.DATABASE_URL);
export const appleSignInReady = () => appleConfig() !== null && Boolean(process.env.DATABASE_URL);

/** Parses `?app=`, `?tv=`, and `?then=check|watch` into the `after` target, or null when invalid. */
export function oauthAfter(url) {
    const challenge = url.searchParams.get("app");
    if (challenge) return validChallenge(challenge) ? { to: "app", challenge } : null;
    const tv = normalizeCode(url.searchParams.get("tv"));
    const thenParam = url.searchParams.get("then");
    const then = OAUTH_THEN.has(thenParam) ? thenParam : null;
    return { to: "web", tv, then };
}

/** Shared GET handler for `/api/auth/google` and `/api/auth/apple`. */
export function oauthGetHandler({ ready, redirect, scope }) {
    return async function GET(request) {
        const url = new URL(request.url);
        if (!ready()) return Response.redirect(`${url.origin}/account?error=setup`, 302);
        try {
            if (await overLimit(request, "signin", 30)) return Response.redirect(`${url.origin}/account?error=busy`, 302);
            const after = oauthAfter(url);
            if (!after) return Response.redirect(`${url.origin}/account?error=failed`, 302);
            return await redirect(url.origin, after);
        } catch (error) {
            await reportError(error, scope);
            return Response.redirect(`${url.origin}/account?error=failed`, 302);
        }
    };
}

/** Clears the state cookie once the provider has sent the browser back. */
export const clearStateCookie = () => stateCookie("", 0);

async function oauthStart({ provider, clientId, authorizeUrl, extraParams, origin, after }) {
    const state = newToken();
    const nonce = newToken();
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    await command("SET", `oauth:${sha(state)}`, JSON.stringify({ verifier, nonce, after, provider }), "EX", STATE_SECONDS);
    const query = new URLSearchParams({
        client_id: clientId,
        redirect_uri: `${origin}/api/auth/callback`,
        response_type: "code",
        ...extraParams,
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: "S256",
    });
    return { url: `${authorizeUrl}?${query}`, state };
}

async function oauthRedirect(start, origin, after) {
    const { url, state } = await start(origin, after);
    return new Response(null, { status: 302, headers: { Location: url, "Set-Cookie": stateCookie(state, STATE_SECONDS) } });
}

async function oauthFinish({ provider, config, tokenUrl, origin, state, code, cookieHeader, checkStateCookie, claimsFn, buildAccount }) {
    if (!config || typeof state !== "string" || typeof code !== "string") return null;
    if (checkStateCookie && !stateMatches(cookieHeader, state)) return null;
    const raw = await command("GETDEL", `oauth:${sha(state)}`);
    if (!raw) return null;
    const { verifier, nonce, after, provider: storedProvider } = JSON.parse(raw);
    if (provider === "google" ? storedProvider && storedProvider !== "google" : storedProvider !== provider) return null;
    const response = await fetch(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            code,
            client_id: config.id,
            client_secret: config.secret,
            redirect_uri: `${origin}/api/auth/callback`,
            grant_type: "authorization_code",
            code_verifier: verifier,
        }),
    });
    if (!response.ok) return null;
    const claims = claimsFn((await response.json()).id_token, config.id, nonce, Math.floor(Date.now() / 1000));
    if (!claims) return null;
    const account = await accountFor(buildAccount(claims));
    return account ? { account, after } : null;
}

/**
 * Sends the browser to sign in with Google. `after` says what happens once signed in: `{ to: "web", tv, then }` opens
 * the account page (or `/check` or `/watch`), `{ to: "app", challenge }` goes back to the app, `{ to: "admin" }` opens
 * the admin. The redirect also sets the state cookie, so only this browser can finish the sign-in.
 */
export const googleRedirect = (origin, after) => oauthRedirect(googleStart, origin, after);

/** The start of a Google sign-in: Google's address and the state that must come back with the browser. */
export function googleStart(origin, after) {
    const google = googleConfig();
    return oauthStart({
        provider: "google",
        clientId: google.id,
        authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
        extraParams: { scope: "openid email profile", prompt: "select_account" },
        origin,
        after,
    });
}

/**
 * Google sending the browser back: the account (made the first time) and what was asked for after, or null. Only
 * the browser that started the sign-in (its state cookie) can finish it, so nobody can sign another person's
 * browser in to their own account with a link.
 */
export function googleFinish(origin, state, code, cookieHeader) {
    return oauthFinish({
        provider: "google",
        config: googleConfig(),
        tokenUrl: "https://oauth2.googleapis.com/token",
        origin,
        state,
        code,
        cookieHeader,
        checkStateCookie: true,
        claimsFn: googleClaims,
        buildAccount: (claims) => ({ provider: "google", ...claims }),
    });
}

/**
 * Sends the browser to Sign in with Apple. Same `after` shapes as Google. Apple posts back to the callback
 * (`response_mode=form_post`), so the state cookie isn't checked on the way back (SameSite=Lax isn't sent on a
 * cross-site POST); the one-time Redis state is the CSRF check instead.
 */
export const appleRedirect = (origin, after) => oauthRedirect(appleStart, origin, after);

export function appleStart(origin, after) {
    const apple = appleConfig();
    return oauthStart({
        provider: "apple",
        clientId: apple.id,
        authorizeUrl: "https://appleid.apple.com/auth/authorize",
        extraParams: { response_mode: "form_post", scope: "name email" },
        origin,
        after,
    });
}

/**
 * Apple posting the browser back (`form_post`): the account and what was asked for after, or null. `userField` is
 * Apple's optional `user` form value with the name on the first sign-in only.
 */
export function appleFinish(origin, state, code, userField) {
    return oauthFinish({
        provider: "apple",
        config: appleConfig(),
        tokenUrl: "https://appleid.apple.com/auth/token",
        origin,
        state,
        code,
        checkStateCookie: false,
        claimsFn: appleClaims,
        buildAccount: (claims) => ({
            provider: "apple",
            subject: claims.subject,
            email: claims.email,
            name: appleUserName(userField) || claims.name,
        }),
    });
}
