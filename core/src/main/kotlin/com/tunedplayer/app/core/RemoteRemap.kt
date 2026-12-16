package com.tunedplayer.app.core

/**
 * Customisable Android TV / Fire remote keys (SWIPTV-inspired). Defaults match [RemoteKeys] and Media3, so nothing
 * changes until someone remaps. Stored as one device-local string ([encode] / [decode]); each TV keeps its own map
 * (like sound delay), not the Tuned account backup.
 */
data class RemoteRemap(
    /** Double-press Play/Pause while browsing (or in the player): default leaves play/pause alone. */
    val doublePlayPause: Shortcut = Shortcut.DEFAULT,
    val up: LiveAction = LiveAction.DEFAULT,
    val down: LiveAction = LiveAction.DEFAULT,
    val left: LiveAction = LiveAction.DEFAULT,
    val right: LiveAction = LiveAction.DEFAULT,
    val upLong: LiveAction = LiveAction.DEFAULT,
    val downLong: LiveAction = LiveAction.DEFAULT,
    val leftLong: LiveAction = LiveAction.DEFAULT,
    val rightLong: LiveAction = LiveAction.DEFAULT,
    val upDouble: LiveAction = LiveAction.DEFAULT,
    val downDouble: LiveAction = LiveAction.DEFAULT,
) {
    fun action(slot: LiveSlot): LiveAction = when (slot) {
        LiveSlot.UP -> up
        LiveSlot.DOWN -> down
        LiveSlot.LEFT -> left
        LiveSlot.RIGHT -> right
        LiveSlot.UP_LONG -> upLong
        LiveSlot.DOWN_LONG -> downLong
        LiveSlot.LEFT_LONG -> leftLong
        LiveSlot.RIGHT_LONG -> rightLong
        LiveSlot.UP_DOUBLE -> upDouble
        LiveSlot.DOWN_DOUBLE -> downDouble
    }

    fun with(
        slot: LiveSlot,
        action: LiveAction,
    ): RemoteRemap = when (slot) {
        LiveSlot.UP -> copy(up = action)
        LiveSlot.DOWN -> copy(down = action)
        LiveSlot.LEFT -> copy(left = action)
        LiveSlot.RIGHT -> copy(right = action)
        LiveSlot.UP_LONG -> copy(upLong = action)
        LiveSlot.DOWN_LONG -> copy(downLong = action)
        LiveSlot.LEFT_LONG -> copy(leftLong = action)
        LiveSlot.RIGHT_LONG -> copy(rightLong = action)
        LiveSlot.UP_DOUBLE -> copy(upDouble = action)
        LiveSlot.DOWN_DOUBLE -> copy(downDouble = action)
    }

    /** Compact `key=VALUE` lines; only non-defaults are stored so an empty string is the factory map. */
    fun encode(): String = buildList {
        if (doublePlayPause != Shortcut.DEFAULT) add("play=${doublePlayPause.name}")

        fun put(
            key: String,
            action: LiveAction,
        ) {
            if (action != LiveAction.DEFAULT) add("$key=${action.name}")
        }
        put("up", up)
        put("down", down)
        put("left", left)
        put("right", right)
        put("up_long", upLong)
        put("down_long", downLong)
        put("left_long", leftLong)
        put("right_long", rightLong)
        put("up_double", upDouble)
        put("down_double", downDouble)
    }.joinToString("\n")

    enum class Shortcut { DEFAULT, SEARCH, SETTINGS, WHOS_WATCHING, PROFILES }

    /**
     * What a remapped live gesture does. [DEFAULT] keeps today's [RemoteKeys] behaviour for that press;
     * [NONE] eats the key.
     */
    enum class LiveAction {
        DEFAULT,
        NEXT_CHANNEL,
        PREVIOUS_CHANNEL,
        GUIDE,
        RECENT,
        LAST_CHANNEL,
        INFO,
        REFRESH,
        NONE,
    }

    /** D-pad slots while watching live (short, long-press, double-press). */
    enum class LiveSlot { UP, DOWN, LEFT, RIGHT, UP_LONG, DOWN_LONG, LEFT_LONG, RIGHT_LONG, UP_DOUBLE, DOWN_DOUBLE }

    companion object {
        val DEFAULT = RemoteRemap()

        /** How long after a first press to wait for a second before treating it as a single press. */
        const val DOUBLE_MS = 400L

        /** Android media play/pause keys a TV remote may send. */
        const val MEDIA_PLAY_PAUSE = 85
        const val MEDIA_PLAY = 126
        const val MEDIA_PAUSE = 127

        fun isPlayPause(keyCode: Int): Boolean = keyCode == MEDIA_PLAY_PAUSE || keyCode == MEDIA_PLAY || keyCode == MEDIA_PAUSE

        fun decode(text: String?): RemoteRemap {
            if (text.isNullOrBlank()) return DEFAULT
            var out = DEFAULT
            for (line in text.lineSequence()) {
                val eq = line.indexOf('=')
                if (eq <= 0) continue
                val key = line.substring(0, eq).trim()
                val value = line.substring(eq + 1).trim()
                out =
                    when (key) {
                        "play" -> out.copy(doublePlayPause = enumOr(value, Shortcut.DEFAULT))
                        "up" -> out.copy(up = enumOr(value, LiveAction.DEFAULT))
                        "down" -> out.copy(down = enumOr(value, LiveAction.DEFAULT))
                        "left" -> out.copy(left = enumOr(value, LiveAction.DEFAULT))
                        "right" -> out.copy(right = enumOr(value, LiveAction.DEFAULT))
                        "up_long" -> out.copy(upLong = enumOr(value, LiveAction.DEFAULT))
                        "down_long" -> out.copy(downLong = enumOr(value, LiveAction.DEFAULT))
                        "left_long" -> out.copy(leftLong = enumOr(value, LiveAction.DEFAULT))
                        "right_long" -> out.copy(rightLong = enumOr(value, LiveAction.DEFAULT))
                        "up_double" -> out.copy(upDouble = enumOr(value, LiveAction.DEFAULT))
                        "down_double" -> out.copy(downDouble = enumOr(value, LiveAction.DEFAULT))
                        else -> out
                    }
            }
            return out
        }

        private inline fun <reified E : Enum<E>> enumOr(
            name: String,
            fallback: E,
        ): E = enumValues<E>().firstOrNull { it.name == name } ?: fallback

        /** Which live slot a D-pad key maps to for [kind], or null when the key isn't remappable that way. */
        fun liveSlot(
            keyCode: Int,
            kind: PressKind,
        ): LiveSlot? = when (kind) {
            PressKind.PRESS -> {
                when (keyCode) {
                    RemoteKeys.DPAD_UP -> LiveSlot.UP
                    RemoteKeys.DPAD_DOWN -> LiveSlot.DOWN
                    RemoteKeys.DPAD_LEFT -> LiveSlot.LEFT
                    RemoteKeys.DPAD_RIGHT -> LiveSlot.RIGHT
                    else -> null
                }
            }

            PressKind.LONG -> {
                when (keyCode) {
                    RemoteKeys.DPAD_UP -> LiveSlot.UP_LONG
                    RemoteKeys.DPAD_DOWN -> LiveSlot.DOWN_LONG
                    RemoteKeys.DPAD_LEFT -> LiveSlot.LEFT_LONG
                    RemoteKeys.DPAD_RIGHT -> LiveSlot.RIGHT_LONG
                    else -> null
                }
            }

            PressKind.DOUBLE -> {
                when (keyCode) {
                    RemoteKeys.DPAD_UP -> LiveSlot.UP_DOUBLE
                    RemoteKeys.DPAD_DOWN -> LiveSlot.DOWN_DOUBLE
                    else -> null
                }
            }
        }

        /** True when this live slot may need a delayed single press (a non-default double mapping sits on the same key). */
        fun delaysPress(
            remap: RemoteRemap,
            keyCode: Int,
        ): Boolean = when (keyCode) {
            RemoteKeys.DPAD_UP -> remap.upDouble != LiveAction.DEFAULT
            RemoteKeys.DPAD_DOWN -> remap.downDouble != LiveAction.DEFAULT
            else -> false
        }

        fun delaysLong(
            remap: RemoteRemap,
            keyCode: Int,
        ): Boolean = liveSlot(keyCode, PressKind.LONG)?.let { remap.action(it) != LiveAction.DEFAULT } == true
    }

    enum class PressKind { PRESS, LONG, DOUBLE }
}

/**
 * Turns raw key downs and ups into [RemoteRemap.PressKind]. A first press that may be half of a double (or may
 * become a long press when [mayLong] is true) returns null on down; a pending double must be confirmed later with
 * [confirmPress] after [RemoteRemap.DOUBLE_MS] if no second press arrived, and a held key resolves on [onUp] or
 * first repeat. [cancel] drops pending state (for example when focus left).
 */
class RemotePressDetector(
    private val nowMs: () -> Long = { System.currentTimeMillis() },
) {
    private var lastKey = 0
    private var lastAt = 0L
    private var pendingKey = 0
    private var heldKey = 0
    private var heldMayDouble = false
    private var longFired = false
    private var longKey = 0

    /**
     * @return the gesture to run now, or null when waiting for key-up, long-press repeat, or a second press.
     */
    fun onDown(
        keyCode: Int,
        repeatCount: Int,
        mayDouble: Boolean,
        mayLong: Boolean = false,
    ): RemoteRemap.PressKind? {
        if (repeatCount > 0) {
            if (repeatCount == 1 && !longFired) {
                longFired = true
                longKey = keyCode
                pendingKey = 0
                heldKey = 0
                return RemoteRemap.PressKind.LONG
            }
            return null
        }
        longFired = false
        longKey = 0
        heldKey = 0
        val t = nowMs()
        if (mayDouble && keyCode == lastKey && t - lastAt <= RemoteRemap.DOUBLE_MS) {
            pendingKey = 0
            lastKey = 0
            lastAt = 0L
            return RemoteRemap.PressKind.DOUBLE
        }
        if (mayLong) {
            heldKey = keyCode
            heldMayDouble = mayDouble
            pendingKey = 0
            return null
        }
        lastKey = keyCode
        lastAt = t
        if (mayDouble) {
            pendingKey = keyCode
            return null
        }
        pendingKey = 0
        return RemoteRemap.PressKind.PRESS
    }

    /**
     * Resolves a key that was held while waiting to distinguish a short press from a long press.
     * Returns [RemoteRemap.PressKind.PRESS] to run immediately, or null when either a long press already fired or
     * a double-press window was just opened ([waiting] is then true).
     */
    fun onUp(keyCode: Int): RemoteRemap.PressKind? {
        if (longFired && keyCode == longKey) {
            longFired = false
            longKey = 0
            heldKey = 0
            return null
        }
        if (heldKey != keyCode) return null
        heldKey = 0
        if (heldMayDouble) {
            lastKey = keyCode
            lastAt = nowMs()
            pendingKey = keyCode
            return null
        }
        pendingKey = 0
        return RemoteRemap.PressKind.PRESS
    }

    /** True while [keyCode] already fired [RemoteRemap.PressKind.LONG] and further repeats should be swallowed. */
    fun isLongActive(keyCode: Int): Boolean = longFired && longKey == keyCode

    /** After waiting [RemoteRemap.DOUBLE_MS], fire the pending single press if it is still [keyCode]. */
    fun confirmPress(keyCode: Int): Boolean {
        if (pendingKey != keyCode) return false
        pendingKey = 0
        return true
    }

    fun cancel() {
        pendingKey = 0
        heldKey = 0
        longFired = false
        longKey = 0
    }

    val waiting: Boolean get() = pendingKey != 0
}
