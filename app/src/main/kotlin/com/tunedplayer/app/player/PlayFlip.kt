package com.tunedplayer.app.player

import android.content.Context
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase

/** Live next/previous list from Favourites, Search or a filter ([com.tunedplayer.app.core.FlipList]). */
internal const val EXTRA_FLIP = "flip_ids"

/**
 * Builds the starting live queue when Favourites / Search / a filter armed a flip list, otherwise a single-item queue
 * that deferred siblings will grow. Out here so [PlayerActivity] stays under detekt's LargeClass limit.
 */
internal suspend fun openingQueue(
    db: TunedDatabase,
    settings: AppSettings,
    item: ItemEntity,
    flipIds: List<Long>?,
): Pair<List<ItemEntity>, Boolean> {
    if (flipIds != null && item.kind == ContentKind.LIVE.code) {
        return playerSiblings(db, settings, item, flipIds) to false
    }
    return listOf(item) to true
}

/** Opens [itemId], optionally with a flip list; kept out of [PlayerActivity]'s companion for LargeClass. */
internal fun startPlayback(
    context: Context,
    itemId: Long,
    flipIds: List<Long>? = null,
) {
    val open = PlayerActivity.intent(context, itemId)
    if (flipIds != null) open.putExtra(EXTRA_FLIP, flipIds.toLongArray())
    MiniPlayer.open(context, open)
}
