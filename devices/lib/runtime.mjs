// Worker bindings and string env for a request (docs/decisions/website.md › Cloudflare). Tests and Node scripts
// keep reading process.env; the Worker copies its secrets onto process.env and keeps Durable Object / asset bindings here.
let bindings = {};

/** Called at the start of every Worker fetch and scheduled run. */
export function bindWorkerEnv(env = {}) {
    bindings = env ?? {};
    for (const [key, value] of Object.entries(bindings)) {
        if (typeof value === "string") process.env[key] = value;
    }
    if (bindings.REDIS) process.env.TUNED_REDIS = "durable-object";
    if (bindings.DB) process.env.TUNED_DB = "d1";
    if (bindings.BLOBS) process.env.TUNED_BLOBS = "r2";
    const meta = bindings.CF_VERSION_METADATA;
    if (meta && typeof meta === "object") {
        if (meta.id) process.env.TUNED_COMMIT = String(meta.id);
        if (meta.tag) process.env.TUNED_COMMIT = String(meta.tag);
    }
    if (!process.env.TUNED_ENV) process.env.TUNED_ENV = process.env.VERCEL_ENV ?? "production";
    if (!process.env.TUNED_BRANCH) {
        process.env.TUNED_BRANCH = process.env.TUNED_ENV === "production" ? "main" : (process.env.VERCEL_GIT_COMMIT_REF ?? "staging");
    }
    process.env.TUNED_REGION = process.env.TUNED_REGION ?? "cloudflare";
}

export const workerBindings = () => bindings;

/** Durable Object namespace for Redis-compatible state, when the Worker bound one. */
export const redisBinding = () => bindings.REDIS ?? null;
