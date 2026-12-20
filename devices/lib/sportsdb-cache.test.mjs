// Shared TheSportsDB cache (lib/sportsdb-cache.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    MAX_CONTRIBUTE_ROWS,
    MAX_LOOKUP_KEYS,
    parseKey,
    publicRow,
    readContribute,
    readLookup,
    readRow,
    rowIsFresh,
} from "./sportsdb-cache.mjs";

test("a lookup lists its keys once", () => {
    assert.deepEqual(
        readLookup({
            keys: ["event|leafs vs canucks|2026-12-13", "event|arsenal v chelsea|2026-12-13", "event|leafs vs canucks|2026-12-13"],
        }),
        {
            keys: ["event|leafs vs canucks|2026-12-13", "event|arsenal v chelsea|2026-12-13"],
        },
    );
});

test("a lookup turns bad keys and empty lists away", () => {
    assert.equal(readLookup(null).error, "bad request");
    assert.equal(readLookup({ keys: [] }).error, "bad request");
    assert.equal(readLookup({ keys: ["game|x"] }).error, "bad request");
    assert.equal(readLookup({ keys: ["event|title|13-12-2026"] }).error, "bad request");
    assert.equal(readLookup({ keys: Array.from({ length: MAX_LOOKUP_KEYS + 1 }, (_, i) => `event|t${i}|2026-12-13`) }).error, "too many");
});

test("a found contribute row keeps schedule and badge fields", () => {
    const row = readRow({
        key: "event|leafs vs canucks|2026-12-13",
        found: true,
        fetchedAt: 1_700_000_000_000,
        sportsDbEventId: "12345",
        league: "NHL",
        season: "2026-2027",
        homeTeam: "Toronto Maple Leafs",
        awayTeam: "Vancouver Canucks",
        homeBadge: "https://www.thesportsdb.com/images/media/team/badge/leafs.png",
        awayBadge: "https://www.thesportsdb.com/images/media/team/badge/canucks.png",
        startTime: "19:00:00",
        startTimeUtc: "2026-12-13T00:00:00",
        venue: "Scotiabank Arena",
        thumb: "https://www.thesportsdb.com/images/media/event/thumb/x.jpg",
        sport: "Ice Hockey",
        homeScore: "4",
        awayScore: "2",
        scoreState: "post",
    });
    assert.equal(row.key, "event|leafs vs canucks|2026-12-13");
    assert.equal(row.found, true);
    assert.equal(row.payload.homeTeam, "Toronto Maple Leafs");
    assert.equal(row.payload.awayBadge, "https://www.thesportsdb.com/images/media/team/badge/canucks.png");
    assert.equal(row.payload.league, "NHL");
    assert.equal(row.payload.homeScore, "4");
    assert.equal(row.payload.scoreState, "post");
    const pub = publicRow(row.key, true, row.fetchedAt, row.payload);
    assert.equal(pub.homeScore, "4");
    assert.equal(rowIsFresh(pub, row.fetchedAt + 60_000), true);
    assert.equal(rowIsFresh({ ...pub, scoreState: "in" }, row.fetchedAt + 60_000), false);
    assert.equal(rowIsFresh({ ...pub, scoreState: "pre" }, row.fetchedAt + 3 * 60_000), false);
});

test("a miss is stored without team names", () => {
    const row = readRow({ key: "event|no such|2026-12-13", found: false, fetchedAt: 1 });
    assert.deepEqual(row.payload, { found: false });
});

test("contribute turns bad rows away", () => {
    assert.equal(readContribute(null).error, "bad request");
    assert.equal(readContribute({ rows: [] }).error, "bad request");
    assert.equal(readContribute({ rows: [{ key: "event|x|2026-12-13", found: true, fetchedAt: 1 }] }).error, "bad request");
    assert.equal(
        readContribute({
            rows: Array.from({ length: MAX_CONTRIBUTE_ROWS + 1 }, (_, i) => ({
                key: `event|t${i}|2026-12-13`,
                found: false,
                fetchedAt: 1,
            })),
        }).error,
        "too many",
    );
});

test("a miss from the app up to 2.49 has no found and is still a miss", () => {
    const row = readRow({ key: "event|no such|2026-12-13", fetchedAt: 1 });
    assert.equal(row.found, false);
});

test("parseKey and publicRow round-trip", () => {
    assert.deepEqual(parseKey("event|leafs vs canucks|2026-12-13"), { title: "leafs vs canucks", date: "2026-12-13" });
    assert.equal(parseKey("movie|Dune"), null);
    const pub = publicRow("event|a vs b|2026-01-01", true, 9, { homeTeam: "A", awayTeam: "B", homeBadge: null });
    assert.equal(pub.homeTeam, "A");
    assert.equal(pub.found, true);
});
