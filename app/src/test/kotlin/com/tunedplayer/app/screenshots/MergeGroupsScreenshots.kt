package com.tunedplayer.app.screenshots

import com.tunedplayer.app.container
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.ui.MergeGroupsRoute
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Settings › Merge groups, so the UHF-style tidy flow has a picture in the PR. */
@RunWith(RobolectricTestRunner::class)
class MergeGroupsScreenshots : Screenshots() {
    @Test
    fun mergeGroups() {
        runBlocking(Dispatchers.IO) {
            app.container.db.items().insertAll(
                listOf(
                    channel(1, "ESPN", "US | Sports"),
                    channel(2, "Fox Sports", "USA Sports"),
                    channel(3, "CBC News", "News"),
                    channel(4, "CNN", "US News"),
                ),
            )
        }
        shot("settings-merge-groups", MergeGroupsRoute, wait = "Merge groups")
    }

    private fun channel(
        id: Long,
        name: String,
        group: String,
    ) = ItemEntity(
        id = id,
        kind = 0,
        name = name,
        searchName = Search.normalize(name),
        groupName = group,
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
