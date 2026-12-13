package com.tunedplayer.app.ui.browse

import androidx.paging.PagingSource
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.FlipList
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ListCounts
import com.tunedplayer.app.data.db.LiveSource
import com.tunedplayer.app.data.db.QuickLists
import com.tunedplayer.app.data.db.QuickPagingSource
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.player.FlipContext

/** Cap on the flip list passed into the player (Favourites / Search / filters); keeps the Intent small. */
private const val FLIP_LIST_CAP = 2_000

/**
 * Arms [FlipContext] so channel up/down in the player stay on the Live list on screen (Favourites, Search, Recent, an
 * own list, or quick filters). A plain category leaves the arm empty so the player uses the group as before. Out here
 * so [BrowseViewModel] stays under detekt's LargeClass limit.
 */
internal suspend fun armLiveFlip(
    db: TunedDatabase,
    counts: ListCounts,
    settings: AppSettings?,
    filter: Filter,
    typed: String,
    quick: LiveQuick,
    groupNames: List<String>,
) {
    val listContext = filter is Filter.Favourites || filter is Filter.Recent || filter is Filter.OwnList
    if (!FlipList.needsContext(listContext, searching = typed.isNotBlank(), filtered = !quick.isEmpty)) {
        FlipContext.arm(null)
        return
    }
    val s = settings ?: AppSettings()
    val source =
        when (filter) {
            Filter.Favourites -> LiveSource.Favourites
            is Filter.OwnList -> LiveSource.OwnList(filter.id)
            Filter.Recent -> LiveSource.Recent
            else -> LiveSource.All
        }
    val normalized = Search.normalize(typed)
    val list =
        QuickLists.channels(
            source,
            System.currentTimeMillis(),
            s.hiddenKeys(),
            s.showAdult,
            (filter as? Filter.Group)?.name.takeIf { normalized.isEmpty() },
            normalized,
            Search.match(normalized),
            quick.topicQuery,
            quick.keys(groupNames),
            quick.qualityQuery,
            quick.genreCode,
        )
    val loaded =
        QuickPagingSource(db, counts, list)
            .load(PagingSource.LoadParams.Refresh(key = null, loadSize = FLIP_LIST_CAP, placeholdersEnabled = false))
    val ids = (loaded as? PagingSource.LoadResult.Page)?.data?.map { it.id }.orEmpty()
    FlipContext.arm(ids)
}

/** Arms the flip list from [BrowseViewModel]'s current Live filter; kept out of that class for LargeClass. */
internal suspend fun BrowseViewModel.armLiveFlipContext() = armLiveFlip(
    container.db,
    counts,
    settings.value,
    filter(ContentKind.LIVE).value,
    search(ContentKind.LIVE).value,
    liveQuick.value,
    groups(ContentKind.LIVE).value.map { it.groupName },
)
