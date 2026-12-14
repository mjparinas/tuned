// GET /api/auth/google: starts "Sign in with Google". `?app=<PKCE challenge>` comes from the app and returns to it;
// otherwise the browser comes back to the account page (`?tv=<code>` to sign a TV in after), the provider check with
// `?then=check`, or the web player with `?then=watch`.
import { googleRedirect, oauthGetHandler, signInReady } from "../../lib/auth.mjs";

export const GET = oauthGetHandler({ ready: signInReady, redirect: googleRedirect, scope: "auth/google" });
