import assert from "node:assert/strict";
import { test } from "node:test";
import { getLearnedIntro, loadIntros, setLearnedIntro } from "./intro.ts";
import { getLearnedCredits, setLearnedCredits } from "./credits.ts";
import { MemoryStore } from "./platform.ts";
import {
    DEFAULT_SKIP_RECAP_MS,
    decodeRecap,
    encodeRecap,
    getLearnedRecap,
    introEndMs,
    isSkipRecapMs,
    learnRecap,
    MAX_LENGTH_MS,
    recap,
    RecapLesson,
    recapKey,
    setLearnedRecap,
    showRecapButton,
    SKIP_RECAP_MS,
} from "./recap.ts";

// The same cases as Android's RecapSkipTest, so the phone and the TVs agree.
const introEnd = 85_000;

test("offers the default after the intro until a show is learned", () => {
    assert.deepEqual(recap(null, 75_000, introEnd), { startMs: 100_000, endMs: 175_000 });
    assert.deepEqual(recap({ startMs: 120_000, endMs: 200_000 }, 75_000, introEnd), { startMs: 120_000, endMs: 200_000 });
    assert.equal(recap({ startMs: 120_000, endMs: 200_000 }, 0, introEnd), null);
    assert.deepEqual(recap(null, 75_000, 0), { startMs: 15_000, endMs: 90_000 });
});

test("intro end prefers a learned intro", () => {
    assert.equal(introEndMs({ startMs: 90_000, endMs: 150_000 }, 85_000), 150_000);
    assert.equal(introEndMs(null, 85_000), 85_000);
    assert.equal(introEndMs(null, 0), 0);
    assert.equal(introEndMs({ startMs: 0, endMs: 3 * 60_000 }, 85_000), 85_000);
});

test("the button shows around the recap only", () => {
    const offer = { startMs: 100_000, endMs: 175_000 };
    assert.equal(showRecapButton(50_000, offer), false);
    assert.equal(showRecapButton(90_000, offer), true);
    assert.equal(showRecapButton(170_000, offer), true);
    assert.equal(showRecapButton(173_000, offer), false);
    assert.equal(showRecapButton(5_000, null), false);
});

test("learns a skip in the mid-open after the intro", () => {
    assert.deepEqual(learnRecap(100_000, 175_000, introEnd), { startMs: 100_000, endMs: 175_000 });
    assert.equal(learnRecap(100_000, 105_000, introEnd), null);
    assert.equal(learnRecap(60_000, 120_000, introEnd), null);
    assert.equal(learnRecap(20 * 60_000, 21 * 60_000, introEnd), null);
    assert.equal(learnRecap(100_000, 12 * 60_000, introEnd), null);
});

test("taps in a row read as one recap", () => {
    const first = learnRecap(100_000, 130_000, introEnd);
    const second = learnRecap(131_000, 161_000, introEnd, first);
    assert.deepEqual(second, { startMs: 100_000, endMs: 161_000 });
    assert.deepEqual(learnRecap(162_000, 191_000, introEnd, second), { startMs: 100_000, endMs: 191_000 });
});

test("a recap longer than three minutes is not believed", () => {
    assert.equal(learnRecap(100_000, 100_000 + MAX_LENGTH_MS + 1, introEnd), null);
    assert.deepEqual(learnRecap(100_000, 100_000 + MAX_LENGTH_MS, introEnd), {
        startMs: 100_000,
        endMs: 100_000 + MAX_LENGTH_MS,
    });
    assert.deepEqual(recap({ startMs: 100_000, endMs: 100_000 + 4 * 60_000 }, 75_000, introEnd), {
        startMs: 100_000,
        endMs: 175_000,
    });
});

test("fast-forwarding does not keep the button on screen", () => {
    const lesson = new RecapLesson();
    assert.equal(lesson.skipped, false);
    assert.equal(lesson.seek(100_000, 160_000, introEnd), true);
    assert.equal(lesson.skipped, true);
    lesson.seek(161_000, 221_000, introEnd);
    lesson.seek(222_000, 270_000, introEnd);
    assert.deepEqual(lesson.recap, { startMs: 100_000, endMs: 270_000 });
    lesson.seek(271_000, 331_000, introEnd);
    assert.equal(lesson.recap, null);
    assert.equal(lesson.spoiled, true);
    assert.equal(lesson.seek(100_000, 170_000, introEnd), false);
    assert.equal(lesson.skipped, true);
});

test("skip recap settings match Android", () => {
    assert.deepEqual([...SKIP_RECAP_MS], [0, 30_000, 45_000, 60_000, 75_000, 90_000, 120_000]);
    assert.equal(DEFAULT_SKIP_RECAP_MS, 75_000);
    assert.equal(isSkipRecapMs(75_000), true);
    assert.equal(isSkipRecapMs(85_000), false);
});

test("learned recaps sit beside learned intros in Android's backup map", async () => {
    assert.equal(recapKey("the office"), "recap|the office");
    assert.equal(encodeRecap({ startMs: 100_000, endMs: 175_000 }), "100000:175000");
    assert.deepEqual(decodeRecap("100000:175000"), { startMs: 100_000, endMs: 175_000 });
    assert.equal(decodeRecap(null), null);

    const store = new MemoryStore();
    await setLearnedIntro(store, "harbour street", { startMs: 10_000, endMs: 70_000 });
    await setLearnedRecap(store, "harbour street", { startMs: 100_000, endMs: 175_000 });
    await setLearnedCredits(store, "harbour street", 75_000);
    assert.deepEqual(await loadIntros(store), {
        "harbour street": "10000:70000",
        "recap|harbour street": "100000:175000",
        "credits|harbour street": "0:75000",
    });
    assert.deepEqual(await getLearnedRecap(store, "harbour street"), { startMs: 100_000, endMs: 175_000 });
    assert.equal(await getLearnedRecap(store, "wire"), null);
    assert.deepEqual(await getLearnedIntro(store, "harbour street"), { startMs: 10_000, endMs: 70_000 });
    assert.equal(await getLearnedCredits(store, "harbour street"), 75_000);
    await setLearnedRecap(store, "harbour street", null);
    assert.equal(await getLearnedRecap(store, "harbour street"), null);
    assert.deepEqual(await getLearnedIntro(store, "harbour street"), { startMs: 10_000, endMs: 70_000 });
});
