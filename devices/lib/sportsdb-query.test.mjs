// Guide-title matching (lib/sportsdb-query.mjs) and ESPN fill (lib/sportsdb-fill.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPayload } from "./sportsdb-extract.mjs";
import { fetchForKey, fillKeys, inferSport, keysToFill } from "./sportsdb-fill.mjs";
import { expandSide, expandSides, sportFromTitle } from "./sportsdb-nicknames.mjs";
import { matchScore, parseSides, sportParam } from "./sportsdb-query.mjs";

test("sportParam maps Tuned sports", () => {
    assert.equal(sportParam("SOCCER"), "Soccer");
    assert.equal(sportParam("HOCKEY"), "Ice_Hockey");
    assert.equal(sportParam("AMERICAN_FOOTBALL"), "American_Football");
    assert.equal(sportParam("OTHER"), null);
});

test("inferSport reads guide titles", () => {
    assert.equal(inferSport("Leafs vs Canucks NHL"), "Ice_Hockey");
    assert.equal(inferSport("Arsenal v Chelsea — Premier League"), "Soccer");
    assert.equal(inferSport("Liverpool vs. AFC Bournemouth"), "Soccer");
    assert.equal(inferSport("Washington Spirit vs. Vancouver Rise FC Academy"), "Soccer");
    assert.equal(inferSport("UFC 312"), "Fighting");
    assert.equal(inferSport("Steelers vs. Jaguars"), "American_Football");
    assert.equal(inferSport("BULLS VS MIA - HEAT"), "Basketball");
    assert.equal(inferSport("Leafs vs Canucks"), "Ice_Hockey");
    assert.equal(inferSport("Random title"), null);
});

test("nicknames expand and resolve sport", () => {
    assert.equal(expandSide("Steelers"), "Pittsburgh Steelers");
    assert.equal(expandSide("MIA - HEAT"), "Miami Heat");
    assert.equal(sportFromTitle("Steelers vs. Jaguars", parseSides("Steelers vs. Jaguars")), "AMERICAN_FOOTBALL");
    assert.deepEqual(expandSides(parseSides("Steelers vs. Jaguars")), {
        left: "Pittsburgh Steelers",
        right: "Jacksonville Jaguars",
    });
});

test("parseSides and matchScore prefer a clear match", () => {
    const sides = parseSides("Toronto Maple Leafs vs Vancouver Canucks");
    assert.deepEqual(sides, { left: "Toronto Maple Leafs", right: "Vancouver Canucks" });
    const event = { strHomeTeam: "Toronto Maple Leafs", strAwayTeam: "Vancouver Canucks" };
    assert.ok(matchScore(event, sides) >= 2);
    assert.equal(matchScore(event, parseSides("Lakers @ Celtics")), 0);
});

test("extractPayload keeps badges and teams", () => {
    const p = extractPayload(
        {
            idEvent: "1",
            strLeague: "NHL",
            strHomeTeam: "Leafs",
            strAwayTeam: "Canucks",
            strHomeTeamBadge: "https://example.com/h.png",
            strAwayTeamBadge: "https://example.com/a.png",
            dateEvent: "2026-12-13",
            strTime: "19:00:00",
            strSport: "Ice Hockey",
        },
        99,
    );
    assert.equal(p.homeTeam, "Leafs");
    assert.equal(p.homeBadge, "https://example.com/h.png");
    assert.equal(p.found, true);
});

test("keysToFill only picks misses", () => {
    const known = new Map([["event|a vs b|2026-12-13", { found: true }]]);
    assert.deepEqual(keysToFill(["event|a vs b|2026-12-13", "event|c vs d|2026-12-13"], known, { limit: 5 }), ["event|c vs d|2026-12-13"]);
});

test("fetchForKey picks the scoreboard game and stores a miss", async () => {
    const calls = [];
    const fetcher = async (url) => {
        calls.push(url);
        return {
            ok: true,
            status: 200,
            json: async () => ({
                leagues: [{ abbreviation: "NHL", season: { year: 2026 } }],
                events: [
                    {
                        id: "9",
                        date: "2026-12-13T19:00:00Z",
                        competitions: [
                            {
                                id: "9",
                                status: { type: { state: "post" } },
                                competitors: [
                                    {
                                        homeAway: "home",
                                        score: "4",
                                        team: { displayName: "Toronto Maple Leafs", logo: "https://example.com/h.png" },
                                    },
                                    {
                                        homeAway: "away",
                                        score: "2",
                                        team: { displayName: "Vancouver Canucks", logo: "https://example.com/a.png" },
                                    },
                                ],
                            },
                        ],
                    },
                    {
                        id: "10",
                        date: "2026-12-13T19:00:00Z",
                        competitions: [
                            {
                                id: "10",
                                status: { type: { state: "pre" } },
                                competitors: [
                                    {
                                        homeAway: "home",
                                        score: "0",
                                        team: { displayName: "Boston Bruins", logo: "https://example.com/b.png" },
                                    },
                                    {
                                        homeAway: "away",
                                        score: "0",
                                        team: { displayName: "Montreal Canadiens", logo: "https://example.com/m.png" },
                                    },
                                ],
                            },
                        ],
                    },
                ],
            }),
        };
    };
    const hit = await fetchForKey("event|toronto maple leafs vs vancouver canucks nhl|2026-12-13", {
        fetcher,
        now: () => 1_000,
    });
    assert.equal(hit.found, true);
    assert.equal(hit.payload.homeTeam, "Toronto Maple Leafs");
    assert.equal(hit.payload.homeScore, "4");
    assert.equal(hit.payload.scoreState, "post");
    assert.equal(calls.length, 1);
    assert.match(calls[0], /hockey\/nhl\/scoreboard\?dates=20261213/);

    const calls2 = [];
    const both = await fillKeys(
        ["event|toronto maple leafs vs vancouver canucks nhl|2026-12-13", "event|boston bruins vs montreal canadiens nhl|2026-12-13"],
        {
            fetcher: async (url) => {
                calls2.push(url);
                return fetcher(url);
            },
            now: () => 1_000,
        },
    );
    assert.equal(calls2.length, 1, "one board covers both fixtures");
    assert.equal(both.filter((r) => r.found).length, 2);

    const miss = await fetchForKey("event|zzzz vs qqqq|2026-12-13", {
        fetcher: async () => {
            throw new Error("no league, so ESPN is not asked");
        },
        now: () => 2_000,
    });
    assert.equal(miss.found, false);
});
