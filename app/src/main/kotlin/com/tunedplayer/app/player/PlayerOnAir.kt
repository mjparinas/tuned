package com.tunedplayer.app.player

import com.tunedplayer.app.data.db.ItemEntity
import java.io.File

/**
 * First frame, real playback, or audio-only radio: the stream is on air. Shared by the playback listener and
 * [PlayerAudioOnly] so [PlayerActivity] does not grow a second copy of this (LargeClass). Playing without a
 * first-frame callback still counts — otherwise "Loading…" / "Resuming from…" can sit over a moving picture.
 */
internal class PlayerOnAir(
    private val loading: () -> PlayerLoading,
    private val backups: () -> Backups,
    private val playUsage: () -> PlayUsage,
    private val queue: () -> List<ItemEntity>,
    private val savedFiles: () -> Map<Long, File>,
    private val casting: () -> Boolean,
) {
    /** Picture drawn, or audio-only radio on air (a channel that never did gets one retry, not five). */
    var pictured = false

    fun reset() {
        pictured = false
    }

    fun mark(itemId: Long) {
        // Always drop Opening/Loading/Resuming — even when already pictured. A note re-shown after the first
        // on-air signal (play after the account-full wait, or Resuming after a flaky first-frame) used to stick
        // forever because the early return skipped clear (Melvin photo, 2026-12-15).
        loading().clear(force = true)
        if (pictured) return
        pictured = true
        backups().pictureShown(itemId)
        playUsage().pictured(queue().firstOrNull { it.id == itemId }, itemId in savedFiles(), casting())
    }
}
