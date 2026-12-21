// Shared Redis INCR/EXPIRE rate-limiting helpers (hourly by default; visitor IPs are kept only hashed).
import { sha } from "./accounts.mjs";
import { command } from "./redis.mjs";

const defaultRedis = { command };

/** The visitor's address from Cloudflare's CF-Connecting-IP, then x-forwarded-for (never stored raw). */
export const clientIp = (request) =>
    (request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();

/**
 * Increments `key` and sets its TTL on the first hit; returns true once the count exceeds `max`.
 * Accepts a custom `redis` (`{ command }`) so tests and modules with injected Redis share the same logic.
 */
export async function hitLimit(key, max, { windowSeconds = 3600, redis = defaultRedis } = {}) {
    const count = await redis.command("INCR", key);
    if (count === 1) await redis.command("EXPIRE", key, windowSeconds);
    return count > max;
}

/** True when this visitor's hashed IP exceeded `max` hits for `prefix` in the current window. */
export function overIpLimit(request, prefix, max, options) {
    return hitLimit(`${prefix}:${sha(clientIp(request))}`, max, options);
}
