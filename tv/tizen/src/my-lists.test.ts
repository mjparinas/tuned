// Whole-show Favourites use Android's StableId.show in the account backup (lists.md); Tizen's toggleFavourite writes
// that id through changeBackup, and loadFavourites maps it back with showFavouritesOnTv.
import assert from "node:assert/strict";
import { test } from "node:test";
import { core } from "@tuned/shared";
import { showFavouriteId, showFavouritesOnTv } from "@tuned/shared/favourites";
import { applyListChange, parseKeepingIds, stringifyKeepingIds } from "@tuned/shared/lists";
import { profilesFromBackup } from "@tuned/shared/profiles";

test("a show's favourite id matches Android and maps onto the Shows Favourites chip", () => {
    const showKey = String(core.showKey("Harbour Town"));
    const androidId = showFavouriteId(showKey);
    assert.equal(showKey, "harbour town");
    assert.equal(androidId, showFavouriteId("harbour town"));
    assert.deepEqual(
        showFavouritesOnTv(
            [androidId, showFavouriteId("other show")],
            [
                { id: "s1", showKey },
                { id: "s2", showKey: "coast guard" },
            ],
        ),
        ["s1"],
    );
});

test("starring a whole show in the backup round-trips through applyListChange", () => {
    const showId = showFavouriteId(String(core.showKey("Harbour Town")));
    const backup = `{"fingerprint":"f","changedAt":1,"copy":{"version":2,"profiles":[{"id":1,"name":"Mel","colour":0,"kids":false,"favourites":[],"lists":[]}]}}`;
    const opened = parseKeepingIds(backup) as { copy: Record<string, unknown> };
    assert.equal(
        applyListChange(opened.copy, { op: "favourite", profileId: "1", itemId: showId, on: true }, 10, () => "9"),
        null,
    );
    const text = stringifyKeepingIds(opened);
    assert.equal(text.includes(`"itemId":${showId}`), true);
    assert.deepEqual(profilesFromBackup(text).profiles[0].favourites, [showId]);
    assert.equal(
        applyListChange(opened.copy, { op: "favourite", profileId: "1", itemId: showId, on: false }, 20, () => "9"),
        null,
    );
    assert.equal(stringifyKeepingIds(opened).includes(`"itemId":${showId}`), false);
});
