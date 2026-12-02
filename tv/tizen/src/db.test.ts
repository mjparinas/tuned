// Deferred episodes stay out of the series index until a show is opened (IndexedDB, or memory when it isn't there).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "@tuned/shared";
import { dropGeneration, putDeferred, putItems, readDeferred, readKind } from "./db.ts";

function item(partial: Pick<Item, "id" | "name" | "url"> & Partial<Item>): Item {
    return {
        kind: "series",
        group: "Drama",
        tvgId: null,
        logo: null,
        region: null,
        adult: false,
        showName: "Harbour Street",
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
        ...partial,
    };
}

test("opening a show reads deferred episodes that were not stored in the series list", async () => {
    const list = `lazy-${Date.now().toString(36)}`;
    const show = item({ id: "show", name: "Harbour Street", url: "m3u-show:harbour street" });
    const later = item({ id: "e2", name: "The Night Shift", url: "http://tv.example/12.mp4", season: 1, episode: 2, order: 1 });
    const first = item({ id: "e1", name: "A Ship Comes In", url: "http://tv.example/11.mp4", season: 1, episode: 1, order: 2 });
    await putItems(list, 1, [show]);
    await putDeferred(list, 1, "harbour street", [later, first]);
    assert.deepEqual(
        (await readKind(list, 1, "series")).map((i) => i.id),
        ["show"],
    );
    assert.deepEqual(
        (await readDeferred(list, 1, "harbour street")).map((i) => i.name),
        ["A Ship Comes In", "The Night Shift"],
    );
    await dropGeneration(list, 1);
    assert.equal((await readDeferred(list, 1, "harbour street")).length, 0);
    assert.equal((await readKind(list, 1, "series")).length, 0);
});
