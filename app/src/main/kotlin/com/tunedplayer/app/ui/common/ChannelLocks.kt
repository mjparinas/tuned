package com.tunedplayer.app.ui.common

import android.widget.Toast
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Locks
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.lockedNow
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.settings.PinActions
import com.tunedplayer.app.ui.settings.PinDialog
import com.tunedplayer.app.ui.settings.PinMode
import com.tunedplayer.app.ui.settings.PinResult
import com.tunedplayer.app.ui.settings.matches
import com.tunedplayer.app.ui.settings.toPinResult
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.first

private const val TAG = "ChannelLocks"

/** What a channel's row shows: nothing, a padlock, or an open padlock while the PIN has opened the locks. */
enum class LockMark { None, Locked, Open }

/**
 * Locking a channel or a Live TV group behind the parental PIN (Melvin, 2026-12-05; docs/decisions/profiles.md). One
 * of these sits above every screen ([ChannelLocksHost]), so each list plays through the same gate and shows the same
 * padlock: a locked channel asks for the PIN, which opens every lock until the app closes or the profile switches. A
 * kids profile is refused without being asked. The player checks again ([com.tunedplayer.app.core.PlayGate]) for
 * whatever reaches it without a list.
 */
class ChannelLocks internal constructor(
    private val container: AppContainer,
    private val scope: CoroutineScope,
    private val now: () -> AppSettings,
    private val refuse: () -> Unit,
) {
    /** The PIN dialog being shown, and what follows it. */
    internal class Ask(
        val mode: PinMode,
        val toOpen: Boolean,
        val then: suspend () -> Unit,
    )

    internal var ask by mutableStateOf<Ask?>(null)

    private val settings get() = now()

    /** A kids profile can't lock or unlock anything, so it isn't offered. */
    val canChange: Boolean get() = !settings.kidsProfile

    /** Whether the PIN has opened the locks for now, and there is something to lock again. */
    val openNow: Boolean get() = settings.locksOpen && settings.locks.isNotEmpty()

    /** Locked channels and locked groups, for Settings. */
    val count: Int get() = settings.locks.size

    fun mark(
        id: Long,
        group: String,
    ): LockMark = when {
        !Locks.isLocked(settings.locks, id, group) -> LockMark.None
        settings.locksOpen -> LockMark.Open
        else -> LockMark.Locked
    }

    fun channelLocked(id: Long): Boolean = Locks.channelKey(id) in settings.locks

    fun groupLocked(group: String): Boolean = Locks.groupKey(group) in settings.locks

    /** Plays [id] through [go], after the PIN when it is locked. With nothing locked this reads nothing and goes at once. */
    fun play(
        id: Long,
        go: (Long) -> Unit,
    ) {
        val s = settings
        if (s.locks.isEmpty() || s.locksOpen) return go(id)
        scope.launchSafely(TAG) {
            val item = container.db.items().get(id)
            when {
                item == null || !s.lockedNow(item.id, item.groupName, item.kind == ContentKind.LIVE.code) -> {
                    go(id)
                }

                s.kidsProfile -> {
                    refuse()
                }

                else -> {
                    pin(toOpen = true) {
                        container.settings.unlockChannels()
                        go(id)
                    }
                }
            }
        }
    }

    fun setChannel(
        id: Long,
        locked: Boolean,
    ) = change { Locks.setChannel(it, id, locked) }

    fun setGroup(
        group: String,
        locked: Boolean,
    ) = change { Locks.setGroup(it, group, locked) }

    /** Takes every lock off, after the PIN. */
    fun clear() = change { emptySet() }

    /** Shuts the locks again before the app closes. */
    fun relock() = container.settings.lockChannels()

    /**
     * Locking and unlocking for good need the PIN too, unless it has already opened the locks since the app started.
     * Typing it here changes the lock and opens nothing, so a channel locked a moment ago stays shut.
     */
    private fun change(edit: (Set<String>) -> Set<String>) {
        val s = settings
        if (s.kidsProfile) return refuse()
        val save: suspend () -> Unit = { container.settings.update { it.copy(locks = edit(it.locks)) } }
        if (s.locksOpen) scope.launchSafely(TAG) { save() } else pin(toOpen = false, save)
    }

    /** Asks for the parental PIN, or to set one when there is none yet: the first lock needs a PIN to hold. */
    private fun pin(
        toOpen: Boolean,
        then: suspend () -> Unit,
    ) {
        scope.launchSafely(TAG) {
            val mode = if (container.settings.hasAdultPin.first()) PinMode.Unlock else PinMode.Create
            ask = Ask(mode, toOpen, then)
        }
    }

    internal fun answered(asked: Ask) {
        scope.launchSafely(TAG) { asked.then() }
    }

    /** The parental PIN, checked through the one throttle; a new PIN set here doesn't unlock adult categories. */
    internal val pinActions: PinActions =
        object : PinActions {
            override suspend fun setPin(pin: String) = container.settings.setAdultPin(pin, unlock = false)

            override suspend fun unlock(pin: String): PinResult = container.profiles.checkParentalPin(pin).toPinResult()

            override fun matchesLogin(secret: String): Boolean = container.credentials.matches(secret)
        }
}

/** The locks above every screen; null in a preview or a test that draws one screen alone, where nothing is locked. */
val LocalChannelLocks = staticCompositionLocalOf<ChannelLocks?> { null }

/** Runs [go] for channel [id] through the gate, or straight away where there is none. */
fun ChannelLocks?.orPlay(
    id: Long,
    go: () -> Unit,
) = this?.play(id) { go() } ?: go()

/** Provides [LocalChannelLocks] to [content] and draws its PIN dialog over whatever screen asked. */
@Composable
fun ChannelLocksHost(
    settings: AppSettings,
    content: @Composable (ChannelLocks) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val current by rememberUpdatedState(settings)
    val locks =
        remember {
            ChannelLocks(context.container, scope, { current }) {
                Toast.makeText(context, R.string.lock_refused, Toast.LENGTH_LONG).show()
            }
        }
    CompositionLocalProvider(LocalChannelLocks provides locks) { content(locks) }
    locks.ask?.let { asked ->
        PinDialog(
            start = asked.mode,
            vm = locks.pinActions,
            onDone = { locks.ask = null },
            onSuccess = { locks.answered(asked) },
            unlockTitle = stringResource(if (asked.toOpen) R.string.lock_pin_open else R.string.lock_pin_change),
        )
    }
}

/** The padlock beside a locked channel's name, with its state in words for a screen reader. */
@Composable
fun LockBadge(
    mark: LockMark,
    modifier: Modifier = Modifier,
) {
    if (mark == LockMark.None) return
    Icon(
        if (mark == LockMark.Locked) Icons.Filled.Lock else Icons.Filled.LockOpen,
        contentDescription = stringResource(if (mark == LockMark.Locked) R.string.lock_locked else R.string.lock_open),
        modifier = modifier.size(16.dp),
        tint = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}
