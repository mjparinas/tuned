// Channel and group locks behind the parental PIN (docs/decisions/profiles.md), in step with Android's `core/Locks`.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    LockSession,
    blocks,
    channelLockKey,
    groupLockKey,
    isChannelLocked,
    isGroupLocked,
    isLocked,
    locksFromWire,
    setChannelLock,
    setGroupLock,
    stepPast,
} from "./locks.ts";
import { DEFAULT_TV_SETTINGS, encodeTvSettings, tvSettingsFromBackup } from "./settings-sync.ts";

const BIG = "-6917529027641081857";

test("keys match Android's (LocksTest pins the same two)", () => {
    assert.equal(channelLockKey(BIG), "c:-6917529027641081857");
    assert.equal(groupLockKey("UK | Sports"), "g:0:UK | Sports");
});

test("a channel is locked by itself or through its Live TV group", () => {
    const locks = new Set([channelLockKey("7"), groupLockKey("Sports")]);
    assert.equal(isLocked(locks, { androidId: "7", group: "News" }), true);
    assert.equal(isLocked(locks, { androidId: "8", group: "Sports" }), true);
    assert.equal(isLocked(locks, { androidId: "8", group: "News" }), false);
    assert.equal(isLocked(locks, { androidId: null, group: "Sports" }), true);
    assert.equal(isLocked(new Set(), { androidId: "7", group: "Sports" }), false);
    // A hidden Movies group of the same name is not a lock on the live group.
    assert.equal(isLocked(new Set(["g:1:Sports"]), { androidId: "8", group: "Sports" }), false);
    assert.equal(isChannelLocked(locks, "7"), true);
    assert.equal(isChannelLocked(locks, "8"), false);
    assert.equal(isGroupLocked(locks, "Sports"), true);
});

test("a lock holds until the PIN, and always on a kids profile", () => {
    assert.equal(blocks(true, false, false), true);
    assert.equal(blocks(true, true, false), false);
    assert.equal(blocks(true, true, true), true);
    assert.equal(blocks(false, false, true), false);
});

test("locking and unlocking change only that key", () => {
    let locks = setChannelLock([], BIG, true);
    locks = setGroupLock(locks, "Sports", true);
    assert.deepEqual(locks, [`c:${BIG}`, "g:0:Sports"]);
    assert.deepEqual(setChannelLock(locks, BIG, true), ["g:0:Sports", `c:${BIG}`]);
    locks = setChannelLock(locks, BIG, false);
    assert.deepEqual(locks, ["g:0:Sports"]);
    assert.deepEqual(setGroupLock(locks, "Sports", false), []);
});

test("only lock keys are read from the backup", () => {
    assert.deepEqual(locksFromWire([`c:${BIG}`, "g:0:Sports", "g:1:Action", "g:0:", "c:abc", "FR", 7]), [`c:${BIG}`, "g:0:Sports"]);
    assert.equal(locksFromWire("c:1"), undefined);
});

test("channel up and down skip what is refused, and stay put when everything else is", () => {
    const list = ["a", "b", "c", "d"];
    const refused = (x: string) => x === "b" || x === "c";
    assert.equal(stepPast(list, 0, 1, refused), "d");
    assert.equal(stepPast(list, 3, 1, refused), "a");
    assert.equal(stepPast(list, 0, -1, refused), "d");
    assert.equal(stepPast(list, 3, -1, refused), "a");
    assert.equal(
        stepPast(list, 0, 1, (x) => x !== "a"),
        null,
    );
    assert.equal(
        stepPast(["a"], 0, 1, () => false),
        null,
    );
});

test("the unlock lives in memory and tells its listeners", () => {
    const session = new LockSession();
    let told = 0;
    const stop = session.subscribe(() => told++);
    assert.equal(session.open, false);
    session.unlock();
    session.unlock();
    assert.equal(session.open, true);
    session.relock();
    assert.equal(told, 2);
    stop();
    session.unlock();
    assert.equal(told, 2);
});

test("locks sync through the account's settings with the ids whole", () => {
    const settings = { locks: { set: [`c:${BIG}`, "g:0:Sports", "nonsense"] } };
    assert.deepEqual(tvSettingsFromBackup(settings).locks, [`c:${BIG}`, "g:0:Sports"]);
    const wire = encodeTvSettings({ ...DEFAULT_TV_SETTINGS, locks: ["g:0:Sports", `c:${BIG}`] });
    assert.deepEqual(wire.locks, { set: [`c:${BIG}`, "g:0:Sports"] });
    // A TV that doesn't know about locks yet leaves the backup's alone.
    assert.equal("locks" in encodeTvSettings(DEFAULT_TV_SETTINGS), false);
});
