// TheSportsDB query helpers (lib/sportsdb-query.mjs) and fill matching (lib/sportsdb-fill.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPayload } from "./sportsdb-extract.mjs";
import { fetchForKey, inferSport, keysToFill } from "./sportsdb-fill.mjs";
import { expandSide, expandSides, sportFromTitle } from "./sportsdb-nicknames.mjs";
import { FREE_KEY, matchScore, parseSides, sportParam, sportsDbKey } from "./sportsdb-query.mjs";

test("sportsDbKey falls back to the public free key", () => {
    assert.equal(sportsDbKey({}), FREE_KEY);
    assert.equal(sportsDbKey({ THESPORTSDB_API_KEY: "  abc  " }), "abc");
});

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

test("fetchForKey picks the best day event and stores a miss", async () => {
    const calls = [];
    const fetcher = async (url) => {
        calls.push(url);
        if (url.includes("eventsday")) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    events: [
                        {
                            idEvent: "9",
                            strHomeTeam: "Toronto Maple Leafs",
                            strAwayTeam: "Vancouver Canucks",
                            strHomeTeamBadge: "https://example.com/h.png",
                            strAwayTeamBadge: "https://example.com/a.png",
                            strLeague: "NHL",
                            dateEvent: "2026-12-13",
                            strTime: "19:00:00",
                            strSport: "Ice Hockey",
                        },
                    ],
                }),
            };
        }
        return { ok: true, status: 200, json: async () => ({ event: null }) };
    };
    const hit = await fetchForKey("event|toronto maple leafs vs vancouver canucks nhl|2026-12-13", {
        key: "123",
        fetcher,
        now: () => 1_000,
    });
    assert.equal(hit.found, true);
    assert.equal(hit.payload.homeTeam, "Toronto Maple Leafs");
    assert.ok(calls.some((u) => u.includes("eventsday") && u.includes("Ice_Hockey")));

    const miss = await fetchForKey("event|zzzz vs qqqq|2026-12-13", {
        key: "123",
        fetcher: async () => ({ ok: true, status: 200, json: async () => ({ events: null }) }),
        now: () => 2_000,
    });
    assert.equal(miss.found, false);
});
