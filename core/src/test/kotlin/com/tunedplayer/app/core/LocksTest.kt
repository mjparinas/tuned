package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LocksTest {
    private val big = -6_917_529_027_641_081_857L

    @Test
    fun keysMatchTheSyncedForm() {
        // The TV apps and the website build the same keys (`@tuned/shared/locks`), so these never change.
        assertEquals("c:-6917529027641081857", Locks.channelKey(big))
        assertEquals("g:0:UK | Sports", Locks.groupKey("UK | Sports"))
    }

    @Test
    fun aChannelIsLockedByItselfOrItsGroup() {
        val locks = setOf(Locks.channelKey(7), Locks.groupKey("Sports"))
        assertTrue(Locks.isLocked(locks, 7, "News"))
        assertTrue(Locks.isLocked(locks, 8, "Sports"))
        assertFalse(Locks.isLocked(locks, 8, "News"))
        assertFalse(Locks.isLocked(emptySet(), 7, "Sports"))
        // A film in a Movies group of the same name isn't locked: locks are Live TV's.
        assertFalse(Locks.isLocked(locks, 8, "Sports", live = false))
        // A hidden Movies group key of the same name doesn't lock the live group.
        assertFalse(Locks.isLocked(setOf(HiddenGroups.key(ContentKind.MOVIE.code, "Sports")), 8, "Sports"))
    }

    @Test
    fun aLockHoldsUntilThePinAndAlwaysOnAKidsProfile() {
        assertTrue(Locks.blocks(locked = true, open = false, kidsProfile = false))
        assertFalse(Locks.blocks(locked = true, open = true, kidsProfile = false))
        assertTrue(Locks.blocks(locked = true, open = true, kidsProfile = true))
        assertFalse(Locks.blocks(locked = false, open = false, kidsProfile = true))
    }

    @Test
    fun lockingAndUnlockingChangeOnlyThatKey() {
        var locks = Locks.setChannel(emptySet(), big, locked = true)
        locks = Locks.setGroup(locks, "Sports", locked = true)
        assertEquals(setOf("c:$big", "g:0:Sports"), locks)
        assertEquals(1 to 1, Locks.count(locks))
        locks = Locks.setChannel(locks, big, locked = false)
        assertEquals(setOf("g:0:Sports"), locks)
        assertEquals(emptySet(), Locks.setGroup(locks, "Sports", locked = false))
    }

    @Test
    fun thePlayerRefusesALockedChannel() {
        fun allowed(
            locked: Boolean,
            open: Boolean,
            kids: Boolean,
            group: String = "Sports",
        ) = PlayGate.allowed(
            adult = false,
            group = group,
            name = "TSN 1",
            live = true,
            showAdult = false,
            kidsProfile = kids,
            locked = Locks.blocks(locked, open, kids),
        )
        assertFalse(allowed(locked = true, open = false, kids = false))
        assertTrue(allowed(locked = true, open = true, kids = false))
        assertTrue(allowed(locked = false, open = false, kids = false))
        // A kids channel that is locked stays shut on a kids profile, even with the locks open.
        assertFalse(allowed(locked = true, open = true, kids = true, group = "Kids"))
        assertTrue(allowed(locked = false, open = false, kids = true, group = "Kids"))
    }
}
