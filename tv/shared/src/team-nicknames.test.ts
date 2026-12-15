import assert from "node:assert/strict";
import { test } from "node:test";
import { sportKind } from "./events.ts";
import { cleanSide, expandSide, sportFromTitle, sportKindWithNicknames } from "./team-nicknames.ts";

test("nicknames expand and resolve sport", () => {
    assert.equal(cleanSide("MIA - HEAT"), "HEAT");
    assert.equal(expandSide("Steelers"), "Pittsburgh Steelers");
    assert.equal(expandSide("MIA - HEAT"), "Miami Heat");
    assert.equal(sportFromTitle("Steelers vs. Jaguars"), "americanFootball");
    assert.equal(sportFromTitle("BULLS VS MIA - HEAT"), "basketball");
    assert.equal(sportFromTitle("Leafs vs Canucks"), "hockey");
    assert.equal(sportFromTitle("Bills vs Jets"), "americanFootball");
});

test("sportKindWithNicknames fills in when keywords miss", () => {
    assert.equal(sportKindWithNicknames("Steelers vs. Jaguars", sportKind), "americanFootball");
    assert.equal(sportKindWithNicknames("NHL: Leafs vs. Canucks", sportKind), "hockey");
    assert.equal(sportKindWithNicknames("Bayern vs. Barcelona", sportKind), "other");
});
