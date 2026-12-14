// GET /api/auth/apple: starts Sign in with Apple. Same query params as Google (`?app=`, `?tv=`, `?then=check|watch`).
import { appleRedirect, appleSignInReady, oauthGetHandler } from "../../lib/auth.mjs";

export const GET = oauthGetHandler({ ready: appleSignInReady, redirect: appleRedirect, scope: "auth/apple" });
