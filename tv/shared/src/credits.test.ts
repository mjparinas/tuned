import assert from "node:assert/strict";
import { test } from "node:test";
import {
    creditsKey,
    creditsLength,
    decodeCredits,
    DEFAULT_SKIP_CREDITS_MS,
    encodeCredits,
    getLearnedCredits,
    isSkipCreditsMs,
    learnCredits,
    MAX_LENGTH_MS,
    setLearnedCredits,
    showCreditsButton,
    SKIP_CREDITS_MS,
} from "./credits.ts";
import { getLearnedIntro, loadIntros, setLearnedIntro } from "./intro.ts";
import { MemoryStore } from "./platform.ts";

// The same cases as Android's CreditsSkipTest, so the phone and the TVs agree.
const episode = 22 * 60_000;

test("offers the Settings length until a show is learned", () => {
    assert.equal(creditsLength(null, 30_000, episode), 30_000);
    assert.equal(creditsLength(75_000, 30_000, episode), 75_000);
    assert.equal(creditsLength(75_000, 0, episode), null);
    assert.equal(creditsLength(null, 30_000, 0), null);
});

test("a learned length that cannot be credits is ignored", () => {
    assert.equal(creditsLength(5_000, 30_000, episode), 30_000);
    assert.equal(creditsLength(20 * 60_000, 30_000, episode), 30_000);
});

test("credits are never more than a quarter of the episode", () => {
    assert.equal(creditsLength(null, 30_000, 60_000), 15_000);
    assert.equal(creditsLength(45_000, 30_000, 60_000), 15_000);
});

test("the button shows only in the credits", () => {
    assert.equal(showCreditsButton(episode - 31_000, episode, 30_000), false);
    assert.equal(showCreditsButton(episode - 30_000, episode, 30_000), true);
    assert.equal(showCreditsButton(episode - 4_000, episode, 30_000), true);
    assert.equal(showCreditsButton(episode - 3_000, episode, 30_000), false);
    assert.equal(showCreditsButton(episode - 10_000, episode, null), false);
    assert.equal(showCreditsButton(0, 0, 30_000), false);
});

test("learns from going to the next episode near the end", () => {
    assert.equal(learnCredits(episode - 75_000, episode), 75_000);
    assert.equal(learnCredits(episode - MAX_LENGTH_MS, episode), MAX_LENGTH_MS);
});

test("leaving early or at the very end teaches nothing", () => {
    assert.equal(learnCredits(episode / 2, episode), null);
    assert.equal(learnCredits(episode - 6 * 60_000, episode), null);
    assert.equal(learnCredits(episode - 2_000, episode), null);
    assert.equal(learnCredits(episode, episode), null);
    assert.equal(learnCredits(30_000, 0), null);
    assert.equal(learnCredits(2 * 60_000, 4 * 60_000), null);
    assert.equal(learnCredits(3 * 60_000, 4 * 60_000), 60_000);
});

test("skip credits settings match Android", () => {
    assert.deepEqual([...SKIP_CREDITS_MS], [0, 15_000, 30_000, 45_000, 60_000, 90_000, 120_000]);
    assert.equal(DEFAULT_SKIP_CREDITS_MS, 30_000);
    assert.equal(isSkipCreditsMs(45_000), true);
    assert.equal(isSkipCreditsMs(85_000), false);
});

test("learned credits sit beside learned intros in Android's backup map", async () => {
    assert.equal(creditsKey("the office"), "credits|the office");
    assert.equal(encodeCredits(75_000), "0:75000");
    assert.equal(decodeCredits("0:75000"), 75_000);
    assert.equal(decodeCredits("10000:75000"), null);
    assert.equal(decodeCredits(null), null);

    const store = new MemoryStore();
    await setLearnedIntro(store, "harbour street", { startMs: 10_000, endMs: 70_000 });
    await setLearnedCredits(store, "harbour street", 75_000);
    assert.deepEqual(await loadIntros(store), { "harbour street": "10000:70000", "credits|harbour street": "0:75000" });
    assert.equal(await getLearnedCredits(store, "harbour street"), 75_000);
    assert.equal(await getLearnedCredits(store, "wire"), null);
    // The show's intro is untouched by its credits, and the other way round.
    assert.deepEqual(await getLearnedIntro(store, "harbour street"), { startMs: 10_000, endMs: 70_000 });
    await setLearnedIntro(store, "harbour street", null);
    assert.equal(await getLearnedCredits(store, "harbour street"), 75_000);
});
