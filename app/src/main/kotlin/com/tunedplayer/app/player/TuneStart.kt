package com.tunedplayer.app.player

import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.R
import com.tunedplayer.app.data.TuneRepository
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase

/**
 * Builds the auto-tune queue and [AutoTune] listener so [PlayerActivity] stays under detekt's LargeClass limit.
 * Prefers known Live-event channel ids when present, then title-search hits.
 */
internal object TuneStart {
    data class Result(
        val queue: List<ItemEntity>,
        val tuner: AutoTune,
    )

    data class Request(
        val query: String,
        val preferChannels: List<Long>,
        val timeoutMs: Long,
        val minHeight: Int,
    )

    data class Hooks(
        val queueSize: () -> Int,
        val onStatusClear: () -> Unit,
        val onStatusTrying: (position: Int, total: Int) -> Unit,
        val onFlashNext: () -> Unit,
        val onDead: (Long) -> Unit,
        val onFound: () -> Unit,
    )

    suspend fun prepare(
        activity: ComponentActivity,
        db: TunedDatabase,
        tune: TuneRepository,
        request: Request,
        hooks: Hooks,
    ): Result? {
        val ids = tune.candidates(request.query, request.preferChannels)
        val byId = db.items().getAll(ids).associateBy { it.id }
        val queue = ids.mapNotNull(byId::get)
        if (queue.isEmpty()) {
            Toast.makeText(activity, activity.getString(R.string.tune_nothing_found, request.query), Toast.LENGTH_LONG).show()
            return null
        }
        val tuner =
            AutoTune(
                scope = activity.lifecycleScope,
                tune = tune,
                timeoutMs = request.timeoutMs,
                minHeight = request.minHeight,
                onStatus = { position ->
                    if (position == null) {
                        hooks.onStatusClear()
                        hooks.onFlashNext()
                    } else {
                        hooks.onStatusTrying(position, hooks.queueSize())
                    }
                },
                onGiveUp = {
                    Toast.makeText(activity, activity.getString(R.string.tune_none, request.query), Toast.LENGTH_LONG).show()
                },
                onDead = hooks.onDead,
                onFound = hooks.onFound,
            )
        return Result(queue, tuner)
    }

    fun attach(
        tuner: AutoTune,
        player: ExoPlayer,
    ) {
        tuner.player = player
        player.addListener(tuner)
        tuner.begin()
    }
}
