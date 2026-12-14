import assert from "node:assert/strict";
import test from "node:test";
import type { EventSport } from "./events.ts";
import { SPORT_COLOURS, SPORT_ICON_PATHS, sportIconDataUri } from "./sport-icons.ts";

const SPORTS: EventSport[] = [
    "soccer",
    "basketball",
    "hockey",
    "americanFootball",
    "baseball",
    "tennis",
    "boxing",
    "combat",
    "motorsport",
    "other",
];

test("every sport has a distinct glyph and tile colour", () => {
    const glyphs = new Set<string>();
    const tiles = new Set<string>();
    for (const sport of SPORTS) {
        const look = SPORT_COLOURS[sport];
        assert.ok(look.glyph.startsWith("#"));
        assert.ok(look.tile.startsWith("#"));
        assert.notEqual(look.glyph, look.tile);
        glyphs.add(look.glyph.toLowerCase());
        tiles.add(look.tile.toLowerCase());
        assert.ok(SPORT_ICON_PATHS[sport].length > 10);
    }
    assert.equal(glyphs.size, SPORTS.length);
    assert.equal(tiles.size, SPORTS.length);
});

test("sportIconDataUri defaults to the sport glyph colour", () => {
    const uri = sportIconDataUri("hockey");
    assert.ok(uri.startsWith("data:image/svg+xml"));
    assert.ok(decodeURIComponent(uri).includes(SPORT_COLOURS.hockey.glyph));
});
