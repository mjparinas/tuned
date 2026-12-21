// Redis commands Tuned actually uses (GET, SET, DEL, GETDEL, INCR, EXPIRE, TTL, PING, hashes, MULTI), kept in one
// Durable Object so sessions, TV codes, seats and rate limits stay consistent (docs/decisions/accounts.md).

const alive = (entry, now) => entry && (entry.exp == null || entry.exp > now);

/** In-memory Redis subset. The Durable Object loads and saves `snapshot` / `restore`. */
export function createRedisEngine(now = () => Date.now()) {
    const store = new Map();

    const read = (key) => {
        const entry = store.get(key);
        if (!alive(entry, now())) {
            store.delete(key);
            return null;
        }
        return entry;
    };

    const ttlSeconds = (key) => {
        const entry = read(key);
        if (!entry) return -2;
        if (entry.exp == null) return -1;
        return Math.max(0, Math.ceil((entry.exp - now()) / 1000));
    };

    const setExpiry = (entry, args, start) => {
        for (let i = start; i < args.length; i++) {
            const flag = String(args[i]).toUpperCase();
            if (flag === "EX") entry.exp = now() + Number(args[++i]) * 1000;
            else if (flag === "PX") entry.exp = now() + Number(args[++i]);
            else if (flag === "KEEPTTL") {
                /* keep entry.exp */
            } else if (flag === "NX" || flag === "XX") {
                /* handled by SET */
            }
        }
    };

    const command = (...raw) => {
        const args = raw.map((a) => (typeof a === "number" ? a : a));
        const op = String(args[0] ?? "").toUpperCase();
        const key = args[1];
        if (op === "PING") return "PONG";
        if (op === "GET") {
            const entry = read(key);
            return entry?.kind === "string" ? entry.value : null;
        }
        if (op === "SET") {
            const flags = args.slice(3).map((a) => String(a).toUpperCase());
            const exists = read(key) != null;
            if (flags.includes("NX") && exists) return null;
            if (flags.includes("XX") && !exists) return null;
            const keep = flags.includes("KEEPTTL") ? read(key)?.exp : undefined;
            const entry = { kind: "string", value: String(args[2]), exp: keep ?? null };
            setExpiry(entry, args, 3);
            store.set(key, entry);
            return "OK";
        }
        if (op === "DEL") {
            let n = 0;
            for (const k of args.slice(1)) if (store.delete(k) && true) n += 1;
            return n;
        }
        if (op === "GETDEL") {
            const entry = read(key);
            store.delete(key);
            return entry?.kind === "string" ? entry.value : null;
        }
        if (op === "INCR") {
            const entry = read(key);
            const next = (entry?.kind === "string" ? Number(entry.value) : 0) + 1;
            store.set(key, { kind: "string", value: String(next), exp: entry?.exp ?? null });
            return next;
        }
        if (op === "EXPIRE") {
            const entry = read(key);
            if (!entry) return 0;
            entry.exp = now() + Number(args[2]) * 1000;
            return 1;
        }
        if (op === "TTL") return ttlSeconds(key);
        if (op === "HGETALL") {
            const entry = read(key);
            if (!entry || entry.kind !== "hash") return [];
            return Object.entries(entry.value).flat();
        }
        if (op === "HSET") {
            let entry = read(key);
            if (!entry || entry.kind !== "hash") entry = { kind: "hash", value: {}, exp: entry?.exp ?? null };
            let added = 0;
            for (let i = 2; i + 1 < args.length; i += 2) {
                const field = String(args[i]);
                if (!(field in entry.value)) added += 1;
                entry.value[field] = String(args[i + 1]);
            }
            store.set(key, entry);
            return added;
        }
        throw new Error(`Redis command ${op} isn't used`);
    };

    return {
        command,
        transaction(commands) {
            return commands.map((c) => command(...c));
        },
        hash(key) {
            const flat = command("HGETALL", key) ?? [];
            const out = {};
            for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i]] = flat[i + 1];
            return out;
        },
        snapshot() {
            const nowMs = now();
            const out = {};
            for (const [key, entry] of store) {
                if (!alive(entry, nowMs)) continue;
                out[key] = entry;
            }
            return out;
        },
        restore(data) {
            store.clear();
            for (const [key, entry] of Object.entries(data ?? {})) store.set(key, entry);
        },
        /** Load a dump from Upstash (`{ key, ttl, value }` or `{ key, ttl, hash }`). */
        importKeys(rows) {
            for (const row of rows ?? []) {
                const exp = row.ttl > 0 ? now() + row.ttl * 1000 : null;
                if (row.hash) store.set(row.key, { kind: "hash", value: row.hash, exp });
                else if (row.value != null) store.set(row.key, { kind: "string", value: String(row.value), exp });
            }
        },
    };
}
