package com.tunedplayer.app.screenshots

import com.tunedplayer.app.container
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.ui.OrderGroupsRoute
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Settings › Order groups, so the UHF-style category reorder has a picture in the PR. */
@RunWith(RobolectricTestRunner::class)
class OrderGroupsScreenshots : Screenshots() {
    @Test
    fun orderGroups() {
        runBlocking(Dispatchers.IO) {
            app.container.db.items().insertAll(
                listOf(
                    channel(1, "ESPN", "Sports"),
                    channel(2, "CNN", "News"),
                    channel(3, "CBC", "General"),
                    channel(4, "Disney", "Kids"),
                ),
            )
        }
        shot("settings-order-groups", OrderGroupsRoute, wait = "Order groups")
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
