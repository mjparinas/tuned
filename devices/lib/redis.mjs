// Sessions, TV codes, seats and rate limits. On Cloudflare this is a Durable Object (`REDIS`); locally and on the
// old Vercel project it is still Upstash Redis over its REST API.
import { redisBinding } from "./runtime.mjs";

function upstash() {
    const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error("Redis isn't connected");
    return { url: url.replace(/\/$/, ""), token };
}

async function upstashCall(path, body) {
    const { url, token } = upstash();
    const response = await fetch(`${url}${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Redis answered ${response.status}`);
    return response.json();
}

async function durable(payload) {
    const ns = redisBinding();
    const stub = ns.get(ns.idFromName("tuned"));
    const response = await stub.fetch("https://redis/internal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const body = await response.json();
    if (!response.ok || body.error) throw new Error(body.error ?? `Redis answered ${response.status}`);
    return body.result;
}

/** One command, such as `["GET", key]`. */
export async function command(...args) {
    if (redisBinding()) return durable({ op: "command", args });
    const { result, error } = await upstashCall("", args);
    if (error) throw new Error(error);
    return result;
}

/** Several commands that run together or not at all. */
export async function transaction(commands) {
    if (redisBinding()) return durable({ op: "transaction", commands });
    const results = await upstashCall("/multi-exec", commands);
    const failed = results.find((r) => r.error);
    if (failed) throw new Error(failed.error);
    return results.map((r) => r.result);
}

/** A hash's fields as an object. */
export async function hash(key) {
    if (redisBinding()) return durable({ op: "hash", key });
    const flat = (await command("HGETALL", key)) ?? [];
    const out = {};
    for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i]] = flat[i + 1];
    return out;
}

/** Copy dumped Upstash keys into the Durable Object (cutover). */
export async function importKeys(rows) {
    if (!redisBinding()) throw new Error("Redis Durable Object isn't bound");
    return durable({ op: "import", rows });
}
