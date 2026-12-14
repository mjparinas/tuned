import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "@tuned/shared";
import type { Watched } from "@tuned/shared/progress";
import { applyHiding, browsePrefs, continueItems, CONTINUE, lockRefused, ordered, searchLibrary, showTitleId } from "./browse.ts";

function item(partial: Partial<Item> & Pick<Item, "id" | "name" | "group">): Item {
    return {
        kind: "live",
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
        ...partial,
    };
}

test("browse settings fall back to the defaults", () => {
    assert.deepEqual(browsePrefs(null), {
        hideAdult: true,
        hide247: false,
        sortMovies: "provider",
        sortShows: "provider",
        tuneWaitS: 8,
        autoReconnect: true,
        backupCopies: true,
        captionLanguage: "",
        autoSubtitles: true,
        skipIntroMs: 85_000,
        skipRecapMs: 75_000,
        skipCreditsMs: 30_000,
        autoPlayNext: true,
        pinnedGroups: "",
        orderedGroups: "",
        hiddenGroups: [],
        locks: [],
        hiddenRegions: [],
        hideDeadChannels: true,
        hideFailedOnPlay: true,
        hidePlaceholders: true,
        recordPaddingMin: 2,
        reminderLeadMin: 5,
        guideDays: 3,
        playlistRefreshHours: 12,
    });
    assert.equal(browsePrefs({ reminderLeadMin: 10 }).reminderLeadMin, 10);
    assert.equal(browsePrefs({ reminderLeadMin: 7 }).reminderLeadMin, 5);
    assert.equal(browsePrefs({ recordPaddingMin: 5, guideDays: 7, playlistRefreshHours: 0 }).guideDays, 7);
    assert.equal(browsePrefs({ recordPaddingMin: 3, guideDays: 4, playlistRefreshHours: -1 }).recordPaddingMin, 2);
    assert.equal(browsePrefs({ tuneWaitS: 3, sortMovies: "nope" as never }).tuneWaitS, 8);
    assert.equal(browsePrefs({ hideAdult: false, hide247: true, sortShows: "title", tuneWaitS: 12 }).sortShows, "title");
    assert.equal(browsePrefs({ autoReconnect: false, backupCopies: false }).autoReconnect, false);
    assert.equal(browsePrefs({ autoSubtitles: false, captionLanguage: "fr" }).autoSubtitles, false);
    assert.equal(browsePrefs({ captionLanguage: "fr" }).captionLanguage, "fr");
    assert.equal(browsePrefs({ skipIntroMs: 30_000, autoPlayNext: false }).skipIntroMs, 30_000);
    assert.equal(browsePrefs({ skipIntroMs: 30_000, autoPlayNext: false }).autoPlayNext, false);
    assert.equal(browsePrefs({ skipIntroMs: 99 as never }).skipIntroMs, 85_000);
    assert.equal(browsePrefs({ skipCreditsMs: 60_000 }).skipCreditsMs, 60_000);
    assert.equal(browsePrefs({ skipCreditsMs: 99 as never }).skipCreditsMs, 30_000);
    assert.equal(browsePrefs({ skipRecapMs: 60_000 }).skipRecapMs, 60_000);
    assert.equal(browsePrefs({ skipRecapMs: 99 as never }).skipRecapMs, 75_000);
});

test("saved locks keep only lock keys, and survive a settings round-trip", () => {
    const saved = { locks: ["c:-6917529027641081857", "g:0:UK Sports", "g:1:Films", "c:abc", 7] as never };
    assert.deepEqual(browsePrefs(saved).locks, ["c:-6917529027641081857", "g:0:UK Sports"]);
    assert.deepEqual(browsePrefs(JSON.parse(JSON.stringify(browsePrefs(saved)))).locks, ["c:-6917529027641081857", "g:0:UK Sports"]);
    assert.deepEqual(browsePrefs({ locks: "c:1" as never }).locks, []);
});

test("a locked channel needs the PIN, opens with it, and is always refused on a kids profile", () => {
    const locks = new Set(["c:7", "g:0:Sports"]);
    const byId = item({ id: "7", name: "News", group: "News" });
    const byGroup = item({ id: "8", name: "Match", group: "Sports" });
    const free = item({ id: "9", name: "Weather", group: "News" });
    const film = item({ id: "7", name: "Film", group: "Sports", kind: "movie" });
    const shut = { open: false, kids: false };
    assert.equal(lockRefused(byId, locks, shut), true);
    assert.equal(lockRefused(byGroup, locks, shut), true);
    assert.equal(lockRefused(free, locks, shut), false);
    assert.equal(lockRefused(film, locks, shut), false);
    assert.equal(lockRefused(byId, locks, { ...shut, open: true }), false);
    assert.equal(lockRefused(byId, locks, { open: true, kids: true }), true);
    // Phone locks hold without a PIN on the TV: a grown-up still can't open one until the PIN is set on the phone.
    assert.equal(lockRefused(byId, locks, { open: false, kids: false }), true);
    assert.equal(lockRefused(byId, locks, { open: false, kids: true }), true);
    assert.equal(lockRefused(byId, new Set(), shut), false);
});

test("adult and 24/7 rows drop when those settings are on, and a kids profile sees kids only", () => {
    const rows = [
        item({ id: "news", name: "CBC News", group: "News" }),
        item({ id: "loop", name: "24/7 Friends", group: "Comedy" }),
        item({ id: "xxx", name: "Late night", group: "XXX" }),
        item({ id: "flagged", name: "Quiet channel", group: "Drama", adult: true }),
        item({ id: "kids", name: "Treehouse", group: "Kids" }),
    ];
    const hidden = applyHiding(rows, { hideAdult: true, hide247: true }, false).map((i) => i.id);
    assert.deepEqual(hidden, ["news", "kids"]);
    const grown = applyHiding(rows, { hideAdult: false, hide247: false }, false).map((i) => i.id);
    assert.deepEqual(grown, ["news", "loop", "xxx", "flagged", "kids"]);
    assert.deepEqual(
        applyHiding(rows, { hideAdult: false, hide247: false }, true).map((i) => i.id),
        ["kids"],
    );
});

test("search matches the start of a word, including a renamed channel's other name", () => {
    const rows = [
        item({ id: "tq", name: "Télé-Québec", group: "News" }),
        item({ id: "paper", name: "Paper Boats", group: "Movies" }),
        item({ id: "cbc", name: "CBC National", group: "News" }),
    ];
    assert.deepEqual(
        searchLibrary(rows, "tele que").map((i) => i.id),
        ["tq"],
    );
    assert.deepEqual(
        searchLibrary(rows, "aper").map((i) => i.id),
        [],
    );
    assert.deepEqual(
        searchLibrary(rows, "news", (id) => (id === "cbc" ? "CBC News" : undefined)).map((i) => i.id),
        ["cbc"],
    );
});

test("sort, continue watching and a show's poster id", () => {
    const films = [
        item({ id: "old", name: "Harbour", group: "Movies", kind: "movie", year: 1999 }),
        item({ id: "new", name: "Field", group: "Movies", kind: "movie", year: 2021 }),
        item({ id: "none", name: "Lights", group: "Movies", kind: "movie", year: null }),
    ];
    assert.deepEqual(
        ordered(films, "year").map((i) => i.id),
        ["new", "old", "none"],
    );
    const watching: Watched[] = [
        { id: "e2", titleId: "show", at: 40, length: 100, watchedAt: 2 },
        { id: "film", titleId: "new", at: 10, length: 100, watchedAt: 1 },
    ];
    assert.deepEqual(
        continueItems(films, watching).map((i) => i.id),
        ["new"],
    );
    assert.equal(CONTINUE, "__continue");
    const episodes = [
        item({ id: "s1", name: "Coast Guard S01 E01", group: "Series", kind: "series", showName: "Coast Guard" }),
        item({ id: "s2", name: "Coast Guard S01 E02", group: "Series", kind: "series", showName: "Coast Guard" }),
    ];
    const key = (name: string) => name.toLowerCase();
    assert.equal(showTitleId(episodes[1], episodes, key), "s1");
});
