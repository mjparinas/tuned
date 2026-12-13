package com.tunedplayer.app.player

import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.FlipList
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.data.lockedNow
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Live: the other channels in the same category, so next/previous flips channels — or [flipIds] when the channel was
 * opened from Favourites, Search or a filter ([FlipList]). Shows: the show's episodes.
 */
suspend fun playerSiblings(
    db: TunedDatabase,
    settings: AppSettings,
    item: ItemEntity,
    flipIds: List<Long>? = null,
): List<ItemEntity> {
    val items = db.items()
    return when (ContentKind.fromCode(item.kind)) {
        // Channel up and down skip a locked channel while the locks are shut (docs/decisions/profiles.md).
        ContentKind.LIVE -> {
            val category =
                items
                    .channelsInGroup(item.groupName, settings.hiddenKeys(), settings.showAdult)
                    .filter { it.id == item.id || !settings.lockedNow(it.id, it.groupName) }
            val siblingIds = category.map { it.id }
            val orderedIds = FlipList.ids(item.id, flipIds, siblingIds)
            if (orderedIds == siblingIds) {
                category
            } else {
                val byId = items.getAll(orderedIds).associateBy { it.id }
                orderedIds.mapNotNull(byId::get).filter { it.id == item.id || !settings.lockedNow(it.id, it.groupName) }
            }
        }

        ContentKind.SERIES -> {
            item.showKey?.let { items.episodesNow(it) }.orEmpty()
        }

        ContentKind.MOVIE -> {
            emptyList()
        }
    }.let { siblings ->
        // A channel its category hides (one the scan found dead, a 24/7 channel, a hidden country) can still be opened
        // from Favourites, Search, the guide or the widget. Without it in the queue the player fell back to the first
        // channel of the category and played something else.
        if (siblings.any { it.id == item.id }) siblings else listOf(item) + siblings
    }
}

/** Sources needed to resolve sibling items off the main thread once playback has started. */
internal class DeferredQueueSources(
    val db: TunedDatabase,
    val offlineFiles: suspend (List<Long>) -> Map<Long, File>,
    val savedSubtitles: suspend (Collection<Long>) -> Map<Long, File>,
    val onlineNow: () -> Boolean,
)

/**
 * Sibling episodes or channels prepared in the background after playback has already started on [item].
 * Splicing [beforeMedia] at index 0 and [afterMedia] at the end leaves the active item playing uninterrupted.
 */
internal data class DeferredQueue(
    val queue: List<ItemEntity>,
    val savedFiles: Map<Long, File>,
    val beforeMedia: List<MediaItem>,
    val afterMedia: List<MediaItem>,
) {
    /** Splices siblings around [activeId] in [exo] if [exo] is still on that item; returns true when applied. */
    fun spliceInto(
        exo: ExoPlayer,
        activeId: Long,
    ): Boolean {
        if (exo.currentMediaItem?.mediaId != activeId.toString()) return false
        if (beforeMedia.isNotEmpty()) exo.addMediaItems(0, beforeMedia)
        if (afterMedia.isNotEmpty()) exo.addMediaItems(afterMedia)
        return true
    }
}

/**
 * Loads the rest of a show's episodes (or a live category's channels) plus their saved files and subtitles off the
 * main thread so `PlayerActivity` doesn't wait on hundreds of rows before calling `exo.prepare()`.
 */
internal suspend fun loadDeferredQueue(
    sources: DeferredQueueSources,
    settings: AppSettings,
    item: ItemEntity,
    initialLocal: Map<Long, File>,
    streamHeaders: MutableMap<String, Map<String, String>>,
): DeferredQueue? {
    val all = playerSiblings(sources.db, settings, item)
    if (all.size <= 1) return null
    val otherIds = all.mapNotNull { sibling -> sibling.id.takeIf { it != item.id } }
    val live = ContentKind.fromCode(item.kind) == ContentKind.LIVE
    val (otherLocal, savedSubs) =
        coroutineScope {
            val localDeferred = async { sources.offlineFiles(otherIds) }
            val subsDeferred = async { if (live) emptyMap() else sources.savedSubtitles(otherIds) }
            localDeferred.await() to subsDeferred.await()
        }
    val combinedLocal = initialLocal + otherLocal
    // Offline with a saved episode: next and previous keep to the saved ones, which are all that can play.
    val visible = if (item.id in combinedLocal && !sources.onlineNow()) all.filter { it.id in combinedLocal } else all
    val index = visible.indexOfFirst { it.id == item.id }
    if (index < 0 || visible.size <= 1) return null
    return withContext(Dispatchers.Default) {
        val toMedia: (ItemEntity) -> MediaItem = { sibling ->
            val base = sibling.toMediaItem(combinedLocal[sibling.id], streamHeaders)
            val sub = savedSubs[sibling.id]
            if (sub != null) base.buildUpon().setSubtitleConfigurations(listOf(SubtitleSearch.track(sub))).build() else base
        }
        DeferredQueue(
            queue = visible,
            savedFiles = combinedLocal,
            beforeMedia = visible.subList(0, index).map(toMedia),
            afterMedia = visible.subList(index + 1, visible.size).map(toMedia),
        )
    }
}

/** Context for splicing deferred siblings into an already-preparing [exo] and [playerView]. */
internal class DeferredQueueTarget(
    val exo: ExoPlayer,
    val playerView: PlayerView,
    val local: Map<Long, File>,
    val streamHeaders: MutableMap<String, Map<String, String>>,
    val isActivePlayer: () -> Boolean,
    val onApplied: (List<ItemEntity>, Map<Long, File>) -> Unit,
)

/** Launches [loadDeferredQueue] in [scope] when [enabled] and splices the result into [target] when ready. */
@OptIn(UnstableApi::class)
internal fun launchDeferredQueue(
    enabled: Boolean,
    scope: CoroutineScope,
    container: AppContainer,
    settings: AppSettings,
    item: ItemEntity,
    target: DeferredQueueTarget,
): Job? {
    if (!enabled) return null
    val sources =
        DeferredQueueSources(container.db, container.offline::files, container.subtitles::saved, container.connectivity::onlineNow)
    return scope.launchSafely("Player") {
        val deferred = loadDeferredQueue(sources, settings, item, target.local, target.streamHeaders) ?: return@launchSafely
        if (target.isActivePlayer() && deferred.spliceInto(target.exo, item.id)) {
            target.onApplied(deferred.queue, deferred.savedFiles)
            target.playerView.setShowNextButton(deferred.queue.size > 1)
            target.playerView.setShowPreviousButton(deferred.queue.size > 1)
        }
    }
}
