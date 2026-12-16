package com.tunedplayer.app.work

import com.tunedplayer.app.data.Recordings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** WorkManager may start a replacement while the cancelled worker is still closing its socket. */
internal suspend fun MutableStateFlow<Boolean>.claimStream() {
    while (!compareAndSet(false, true)) first { !it }
}

internal suspend fun recordingReady(
    download: StateFlow<Boolean>,
    scan: StateFlow<Boolean>,
    timeoutMs: Long,
    watching: () -> Boolean,
): Boolean = withTimeoutOrNull(timeoutMs) {
    download.first { !it }
    scan.first { !it }
    !watching()
} == true

/** The buffered output has closed. Count only bytes that made it to disk, including after cancellation. */
internal suspend fun Recordings.finishCapture(details: Recordings.Recording) {
    withContext(NonCancellable + Dispatchers.IO) {
        finish(details.copy(durationMs = System.currentTimeMillis() - details.id, bytes = file(details).length()))
    }
}

/** A stopped download stays queued. Never turn a cancelled socket into a failed download. */
internal suspend fun downloadPaused(
    stopped: Boolean,
    watching: Boolean,
    recording: Boolean,
): Boolean {
    currentCoroutineContext().ensureActive()
    return stopped || watching || recording
}
