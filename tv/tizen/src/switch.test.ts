// Switching playlists paints from IndexedDB before any network work (docs/decisions/tv-parity.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item, PlaylistLogin } from "@tuned/shared";
import { putItems, readKind } from "./db.ts";

// app.ts pulls in the log and TunedAccount, which expect a browser.
Object.assign(globalThis, {
    window: { addEventListener: () => undefined },
    location: { origin: "http://localhost" },
});

const { currentId, kindItems, playlists, switchPlaylist } = await import("./app.ts");
type SavedPlaylist = import("./app.ts").SavedPlaylist;

function live(id: string, name: string, order: number): Item {
    return {
        id,
        kind: "live",
        name,
        group: "News",
        url: `http://tv.example/${id}.ts`,
        tvgId: null,
        logo: null,
        region: null,
        adult: false,
        showName: "",
        season: 0,
        episode: 0,
        order,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: order + 1,
        androidId: id,
    };
}

const one: PlaylistLogin = { kind: "link", playlistUrl: "http://one.example/list.m3u", name: "One" };
const two: PlaylistLogin = { kind: "link", playlistUrl: "http://two.example/list.m3u", name: "Two" };

test("switching to a cached playlist fills Live TV from IndexedDB before any refresh", async () => {
    const a: SavedPlaylist = { id: "pa", login: one, gen: 1, guideUrl: "", refreshedAt: 1 };
    const b: SavedPlaylist = { id: "pb", login: two, gen: 1, guideUrl: "", refreshedAt: 1 };
    await putItems(a.id, a.gen, [live("1", "One News", 0)]);
    await putItems(b.id, b.gen, [live("2", "Two News", 0)]);
    assert.deepEqual(
        (await readKind(a.id, a.gen, "live")).map((i) => i.name),
        ["One News"],
    );
    playlists.set([a, b]);
    currentId.set(a.id);

    assert.deepEqual(
        (await kindItems("live")).map((i) => i.name),
        ["One News"],
    );

    await switchPlaylist(b.id);
    assert.equal(currentId.get(), b.id);
    assert.deepEqual(
        (await kindItems("live")).map((i) => i.name),
        ["Two News"],
    );

    await switchPlaylist(a.id);
    assert.deepEqual(
        (await kindItems("live")).map((i) => i.name),
        ["One News"],
    );
});
