import assert from "node:assert/strict";
import { test } from "node:test";
import { SLEEP_WARN_MS, SleepTimer, sleepMinutesLeft, type SleepState, type SleepTimers } from "./sleep-timer.ts";

const MINUTE = 60_000;

/** A clock the test moves by hand; timers run in order as time passes them. */
class FakeClock implements SleepTimers {
    time = 1_000_000;
    private next = 1;
    private readonly pending = new Map<number, { at: number; fn: () => void }>();

    setTimeout(fn: () => void, delay: number): unknown {
        const id = this.next++;
        this.pending.set(id, { at: this.time + delay, fn });
        return id;
    }

    clearTimeout(handle: unknown): void {
        this.pending.delete(handle as number);
    }

    advance(ms: number): void {
        const until = this.time + ms;
        for (;;) {
            const due = [...this.pending.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
            if (!due) break;
            this.pending.delete(due[0]);
            this.time = due[1].at;
            due[1].fn();
        }
        this.time = until;
    }
}

function make() {
    const clock = new FakeClock();
    const log: string[] = [];
    const states: SleepState[] = [];
    const timer = new SleepTimer({
        onFire: () => log.push("fire"),
        onWarn: () => log.push("warn"),
        onChange: (s) => states.push(s),
        now: () => clock.time,
        timers: clock,
    });
    return { clock, log, states, timer };
}

test("minutes left round up and never show zero", () => {
    assert.equal(sleepMinutesLeft(30 * MINUTE, 0), 30);
    assert.equal(sleepMinutesLeft(30 * MINUTE, 1), 30);
    assert.equal(sleepMinutesLeft(30 * MINUTE, MINUTE), 29);
    assert.equal(sleepMinutesLeft(MINUTE, MINUTE - 5), 1);
    assert.equal(sleepMinutesLeft(MINUTE, MINUTE + 5), 1);
});

test("a timed stop warns a minute before, then fires once and turns itself off", () => {
    const { clock, log, timer } = make();
    timer.set(15);
    assert.equal(timer.minutesLeft(), 15);
    clock.advance(15 * MINUTE - SLEEP_WARN_MS - 1);
    assert.deepEqual(log, []);
    clock.advance(1);
    assert.deepEqual(log, ["warn"]);
    assert.equal(timer.minutesLeft(), 1);
    clock.advance(SLEEP_WARN_MS);
    assert.deepEqual(log, ["warn", "fire"]);
    assert.equal(timer.state, null);
    clock.advance(60 * MINUTE);
    assert.deepEqual(log, ["warn", "fire"]);
});

test("the timer is already off when onFire runs", () => {
    const clock = new FakeClock();
    let seen: SleepState | undefined;
    const timer: SleepTimer = new SleepTimer({ onFire: () => (seen = timer.state), now: () => clock.time, timers: clock });
    timer.set(15);
    clock.advance(15 * MINUTE);
    assert.equal(seen, null);
});

test("adding time moves the end and warns again", () => {
    const { clock, log, timer } = make();
    timer.set(15);
    clock.advance(14 * MINUTE + 30_000);
    assert.deepEqual(log, ["warn"]);
    assert.equal(timer.extend(), true);
    assert.equal(timer.minutesLeft(), 16);
    clock.advance(MINUTE);
    assert.deepEqual(log, ["warn"]);
    clock.advance(14 * MINUTE);
    assert.deepEqual(log, ["warn", "warn"]);
    clock.advance(MINUTE);
    assert.deepEqual(log, ["warn", "warn", "fire"]);
});

test("cancel stops it, and a new length replaces the old one", () => {
    const { clock, log, states, timer } = make();
    timer.set(30);
    timer.set(15);
    timer.cancel();
    timer.cancel();
    clock.advance(60 * MINUTE);
    assert.deepEqual(log, []);
    assert.deepEqual(
        states.map((s) => s?.kind ?? null),
        ["at", "at", null],
    );
    assert.equal(timer.extend(), false);
});

test("a wake-up that comes late still fires, and one that comes early waits", () => {
    const clock = new FakeClock();
    const log: string[] = [];
    const held: Array<() => void> = [];
    const timer = new SleepTimer({
        onFire: () => log.push("fire"),
        now: () => clock.time,
        timers: { setTimeout: (fn) => held.push(fn), clearTimeout: () => undefined },
    });
    timer.set(15);
    // Early: the TV's timer ran after 5 minutes.
    clock.time += 5 * MINUTE;
    held.pop()?.();
    assert.deepEqual(log, []);
    assert.equal(timer.minutesLeft(), 10);
    // Late: the TV slept past the end.
    clock.time += 3 * 60 * MINUTE;
    held.pop()?.();
    assert.deepEqual(log, ["fire"]);
});

test("the end of a programme is a time; one already past does nothing", () => {
    const { clock, log, timer } = make();
    timer.setUntil(clock.time - 1);
    assert.equal(timer.active, false);
    timer.setUntil(clock.time + 20 * MINUTE);
    assert.equal(timer.minutesLeft(), 20);
    clock.advance(20 * MINUTE);
    assert.deepEqual(log, ["warn", "fire"]);
});

test("when this ends: fires on the item's end, never on the clock", () => {
    const { clock, log, timer } = make();
    assert.equal(timer.itemEnded(), false);
    timer.setEndOfItem();
    assert.equal(timer.minutesLeft(), null);
    assert.equal(timer.extend(), false);
    clock.advance(5 * 60 * MINUTE);
    assert.deepEqual(log, []);
    assert.equal(timer.itemEnded(), true);
    assert.deepEqual(log, ["fire"]);
    assert.equal(timer.itemEnded(), false);
});

test("a timed stop doesn't fire on an item's end, and watching ending turns the timer off", () => {
    const { clock, log, timer } = make();
    timer.set(30);
    assert.equal(timer.itemEnded(), false);
    timer.watchingEnded();
    assert.equal(timer.active, false);
    clock.advance(60 * MINUTE);
    assert.deepEqual(log, []);
});

// Regression: browsers throw Illegal invocation when setTimeout/clearTimeout are taken off the global and called as
// methods on an object (the Tizen e2e saw that when picking 15 min). The default timers must go through wrappers.
test("default timers set and cancel without Illegal invocation", async () => {
    let fired = false;
    const timer = new SleepTimer({ onFire: () => (fired = true) });
    timer.set(15);
    assert.equal(timer.minutesLeft(), 15);
    timer.cancel();
    assert.equal(timer.active, false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(fired, false);
});
