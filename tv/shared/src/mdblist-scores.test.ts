import assert from "node:assert/strict";
import { test } from "node:test";
import { formatImdbVotes, mdblistScores } from "./tmdb.ts";

test("mdblistScores reads tomato, popcorn and imdb", () => {
    const scores = mdblistScores([
        { source: "imdb", value: 7.5, votes: 71_300 },
        { source: "tomatoes", value: 91, votes: 200 },
        { source: "popcorn", value: 96, votes: 50_000 },
        { source: "tmdb", value: 80, votes: 1_000 },
    ]);
    assert.deepEqual(scores, {
        tomatoMeter: 91,
        popcornMeter: 96,
        imdbRating: 7.5,
        imdbVotes: 71_300,
    });
});

test("mdblistScores accepts the older audience source name", () => {
    assert.equal(mdblistScores([{ source: "tomatoesaudience", value: 88 }]).popcornMeter, 88);
});

test("formatImdbVotes compacts thousands", () => {
    assert.equal(formatImdbVotes(71_300), "71.3k");
    assert.equal(formatImdbVotes(999), "999");
    assert.equal(formatImdbVotes(1_200_000), "1.2m");
    assert.equal(formatImdbVotes(null), null);
});
