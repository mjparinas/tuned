// Lists, Favourites and channel edits read from and written to the account's backup (docs/decisions/lists.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { showFavouriteId } from "./favourites.ts";
import {
    applyListChange,
    changeBackup,
    historyFromBackup,
    idText,
    listOnTv,
    listsFromBackup,
    parseKeepingIds,
    randomListId,
    stringifyKeepingIds,
    withEdit,
    type BackupAccess,
} from "./lists.ts";
import { profilesFromBackup } from "./profiles.ts";
import { MemoryStore } from "./platform.ts";
import { WatchProgress } from "./progress.ts";

const big = "-7046029254386353131";
const other = "8070450532247928832";
const copy = `{"version":2,"playlists":[{"name":"Home","n":1.5}],"settings":{"accent":{"s":"violet"}},
 "channelEdits":[{"itemId":${big},"name":"My News","logo":null},{"itemId":12,"name":null,"logo":"javascript:x"}],
 "profiles":[{"id":1,"name":"Melvin","colour":0,"kids":false,"createdAt":10,
   "favourites":[{"itemId":${other},"addedAt":1,"position":1}],
   "lists":[{"id":7,"name":"Sport","position":2,"createdAt":5,"items":[{"itemId":${other},"addedAt":9,"position":2},{"itemId":${big},"addedAt":3,"position":1}]},
            {"id":4,"name":"Films","position":1,"createdAt":4,"items":[]}]}]}`;
const backup = `{"fingerprint":"f1","changedAt":1795000000000,"copy":${copy}}`;

test("the backup goes back as it came, every 64-bit id the same number", () => {
    const opened = parseKeepingIds(backup);
    assert.equal(stringifyKeepingIds(opened), backup.replace(/\n\s*/g, ""));
    assert.equal(stringifyKeepingIds(opened).includes(big), true);
    assert.equal(stringifyKeepingIds(parseKeepingIds(`{"s":"\\u0001x ${big}","n":${big}}`)), `{"s":"\\u0001x ${big}","n":${big}}`);
    assert.equal(idText(7), "7");
    assert.equal(idText(2 ** 60), null);
});

test("a profile's lists in the phone's order, channels in the order they were added, and the account's edits", () => {
    const { lists, edits } = listsFromBackup(backup);
    assert.deepEqual(
        lists["1"].map((l) => l.name),
        ["Films", "Sport"],
    );
    assert.deepEqual(lists["1"][1].items, [big, other]);
    assert.deepEqual(edits, { [big]: { name: "My News", logo: null } });
    assert.deepEqual(listsFromBackup("not json"), { lists: {}, edits: {} });
    const items = [
        { id: "a", androidId: other, kind: "live" as const, name: "A", logo: null },
        { id: "b", androidId: big, kind: "live" as const, name: "News", logo: "http://x/l.png" },
    ];
    assert.deepEqual(
        listOnTv(lists["1"][1], items).map((i) => i.id),
        ["b", "a"],
    );
    assert.equal(withEdit(items[1], edits).name, "My News");
    assert.equal(withEdit(items[1], edits).logo, "http://x/l.png");
    assert.equal(withEdit(items[0], edits), items[0]);
});

test("changes are made as the website makes them", () => {
    const opened = parseKeepingIds(backup) as { copy: Record<string, unknown> };
    const change = (c: Parameters<typeof applyListChange>[1]) => applyListChange(opened.copy, c, 100, () => "99");
    const showId = showFavouriteId("harbour town");
    assert.equal(change({ op: "favourite", profileId: "1", itemId: big, on: true }), null);
    assert.equal(change({ op: "favourite", profileId: "1", itemId: showId, on: true }), null);
    assert.equal(change({ op: "favourite", profileId: "1", itemId: other, on: false }), null);
    assert.equal(change({ op: "list_add", profileId: "1", name: "  Kids night  ", itemId: big }), null);
    assert.equal(change({ op: "list_item", profileId: "1", listId: "4", itemId: other, on: true }), null);
    assert.equal(change({ op: "list_delete", profileId: "1", listId: "7" }), null);
    assert.equal(change({ op: "list_delete", profileId: "1", listId: "7" }), "gone");
    assert.equal(change({ op: "list_add", profileId: "1", name: "   " }), "bad name");
    assert.equal(change({ op: "favourite", profileId: "5", itemId: big, on: true }), "gone");
    const text = stringifyKeepingIds(opened);
    assert.deepEqual(profilesFromBackup(text).profiles[0].favourites, [big, showId]);
    assert.equal(text.includes(`"itemId":${showId}`), true);
    const { lists } = listsFromBackup(text);
    assert.deepEqual(
        lists["1"].map((l) => [l.id, l.name, l.items]),
        [
            ["4", "Films", [other]],
            ["99", "Kids night", [big]],
        ],
    );
});

test("favourite_order writes positions without dropping stars", () => {
    const opened = parseKeepingIds(backup) as { copy: Record<string, unknown> };
    assert.equal(
        applyListChange(opened.copy, { op: "favourite", profileId: "1", itemId: big, on: true }, 50, () => "1"),
        null,
    );
    assert.equal(
        applyListChange(opened.copy, { op: "favourite_order", profileId: "1", itemIds: [big, other] }, 60, () => "1"),
        null,
    );
    assert.deepEqual(profilesFromBackup(stringifyKeepingIds(opened)).profiles[0].favourites, [big, other]);
    const profile = (opened.copy.profiles as Record<string, unknown>[])[0];
    const favs = profile.favourites as { itemId: unknown; position: number }[];
    assert.deepEqual(
        favs.map((f) => [idText(f.itemId), f.position]),
        [
            [big, 0],
            [other, 1],
        ],
    );
});

test("a change is saved on top of the version read, and made again when another device saved first", async () => {
    let stored = backup;
    let version = 3;
    const saves: number[] = [];
    const account: BackupAccess = {
        backupToChange: async () => ({ text: stored, version }),
        saveBackup: async (text, base) => {
            saves.push(base);
            if (saves.length === 1) {
                // The phone saved in between: its copy has a new favourite.
                version = 4;
                stored = stored.replace(`"favourites":[`, `"favourites":[{"itemId":5,"addedAt":2,"position":2},`);
                return "conflict";
            }
            stored = text;
            version = base + 1;
            return "ok";
        },
    };
    const random = (b: Uint8Array) => b.fill(1);
    const done = await changeBackup(account, { op: "favourite", profileId: "1", itemId: big, on: true }, { now: () => 50, random });
    assert.ok("text" in done);
    assert.deepEqual(saves, [3, 4]);
    assert.deepEqual(profilesFromBackup(stored).profiles[0].favourites, [other, "5", big]);
    const whole = JSON.parse(stored.replace(/(?<=[:\[,])-?\d{16,}/g, "0")) as Record<string, unknown>;
    assert.equal(whole.fingerprint, "tv-010101010101010101010101");
    assert.equal(whole.changedAt, 50);
    assert.equal(stored.includes(big), true);

    const offline: BackupAccess = { backupToChange: async () => null, saveBackup: async () => "ok" };
    assert.deepEqual(await changeBackup(offline, { op: "list_delete", profileId: "1", listId: "4" }, { random }), { problem: "offline" });
    const busy: BackupAccess = { backupToChange: async () => ({ text: backup, version: 1 }), saveBackup: async () => "conflict" };
    assert.deepEqual(await changeBackup(busy, { op: "list_delete", profileId: "1", listId: "4" }, { random }), { problem: "busy" });
    assert.equal(randomListId(random), String((0x01010101010101 % (Number.MAX_SAFE_INTEGER - 1)) + 1));
});

test("the TV reads the backup with its version and saves on top of it, as the app's upload does", async () => {
    const { TunedAccount } = await import("./account.ts");
    const { MemoryStore } = await import("./platform.ts");
    const { fakeFetch } = await import("./test-fetch.ts");
    const store = new MemoryStore();
    await store.set("account.token", "t0k");
    let version = 6;
    const fetch = fakeFetch((url, init) => {
        if (url.pathname !== "/api/backup" || init.headers?.Authorization !== "Bearer t0k") return { status: 401, body: {} };
        if (init.method !== "PUT") return { body: backup, headers: { "X-Backup-Version": String(version) } };
        if (init.headers["If-Match"] !== `"${version}"`) return { status: 409, body: { status: "conflict" } };
        version++;
        return { body: { status: "ok", version } };
    });
    const account = new TunedAccount({
        fetch,
        store,
        crypto: globalThis.crypto as never,
        gunzip: async (b) => b,
        device: { kind: "tv", build: "tizen", name: "TV" },
        base: "https://x.test",
        log: () => undefined,
    });
    assert.deepEqual(await account.backupToChange(), { text: backup, version: 6 });
    assert.equal(await account.saveBackup(backup, 5), "conflict");
    assert.equal(await account.saveBackup(backup, 6), "ok");
    await store.remove("account.token");
    assert.equal(await account.backupToChange(), null);
});

test("historyFromBackup keeps 64-bit ids whole and sorts newest first", () => {
    const withHistory = `{"fingerprint":"f1","changedAt":10,"copy":{"profiles":[{"id":1,"name":"Melvin","history":[
        {"itemId":${big},"positionMs":120000,"durationMs":3600000,"watchedAt":1000},
        {"itemId":${other},"positionMs":450000,"durationMs":7200000,"watchedAt":2000}
    ]}]}}`;
    assert.deepEqual(historyFromBackup(withHistory), {
        "1": [
            { itemId: other, positionMs: 450000, durationMs: 7200000, watchedAt: 2000 },
            { itemId: big, positionMs: 120000, durationMs: 3600000, watchedAt: 1000 },
        ],
    });
    assert.deepEqual(historyFromBackup(null), {});
});

test("history op writes 64-bit ids whole and never overwrites a newer watch time", () => {
    const root = parseKeepingIds(copy) as Record<string, unknown>;
    assert.equal(
        applyListChange(
            root,
            { op: "history", profileId: "1", itemId: big, positionMs: 300000, durationMs: 3600000, watchedAt: 5000 },
            5000,
            () => "1",
        ),
        null,
    );
    // An older timestamp does not clobber the newer one.
    assert.equal(
        applyListChange(
            root,
            { op: "history", profileId: "1", itemId: big, positionMs: 100000, durationMs: 3600000, watchedAt: 4000 },
            4000,
            () => "1",
        ),
        null,
    );
    const saved = stringifyKeepingIds(root);
    assert.ok(saved.includes(`"itemId":${big}`), "64-bit itemId stays an exact JSON integer");
    assert.deepEqual(historyFromBackup(saved)["1"], [{ itemId: big, positionMs: 300000, durationMs: 3600000, watchedAt: 5000 }]);
});

test("history op keeps a Continue watching snapshot on the row", () => {
    const withSnap = parseKeepingIds(
        `{"profiles":[{"id":1,"name":"Melvin","history":[{"itemId":${big},"positionMs":120000,"durationMs":3600000,"watchedAt":1000,"resumeJson":"{\\"kind\\":2}"}]}]}`,
    ) as Record<string, unknown>;
    assert.equal(
        applyListChange(
            withSnap,
            { op: "history", profileId: "1", itemId: big, positionMs: 300000, durationMs: 3600000, watchedAt: 5000 },
            5000,
            () => "1",
        ),
        null,
    );
    const saved = stringifyKeepingIds(withSnap);
    assert.ok(saved.includes(`"resumeJson":"{\\"kind\\":2}"`), "the snapshot stays when a TV writes a newer position");
});

test("WatchProgress.merge takes newer remote positions; finished ones leave Continue Watching but stay watched", async () => {
    const store = new MemoryStore();
    const wp = new WatchProgress(store, "progress.test", () => 2000);
    await wp.save("m1", "m1", 120, 3600); // watchedAt = 2000
    await wp.save("m2", "m2", 300, 3600); // watchedAt = 2000

    const changed = await wp.merge([
        { id: "m1", titleId: "m1", at: 60, length: 3600, watchedAt: 1000 }, // older than local -> ignored
        { id: "m2", titleId: "m2", at: 3500, length: 3600, watchedAt: 3000 }, // finished on another device -> watched
        { id: "m3", titleId: "m3", at: 900, length: 5400, watchedAt: 2500 }, // new from another device -> added
    ]);
    assert.equal(changed, true);
    assert.equal(wp.position("m1"), 120);
    assert.equal(wp.position("m2"), 0);
    assert.equal(wp.watched("m2"), true);
    assert.equal(wp.position("m3"), 900);
    assert.deepEqual(
        wp.continueWatching().map((w) => w.id),
        ["m3", "m1"],
    );
});

test("seenFromBackup and the seen op keep 64-bit ids and add episode ids per show", async () => {
    const { seenFromBackup } = await import("./lists.ts");
    const withSeen = `{"fingerprint":"f1","changedAt":10,"copy":{"profiles":[{"id":1,"name":"Melvin","seen":[
        {"itemId":${big},"showKey":"harbour"},
        {"itemId":${other},"showKey":"harbour"}
    ]}]}}`;
    assert.deepEqual(seenFromBackup(withSeen), {
        "1": [
            { itemId: big, showKey: "harbour" },
            { itemId: other, showKey: "harbour" },
        ],
    });
    assert.deepEqual(seenFromBackup(null), {});

    const root = parseKeepingIds(copy) as Record<string, unknown>;
    assert.equal(
        applyListChange(root, { op: "seen", profileId: "1", showKey: "harbour", itemIds: [big, other] }, 1, () => "1"),
        null,
    );
    assert.equal(
        applyListChange(root, { op: "seen", profileId: "1", showKey: "harbour", itemIds: [other, "12"] }, 2, () => "1"),
        null,
    );
    const saved = stringifyKeepingIds(root);
    assert.ok(saved.includes(`"itemId":${big}`), "64-bit itemId stays an exact JSON integer");
    assert.deepEqual(seenFromBackup(saved)["1"], [
        { itemId: big, showKey: "harbour" },
        { itemId: other, showKey: "harbour" },
        { itemId: "12", showKey: "harbour" },
    ]);
});
