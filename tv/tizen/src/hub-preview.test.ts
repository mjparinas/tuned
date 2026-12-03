import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "@tuned/shared";
import { buildHubPreview, HUB_FALLBACK_ART, parseHubPayload } from "./hub-preview-data.ts";

function item(partial: Partial<Item> & Pick<Item, "id" | "name" | "kind">): Item {
    return {
        url: `http://example/${partial.id}`,
        tvgId: null,
        logo: null,
        region: null,
        adult: false,
        showName: null,
        season: 0,
        episode: 0,
        order: 0,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: 0,
        androidId: partial.id,
        group: "",
        ...partial,
    };
}

test("buildHubPreview makes Continue watching and Favourites sections", () => {
    const preview = buildHubPreview({
        continueWatching: [item({ id: "m1", name: "Film One", kind: "movie", logo: "https://img/m1.jpg" })],
        favourites: [item({ id: "c1", name: "News", kind: "live", logo: "https://img/c1.jpg" })],
        continueTitle: "Continue watching",
        favouritesTitle: "Favourites",
    });
    assert.equal(preview.sections.length, 2);
    assert.equal(preview.sections[0]?.title, "Continue watching");
    assert.equal(preview.sections[0]?.tiles[0]?.title, "Film One");
    assert.equal(preview.sections[0]?.tiles[0]?.image_ratio, "2by3");
    assert.equal(preview.sections[0]?.tiles[0]?.is_playable, true);
    assert.equal(preview.sections[1]?.title, "Favourites");
    assert.equal(preview.sections[1]?.tiles[0]?.image_ratio, "16by9");
    const action = JSON.parse(preview.sections[0]!.tiles[0]!.action_data);
    assert.deepEqual(action, { id: "m1", kind: "movie" });
});

test("buildHubPreview skips empty sections and uses the Tuned fallback art", () => {
    const preview = buildHubPreview({
        continueWatching: [item({ id: "m2", name: "No Art", kind: "movie" })],
        favourites: [],
        continueTitle: "Continue watching",
        favouritesTitle: "Favourites",
    });
    assert.equal(preview.sections.length, 1);
    assert.equal(preview.sections[0]?.tiles[0]?.image_url, HUB_FALLBACK_ART);
});

test("parseHubPayload reads Samsung PAYLOAD wrapping and plain action_data", () => {
    const inner = { id: "c9", kind: "live" };
    const wrapped = JSON.stringify({ values: encodeURIComponent(JSON.stringify(inner)) });
    assert.deepEqual(parseHubPayload(wrapped), inner);
    assert.deepEqual(parseHubPayload(JSON.stringify(inner)), inner);
    assert.equal(parseHubPayload("not-json"), null);
    assert.equal(parseHubPayload(JSON.stringify({ id: "x", kind: "other" })), null);
});
