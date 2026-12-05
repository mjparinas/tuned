package com.tunedplayer.app.core

/**
 * Channels and whole Live TV groups locked behind the parental PIN (Melvin, 2026-12-05; docs/decisions/profiles.md).
 * A lock is one key in a set that syncs with the Tuned account, like hidden groups: `c:<stable id>` for a channel,
 * and a hidden group's own key (`g:0:<group>`, [HiddenGroups.key]) for a Live TV group. The id is text in the key, so
 * it stays whole in JavaScript. A locked channel stays in the lists with a padlock; opening it needs the PIN, and that
 * unlock lasts until the app closes or the profile switches. A kids profile never opens one. Adult categories keep
 * their own rule ([PlayGate]); a lock is in addition to it.
 */
object Locks {
    private const val CHANNEL = "c:"

    fun channelKey(id: Long): String = "$CHANNEL$id"

    fun groupKey(group: String): String = HiddenGroups.key(ContentKind.LIVE.code, group)

    /** Whether the live channel [id] in [group] is locked, by itself or through its group. Films and episodes never are. */
    fun isLocked(
        locks: Set<String>,
        id: Long,
        group: String,
        live: Boolean = true,
    ): Boolean = live && locks.isNotEmpty() && (channelKey(id) in locks || groupKey(group) in locks)

    /**
     * Whether a locked channel is refused right now: while the locks aren't open ([open] is the PIN typed since the
     * app started), and always on a kids profile.
     */
    fun blocks(
        locked: Boolean,
        open: Boolean,
        kidsProfile: Boolean,
    ): Boolean = locked && (!open || kidsProfile)

    fun setChannel(
        locks: Set<String>,
        id: Long,
        locked: Boolean,
    ): Set<String> = if (locked) locks + channelKey(id) else locks - channelKey(id)

    fun setGroup(
        locks: Set<String>,
        group: String,
        locked: Boolean,
    ): Set<String> = if (locked) locks + groupKey(group) else locks - groupKey(group)

    /** How many channels and how many groups are locked, for Settings. */
    fun count(locks: Set<String>): Pair<Int, Int> = locks.count { it.startsWith(CHANNEL) } to locks.count(HiddenGroups::isGroupKey)
}
