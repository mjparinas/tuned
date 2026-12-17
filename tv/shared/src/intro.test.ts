import assert from "node:assert/strict";
import { test } from "node:test";
import {
    AUTO_HIDE_MS,
    DEFAULT_SKIP_INTRO_MS,
    decodeIntro,
    encodeIntro,
    getLearnedIntro,
    intro,
    introLegacyKey,
    learn,
    Lesson,
    loadIntros,
    offerSinceElapsed,
    replaceIntros,
    setLearnedIntro,
    showButton,
    showOffer,
    SKIP_INTRO_MS,
} from "./intro.ts";
import { hasNextEpisode, nearEpisodeEnd, nextInQueue, PLAYBACK_SPEEDS } from "./episode-queue.ts";
import { MemoryStore } from "./platform.ts";

test("offers the default length until a show is learned", () => {
    assert.deepEqual(intro(null, 85_000), { startMs: 0, endMs: 85_000 });
    assert.deepEqual(intro({ startMs: 90_000, endMs: 150_000 }, 85_000), { startMs: 90_000, endMs: 150_000 });
    assert.equal(intro({ startMs: 90_000, endMs: 150_000 }, 0), null);
});

test("the button shows around the intro only", () => {
    const offer = { startMs: 90_000, endMs: 150_000 };
    assert.equal(showButton(10_000, offer), false);
    assert.equal(showButton(80_000, offer), true);
    assert.equal(showButton(140_000, offer), true);
    assert.equal(showButton(148_000, offer), false);
    assert.equal(showButton(5_000, null), false);
    assert.equal(showButton(0, { startMs: 0, endMs: 85_000 }), true);
});

test("auto-hides like Netflix then returns with controls", () => {
    const offer = { startMs: 0, endMs: 85_000 };
    assert.equal(AUTO_HIDE_MS, 6_000);
    assert.equal(showOffer(1_000, offer, 0, false), true);
    assert.equal(showOffer(1_000, offer, 5_999, false), true);
    assert.equal(showOffer(1_000, offer, 6_000, false), false);
    assert.equal(showOffer(1_000, offer, 30_000, true), true);
    assert.equal(showOffer(90_000, offer, 0, true), false);
});

test("auto-hide clock survives a rebuffer in the window", () => {
    assert.equal(offerSinceElapsed(true, false, null, 1_000), null);
    assert.equal(offerSinceElapsed(true, true, null, 2_000), 2_000);
    assert.equal(offerSinceElapsed(true, false, 2_000, 5_000), 2_000);
    assert.equal(offerSinceElapsed(true, true, 2_000, 8_000), 2_000);
    assert.equal(offerSinceElapsed(false, true, 2_000, 90_000), null);
});

test("learns a skip near the start", () => {
    assert.deepEqual(learn(60_000, 120_000), { startMs: 60_000, endMs: 120_000 });
    assert.equal(learn(60_000, 65_000), null);
    assert.equal(learn(20 * 60_000, 21 * 60_000), null);
    assert.equal(learn(60_000, 30 * 60_000), null);
    assert.equal(learn(120_000, 60_000), null);
});

test("taps in a row read as one intro", () => {
    const first = learn(10_000, 40_000);
    const second = learn(41_000, 71_000, first);
    assert.deepEqual(second, { startMs: 10_000, endMs: 71_000 });
    assert.deepEqual(learn(72_000, 101_000, second), { startMs: 10_000, endMs: 101_000 });
    assert.deepEqual(learn(150_000, 200_000, second), { startMs: 150_000, endMs: 200_000 });
});

test("round trips", () => {
    const offer = { startMs: 61_000, endMs: 122_500 };
    assert.deepEqual(decodeIntro(encodeIntro(offer)), offer);
    assert.equal(decodeIntro(null), null);
    assert.equal(decodeIntro("12"), null);
    assert.equal(decodeIntro("9:3"), null);
    assert.equal(decodeIntro("a:b"), null);
});

test("an intro longer than two minutes is not believed", () => {
    assert.equal(learn(10_000, 150_000), null);
    assert.deepEqual(learn(10_000, 130_000), { startMs: 10_000, endMs: 130_000 });
    assert.deepEqual(intro({ startMs: 31_000, endMs: 161_000 }, 30_000), { startMs: 0, endMs: 30_000 });
});

test("fast-forwarding with skip forward does not keep the button on screen", () => {
    const lesson = new Lesson();
    assert.equal(lesson.skipped, false);
    assert.equal(lesson.seek(31_000, 61_000), true);
    assert.equal(lesson.skipped, true);
    lesson.seek(62_000, 92_000);
    lesson.seek(93_000, 123_000);
    assert.deepEqual(lesson.intro, { startMs: 31_000, endMs: 123_000 });
    lesson.seek(124_000, 154_000);
    assert.equal(lesson.intro, null);
    assert.equal(lesson.spoiled, true);
    assert.equal(lesson.seek(10_000, 70_000), false);
    assert.equal(lesson.skipped, true);
});

test("a seek back or in the middle teaches nothing", () => {
    const lesson = new Lesson();
    assert.equal(lesson.seek(20 * 60_000, 21 * 60_000), false);
    assert.equal(lesson.seek(90_000, 30_000), false);
    assert.equal(lesson.skipped, false);
});

test("skip intro settings match Android", () => {
    assert.deepEqual([...SKIP_INTRO_MS], [0, 30_000, 60_000, 85_000, 90_000, 120_000]);
    assert.equal(DEFAULT_SKIP_INTRO_MS, 85_000);
});

test("learned intros persist as Android's backup map and promote a legacy key", async () => {
    const store = new MemoryStore();
    await setLearnedIntro(store, "harbour street", { startMs: 10_000, endMs: 70_000 });
    assert.deepEqual(await loadIntros(store), { "harbour street": "10000:70000" });
    assert.deepEqual(await getLearnedIntro(store, "harbour street"), { startMs: 10_000, endMs: 70_000 });

    await store.set(introLegacyKey("wire"), "5000:45000");
    assert.deepEqual(await getLearnedIntro(store, "wire"), { startMs: 5_000, endMs: 45_000 });
    assert.equal(await store.get(introLegacyKey("wire")), null);
    assert.equal((await loadIntros(store)).wire, "5000:45000");

    await replaceIntros(store, { "breaking bad": "0:85000" });
    assert.deepEqual(await loadIntros(store), { "breaking bad": "0:85000" });
    await setLearnedIntro(store, "breaking bad", null);
    assert.deepEqual(await loadIntros(store), {});
});

test("near episode end is the last 10 percent capped at 90 seconds", () => {
    assert.equal(nearEpisodeEnd(600_000, 540_000), true); // last 10% of 10 min
    assert.equal(nearEpisodeEnd(600_000, 500_000), false);
    assert.equal(nearEpisodeEnd(2_000_000, 1_910_000), true); // 90 s of a long episode
    assert.equal(nearEpisodeEnd(2_000_000, 1_800_000), false);
    assert.equal(nearEpisodeEnd(0, 0), false);
});

test("next in queue and same-show next episode", () => {
    const queue = [
        { id: "a", kind: "series", showKey: "wire" },
        { id: "b", kind: "series", showKey: "wire" },
        { id: "c", kind: "series", showKey: "other" },
    ];
    assert.equal(nextInQueue(queue, "a")?.id, "b");
    assert.equal(nextInQueue(queue, "c"), null);
    assert.equal(hasNextEpisode(queue[0], queue[1]), true);
    assert.equal(hasNextEpisode(queue[1], queue[2]), false);
    assert.deepEqual([...PLAYBACK_SPEEDS], [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]);
});
