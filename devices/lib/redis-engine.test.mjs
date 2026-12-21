import { test } from "node:test";
import assert from "node:assert/strict";
import { createRedisEngine } from "./redis-engine.mjs";

test("SET NX, GETDEL, INCR and TTL behave like Redis", () => {
    let now = 1_000_000;
    const redis = createRedisEngine(() => now);
    assert.equal(redis.command("PING"), "PONG");
    assert.equal(redis.command("SET", "a", "1", "EX", 10, "NX"), "OK");
    assert.equal(redis.command("SET", "a", "2", "NX"), null);
    assert.equal(redis.command("GET", "a"), "1");
    assert.equal(redis.command("TTL", "a"), 10);
    now += 11_000;
    assert.equal(redis.command("GET", "a"), null);
    assert.equal(redis.command("INCR", "n"), 1);
    assert.equal(redis.command("INCR", "n"), 2);
    redis.command("EXPIRE", "n", 5);
    assert.equal(redis.command("GETDEL", "n"), "2");
    assert.equal(redis.command("GET", "n"), null);
});

test("hashes, DEL and a transaction keep seat fields together", () => {
    const redis = createRedisEngine();
    redis.transaction([
        ["DEL", "seats:p"],
        ["HSET", "seats:p", "d1", '{"name":"Pixel"}', "d2", '{"name":"TV"}'],
        ["EXPIRE", "seats:p", 60],
    ]);
    assert.deepEqual(redis.hash("seats:p"), { d1: '{"name":"Pixel"}', d2: '{"name":"TV"}' });
    assert.equal(redis.command("DEL", "seats:p"), 1);
    assert.deepEqual(redis.hash("seats:p"), {});
});

test("importKeys restores Upstash strings and hashes with their TTL", () => {
    const redis = createRedisEngine(() => 0);
    redis.importKeys([
        { key: "web:s", ttl: 30, value: "acct" },
        { key: "seats:p", ttl: -1, hash: { d: "1" } },
    ]);
    assert.equal(redis.command("GET", "web:s"), "acct");
    assert.equal(redis.command("TTL", "web:s"), 30);
    assert.deepEqual(redis.hash("seats:p"), { d: "1" });
});
