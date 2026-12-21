// One Durable Object holds Tuned's Redis-compatible keys (docs/decisions/accounts.md). Requests to one object run
// one at a time, so SET NX, GETDEL and MULTI stay atomic the way they were on Upstash.
import { createRedisEngine } from "./lib/redis-engine.mjs";

const STORAGE_KEY = "state";

export class RedisStore {
    constructor(ctx) {
        this.ctx = ctx;
        this.engine = createRedisEngine();
        this.ready = this.ctx.blockConcurrencyWhile(async () => {
            const saved = await this.ctx.storage.get(STORAGE_KEY);
            if (saved) this.engine.restore(saved);
        });
    }

    async persist() {
        await this.ctx.storage.put(STORAGE_KEY, this.engine.snapshot());
    }

    async fetch(request) {
        await this.ready;
        const body = await request.json();
        try {
            let result;
            if (body.op === "command") result = this.engine.command(...body.args);
            else if (body.op === "transaction") result = this.engine.transaction(body.commands);
            else if (body.op === "hash") result = this.engine.hash(body.key);
            else if (body.op === "import") {
                this.engine.importKeys(body.rows);
                result = (body.rows ?? []).length;
            } else throw new Error("bad redis op");
            await this.persist();
            return Response.json({ result });
        } catch (error) {
            return Response.json({ error: String(error?.message ?? error) }, { status: 400 });
        }
    }
}
