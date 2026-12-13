package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class GroupMergesTest {
    @Test
    fun mergeFoldsSourcesIntoTheTargetAndRewritesChains() {
        val before = mapOf("US Sport" to "US Sports")
        val after = GroupMerges.merge(before, listOf("US Sports", "USA Sports"), "Sports")
        assertEquals(
            mapOf(
                "US Sport" to "Sports",
                "US Sports" to "Sports",
                "USA Sports" to "Sports",
            ),
            after,
        )
        assertEquals("Sports", GroupMerges.resolve("US Sport", after))
        assertEquals("Sports", GroupMerges.resolve("Sports", after))
    }

    @Test
    fun mergeIgnoresBlankNamesAndTheTargetItself() {
        assertEquals(
            mapOf("B" to "A"),
            GroupMerges.merge(emptyMap(), listOf("A", "B", " ", ""), " A "),
        )
    }

    @Test
    fun unmergeDropsOneRule() {
        val rules = mapOf("A" to "C", "B" to "C")
        assertEquals(mapOf("B" to "C"), GroupMerges.unmerge(rules, "A"))
    }

    @Test
    fun resolveGuardsAgainstCycles() {
        val cycle = mapOf("A" to "B", "B" to "A")
        assertEquals("A", GroupMerges.resolve("A", cycle))
    }

    @Test
    fun remapGroupKeysCollapsePinnedAndHiddenOntoTheTarget() {
        val merges = mapOf("USA Sports" to "Sports", "US Sports" to "Sports")
        val kind = ContentKind.LIVE.code
        val hidden =
            setOf(
                HiddenGroups.key(kind, "USA Sports"),
                HiddenGroups.key(kind, "News"),
                "CA",
            )
        assertEquals(
            setOf(HiddenGroups.key(kind, "Sports"), HiddenGroups.key(kind, "News"), "CA"),
            GroupMerges.remapGroupKeys(hidden, kind, merges),
        )
        val pinned =
            PinnedGroups.encode(
                listOf(
                    HiddenGroups.key(kind, "US Sports"),
                    HiddenGroups.key(kind, "USA Sports"),
                    HiddenGroups.key(kind, "News"),
                ),
            )
        assertEquals(
            PinnedGroups.encode(
                listOf(
                    HiddenGroups.key(kind, "Sports"),
                    HiddenGroups.key(kind, "News"),
                ),
            ),
            GroupMerges.remapPinned(pinned, kind, merges),
        )
        val ordered =
            OrderedGroups.encode(
                listOf(
                    HiddenGroups.key(kind, "USA Sports"),
                    HiddenGroups.key(kind, "News"),
                    HiddenGroups.key(kind, "US Sports"),
                ),
            )
        assertEquals(
            OrderedGroups.encode(
                listOf(
                    HiddenGroups.key(kind, "Sports"),
                    HiddenGroups.key(kind, "News"),
                ),
            ),
            GroupMerges.remapOrdered(ordered, kind, merges),
        )
    }

    @Test
    fun similarClustersGroupNearDuplicateNames() {
        val clusters =
            GroupMerges.similarClusters(
                listOf("US | Sports", "us-sports", "News", "UK News", "UK | News"),
            )
        assertEquals(2, clusters.size)
        assertTrue(clusters.any { it.containsAll(listOf("US | Sports", "us-sports")) })
        assertTrue(clusters.any { it.containsAll(listOf("UK News", "UK | News")) })
    }
}
