package com.tunedplayer.app.ui.browse

import android.content.Context
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import com.tunedplayer.app.R
import com.tunedplayer.app.data.SyncFailure

/**
 * The saved refresh error as a person reads it: a [SyncFailure] kind becomes a sentence saying what to do, and words
 * saved as they are (a stalled refresh, an older error) show unchanged.
 */
internal fun syncErrorText(
    context: Context,
    stored: String,
): String = SyncFailure.fromStored(stored)?.let { context.getString(it.words()) } ?: stored

@Composable
internal fun syncErrorText(stored: String): String = syncErrorText(LocalContext.current, stored)

@StringRes
private fun SyncFailure.words(): Int = when (this) {
    SyncFailure.NoServer -> R.string.sync_failed_no_server
    SyncFailure.Network -> R.string.sync_failed_network
    SyncFailure.TimedOut -> R.string.sync_failed_timed_out
    SyncFailure.Login -> R.string.sync_failed_login
    SyncFailure.Refused -> R.string.sync_failed_refused
    SyncFailure.Server -> R.string.sync_failed_server
    SyncFailure.Other -> R.string.sync_failed_other
}
