// Copy Upstash Redis into the Durable Object after the Worker is deployed (docs/decisions/website.md › Cloudflare).
//   KV_REST_API_URL=… KV_REST_API_TOKEN=… CRON_SECRET=… SITE=https://tuned.<subdomain>.workers.dev node devices/import-upstash.mjs
// SCAN, then TYPE / TTL / GET or HGETALL. Values are never printed.

const site = (process.env.SITE ?? "https://www.tunedplayer.com").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;
const url = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "").replace(/\/$/, "");
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

if (!secret || !url || !token) {
    console.error("Need CRON_SECRET and the Upstash KV_REST_API_URL / KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_*).");
    process.exit(1);
}

async function redis(...args) {
    const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
    });
    if (!response.ok) throw new Error(`Upstash answered ${response.status}`);
    const body = await response.json();
    if (body.error) throw new Error(body.error);
    return body.result;
}

async function scanKeys() {
    const keys = [];
    let cursor = "0";
    do {
        const [next, batch] = await redis("SCAN", cursor, "COUNT", 200);
        cursor = String(next);
        keys.push(...(batch ?? []));
    } while (cursor !== "0");
    return keys;
}

function hashFromFlat(flat) {
    const out = {};
    for (let i = 0; i + 1 < (flat ?? []).length; i += 2) out[flat[i]] = flat[i + 1];
    return out;
}

const keys = await scanKeys();
const rows = [];
for (const key of keys) {
    const [type, ttl] = await Promise.all([redis("TYPE", key), redis("TTL", key)]);
    if (type === "hash") rows.push({ key, ttl, hash: hashFromFlat(await redis("HGETALL", key)) });
    else if (type === "string") rows.push({ key, ttl, value: await redis("GET", key) });
}

for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const response = await fetch(`${site}/api/cron/redis-import`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        body: JSON.stringify({ rows: batch }),
    });
    if (!response.ok) throw new Error(`Import answered ${response.status}`);
}

console.log(`Imported ${rows.length} keys from Upstash into the Durable Object.`);
