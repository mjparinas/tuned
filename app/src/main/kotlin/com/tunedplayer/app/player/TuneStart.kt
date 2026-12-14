package com.tunedplayer.app.player

import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.R
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.TuneRepository
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase

internal class TuneSources(
    val db: TunedDatabase,
    val tune: TuneRepository,
    val settings: () -> AppSettings,
)

internal class TuneUi(
    val chrome: TuneChrome,
    val loading: PlayerLoading,
    val player: () -> ExoPlayer?,
    val finishEmpty: () -> Unit,
)

internal class TuneMutations(
    val onDead: (Long) -> Unit,
    val setQueue: (List<ItemEntity>) -> Unit,
    val setAutoTune: (AutoTune) -> Unit,
    val startFirst: suspend (ItemEntity) -> Unit,
)

/**
 * Starts auto-tune from an event query: load ranked candidates, build [AutoTune], and flash [TuneChrome] when a channel
 * lands. Keeps the wiring out of [PlayerActivity] so that file stays under detekt's LargeClass limit.
 */
internal object TuneStart {
    suspend fun begin(
        activity: ComponentActivity,
        query: String,
        sources: TuneSources,
        ui: TuneUi,
        mutations: TuneMutations,
    ) {
        val ids = sources.tune.candidates(query)
        val byId =
            sources.db
                .items()
                .getAll(ids)
                .associateBy { it.id }
        val queue = ids.mapNotNull(byId::get)
        if (queue.isEmpty()) {
            Toast.makeText(activity, activity.getString(R.string.tune_nothing_found, query), Toast.LENGTH_LONG).show()
            ui.finishEmpty()
            return
        }
        mutations.setQueue(queue)
        val settings = sources.settings()
        val tuner =
            AutoTune(
                scope = activity.lifecycleScope,
                tune = sources.tune,
                timeoutMs = settings.tuneTimeoutMs.toLong(),
                minHeight = settings.tuneMinHeight,
                onStatus = { position ->
                    if (position == null) {
                        ui.loading.clear()
                        ui.chrome.flashSettled(
                            ui
                                .player()
                                ?.currentMediaItem
                                ?.mediaId
                                ?.toLongOrNull(),
                        )
                    } else {
                        ui.loading.show(activity.getString(R.string.tune_trying, position, queue.size), busy = true)
                    }
                },
                onGiveUp = {
                    Toast.makeText(activity, activity.getString(R.string.tune_none, query), Toast.LENGTH_LONG).show()
                },
                onDead = mutations.onDead,
            )
        mutations.setAutoTune(tuner)
        mutations.startFirst(queue.first())
        val exo = requireNotNull(ui.player())
        tuner.player = exo
        exo.addListener(tuner)
        tuner.begin()
    }
}
