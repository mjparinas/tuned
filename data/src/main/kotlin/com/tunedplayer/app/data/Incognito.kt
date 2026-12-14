package com.tunedplayer.app.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Session-only Incognito for the profile in use (SWIPTV-inspired; [docs/decisions/profiles.md]).
 *
 * Device-local and in memory: lasts until turned off or the process ends; never backed up or synced. While on, Tuned
 * does not write Continue watching / watch history, seen-episode marks, or scrobble to Trakt/Simkl. Favourites still
 * work. Turning it off does not rewrite anything that was skipped. A kids profile never keeps it on.
 */
object Incognito {
    private val onFlow = MutableStateFlow(false)

    /** Whether Incognito is on for this process. */
    val on: StateFlow<Boolean> = onFlow.asStateFlow()

    fun set(enabled: Boolean) {
        onFlow.value = enabled
    }

    /** Continue watching, history, seen marks and scrobbling may run only when this is true. */
    fun allowsHistoryWrites(): Boolean = !onFlow.value
}
