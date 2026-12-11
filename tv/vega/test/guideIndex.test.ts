import {
    GUIDE_INDEX_STALE_MS,
    GuideIndex,
    guideIndexHead,
    guideIndexPrefix,
    guideKey,
    readShard,
    type IndexProgramme,
} from "../src/core/guideIndex";
import { memoryStore, type Store } from "../src/core/storage";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 3, 18, 0, 0);

describe("GuideIndex", () => {
    it("indexes programmes across shards up to 7 days ahead and matches word starts regardless of accents or case", async () => {
        const store = memoryStore();
        const index = new GuideIndex(store, "current");
        const keys = Array.from({ length: 120 }, (_, i) => `ch${i}`);
        const plan = await index.plan(keys, NOW);
        expect(plan.length).toBeGreaterThanOrEqual(2);
        for (const shard of plan) {
            const rows = new Map<string, IndexProgramme[]>();
            for (const key of shard.keys) {
                rows.set(key, [
                    { title: "Past News", start: NOW - 2 * HOUR, stop: NOW - HOUR },
                    { title: "Evening Télé-Québec", start: NOW - 10 * 60_000, stop: NOW + 50 * 60_000 },
                    { title: "Day Six Documentary", start: NOW + 6 * DAY, stop: NOW + 6 * DAY + HOUR },
                    { title: "Day Eight Too Far", start: NOW + 8 * DAY, stop: NOW + 8 * DAY + HOUR },
                ]);
            }
            expect(await index.write(shard.shard, rows, NOW)).toBe(true);
        }

        const cov = await index.coverage();
        expect(cov.filled).toBe(cov.shards);
        expect(cov.chars).toBeGreaterThan(0);

        // Word-start match with diacritics folded, soonest first, respects wanted filter and rank.
        const hits = await index.search(
            "tele eve",
            NOW,
            (k) => k === "ch5" || k === "ch99",
            40,
            () => false,
            (k) => (k === "ch99" ? 0 : 10),
        );
        expect(hits?.map((h) => [h.key, h.title])).toEqual([
            ["ch99", "Evening Télé-Québec"],
            ["ch5", "Evening Télé-Québec"],
        ]);

        // Day 6 is within the 7-day window; past and day 8 are excluded.
        expect((await index.search("day six", NOW, (k) => k === "ch1"))?.map((h) => h.title)).toEqual(["Day Six Documentary"]);
        expect(await index.search("past", NOW, () => true)).toEqual([]);
        expect(await index.search("day eight", NOW, () => true)).toEqual([]);
        // Substring inside a word does not match.
        expect(await index.search("mentary", NOW, () => true)).toEqual([]);
    });

    it("finds programme titles with articles, apostrophes and joined words", async () => {
        const store = memoryStore();
        const index = new GuideIndex(store, "guide-match");
        const [shard] = await index.plan(["films"], NOW);
        await index.write(
            shard.shard,
            new Map([
                [
                    "films",
                    [
                        { title: "EN - The Santa Clause 1 (1994)", start: NOW + HOUR, stop: NOW + 2 * HOUR },
                        { title: "Ocean's Eleven", start: NOW + 3 * HOUR, stop: NOW + 4 * HOUR },
                        { title: "Spider-Man", start: NOW + 5 * HOUR, stop: NOW + 6 * HOUR },
                    ],
                ],
            ]),
            NOW,
        );
        expect((await index.search("The Santa Clause", NOW, () => true))?.map((h) => h.title)).toEqual(["EN - The Santa Clause 1 (1994)"]);
        expect((await index.search("Oceans Eleven", NOW, () => true))?.map((h) => h.title)).toEqual(["Ocean's Eleven"]);
        expect((await index.search("spiderman", NOW, () => true))?.map((h) => h.title)).toEqual(["Spider-Man"]);
    });

    it("keeps a failed channel's previous rows on rewrite and re-plans that shard until it succeeds", async () => {
        const store = memoryStore();
        const index = new GuideIndex(store, "p1");
        const [shard] = await index.plan(["a", "b"], NOW);
        await index.write(
            shard.shard,
            new Map([
                ["a", [{ title: "Alpha Show", start: NOW + HOUR, stop: NOW + 2 * HOUR }]],
                ["b", [{ title: "Beta Show", start: NOW + HOUR, stop: NOW + 2 * HOUR }]],
            ]),
            NOW,
        );
        // Fresh shard is not due again immediately.
        expect(await index.plan(["a", "b"], NOW + HOUR)).toEqual([]);

        // Stale after 24 h; rewrite where "a" fails (null) keeps "a"'s old rows and marks shard bad.
        const staleAt = NOW + GUIDE_INDEX_STALE_MS + 1;
        const due = await index.plan(["a", "b"], staleAt);
        expect(due).toHaveLength(1);
        await index.write(
            shard.shard,
            new Map<string, IndexProgramme[] | null>([
                ["a", null],
                ["b", [{ title: "Beta Renewed", start: staleAt + HOUR, stop: staleAt + 2 * HOUR }]],
            ]),
            staleAt,
        );
        // Note: "a"'s old show ended before staleAt, so verify via readShard on a non-expired rewrite instead:
        const shard2 = await index.plan(["a", "b"], staleAt + 1000);
        expect(shard2).toHaveLength(1); // Marked bad, so still due!

        // Write with valid future rows, then fail "a" shortly after while still in window.
        const t1 = staleAt + 2000;
        await index.write(
            shard.shard,
            new Map([
                ["a", [{ title: "Alpha Future", start: t1 + 3 * HOUR, stop: t1 + 4 * HOUR }]],
                ["b", [{ title: "Beta Future", start: t1 + 3 * HOUR, stop: t1 + 4 * HOUR }]],
            ]),
            t1,
        );
        expect(await index.plan(["a", "b"], t1 + 1000)).toEqual([]);
        // Simulate clock moving back so shard is due again, and "a" fails on rewrite.
        const rawKey = `${guideIndexPrefix("p1")}${shard.shard}`;
        expect(readShard((await store.get(rawKey)) ?? "").get("a")?.[0]?.title).toBe("Alpha Future");
        await index.write(
            shard.shard,
            new Map<string, IndexProgramme[] | null>([
                ["a", null],
                ["b", [{ title: "Beta Updated", start: t1 + 3 * HOUR, stop: t1 + 4 * HOUR }]],
            ]),
            t1 + 5000,
        );
        expect((await index.search("alpha", t1 + 5000, () => true))?.map((h) => h.title)).toEqual(["Alpha Future"]);
        expect((await index.search("beta updated", t1 + 5000, () => true))?.map((h) => h.title)).toEqual(["Beta Updated"]);
    });

    it("evicts old shards from its memory cache under cacheChars and re-reads from the store when searched", async () => {
        const inner = memoryStore();
        let reads = 0;
        const store: Store = {
            get: async (k) => {
                if (k.startsWith(guideIndexPrefix("current"))) reads++;
                return inner.get(k);
            },
            set: (k, v) => inner.set(k, v),
            remove: (ks) => inner.remove(ks),
            keys: () => inner.keys(),
        };
        // Tiny cache: fits at most ~1 shard, forcing eviction across shards.
        const index = new GuideIndex(store, "current", 120);
        const keys = Array.from({ length: 120 }, (_, i) => `k${i}`);
        const plan = await index.plan(keys, NOW);
        expect(plan.length).toBeGreaterThanOrEqual(3);
        for (const s of plan) {
            const rows = new Map<string, IndexProgramme[]>();
            for (const k of s.keys) rows.set(k, [{ title: `Programme ${k}`, start: NOW + HOUR, stop: NOW + 2 * HOUR }]);
            await index.write(s.shard, rows, NOW);
        }
        reads = 0;
        const hits = await index.search("programme k119", NOW, () => true);
        expect(hits?.map((h) => h.key)).toEqual(["k119"]);
        expect(reads).toBe(plan.length);
        // Searching again re-reads evicted shards without losing any hit.
        const hits2 = await index.search("programme k0", NOW, () => true);
        expect(hits2?.map((h) => h.key)).toEqual(["k0"]);
        expect(reads).toBeGreaterThan(plan.length);
    });

    it("stops cleanly when cancelled", async () => {
        const store = memoryStore();
        const index2 = new GuideIndex(store, "cancel");
        const plan = await index2.plan(
            Array.from({ length: 80 }, (_, i) => `c${i}`),
            NOW,
        );
        for (const s of plan) {
            await index2.write(
                s.shard,
                new Map(s.keys.map((k) => [k, [{ title: "Live Match", start: NOW + HOUR, stop: NOW + 2 * HOUR }]])),
                NOW,
            );
        }
        let checks = 0;
        const aborted = await index2.search(
            "live",
            NOW,
            () => true,
            40,
            () => ++checks >= 1,
        );
        expect(aborted).toBeNull();
    });

    it("replaces all shards in one pass and clears only its own playlist", async () => {
        const store = memoryStore();
        const a = new GuideIndex(store, "a");
        const b = new GuideIndex(store, "b");
        await a.replace(["c1", "c2"], NOW, async (add) => {
            add("c1", "First Pass", NOW + HOUR, NOW + 2 * HOUR);
        });
        await b.replace(["c1"], NOW, async (add) => {
            add("c1", "Other Playlist", NOW + HOUR, NOW + 2 * HOUR);
        });
        // Second replace immediately (not stale) still replaces everything cleanly.
        await a.replace(["c1", "c2"], NOW + 1000, async (add, flush) => {
            add("c2", "Second Pass", NOW + 2 * HOUR, NOW + 3 * HOUR);
            await flush();
            add("c2", "Later Pass", NOW + 3 * HOUR, NOW + 4 * HOUR);
        });
        expect((await a.search("first", NOW, () => true)) ?? []).toEqual([]);
        expect((await a.search("second", NOW, () => true))?.map((h) => h.title)).toEqual(["Second Pass"]);

        expect((await a.search("later", NOW, () => true))?.map((h) => h.title)).toEqual(["Later Pass"]);
        expect(await a.plan(["c1", "c2"], NOW + 2000)).toEqual([]);

        await a.clear();
        expect(await store.get(guideIndexHead("a"))).toBeNull();
        expect((await b.search("other", NOW, () => true))?.map((h) => h.title)).toEqual(["Other Playlist"]);
        expect(guideKey("a\tb\nc")).toBe("a b c");
    });
});
