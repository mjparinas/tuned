package com.tunedplayer.app.screenshots

import com.tunedplayer.app.container
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.ui.TidyChannelsRoute
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Settings › Tidy channel names — rule-based rename review (no AI). */
@RunWith(RobolectricTestRunner::class)
class TidyChannelsScreenshots : Screenshots() {
    @Test
    fun tidyChannels() {
        runBlocking(Dispatchers.IO) {
            app.container.db.items().insertAll(
                listOf(
                    channel(1, "UK | MERIDIAN NEWS [HD]", "UK | News"),
                    channel(2, "CA| Rink Sports 1 FHD", "Sports"),
                    channel(3, "Already Clean", "News"),
                ),
            )
        }
        shot("settings-tidy-channels", TidyChannelsRoute, wait = "Tidy channel names")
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
