package com.tunedplayer.app.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.GuideFixes
import com.tunedplayer.app.core.M3uParser
import com.tunedplayer.app.core.MediaServer
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.Stalker
import com.tunedplayer.app.data.db.GuideFixEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Export as M3U writes the edited cache (renames, logos, guide remaps) and never holds a login in a thrown message. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlaylistExportTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val login =
        Credentials(
            server = "http://host.example:8080",
            username = "alice",
            password = "s3cret",
            name = "Living room",
        )
    private val export = PlaylistExport(db, { login }, headerGuide = { null })

    @After
    fun close() = db.close()

    @Test
    fun writesRenamesLogosAndGuideRemaps() = runTest {
        db.items().insertAll(
            listOf(
                channel(
                    1,
                    "ESPN",
                    "http://host.example:8080/live/alice/s3cret/1.ts",
                    logo = "http://x.example/espn.png",
                    tvgId = GuideFixes.fixedId(1),
                ),
                channel(2, "Hidden group", "http://host.example:8080/live/alice/s3cret/2.ts", group = "Skip"),
            ),
        )
        db.guideFixes().save(GuideFixEntity(1, guideId = "espn.us", offsetMinutes = 60, playlistTvgId = "old"))
        val out = ByteArrayOutputStream()
        val written =
            export.write(
                out,
                PlaylistExport.Options(skipHidden = true),
                PlaylistExport.Filters(hidden = listOf("g:0:Skip"), adult = false),
            )
        assertEquals(1, written)
        val text = out.toString(Charsets.UTF_8)
        val read = parse(text)
        assertEquals(listOf("ESPN"), read.map { it.name })
        assertEquals(listOf("http://x.example/espn.png"), read.map { it.logo })
        assertTrue("tvg-id=\"espn.us\"" in text)
        assertTrue("tvg-shift=\"1\"" in text)
    }

    @Test
    fun aPortalAndAMediaServerAreRefused() {
        val portal = PlaylistExport(db, { login.copy(playlistUrl = Stalker.MARKER) }, { null })
        assertEquals(PlaylistExport.Refusal.Portal, portal.refusal())
        val plex = PlaylistExport(db, { login.copy(playlistUrl = MediaServer.Product.Plex.marker) }, { null })
        assertEquals(PlaylistExport.Refusal.MediaServer, plex.refusal())
        assertNull(export.refusal())
    }

    private fun parse(text: String): List<PlaylistEntry> {
        val out = mutableListOf<PlaylistEntry>()
        M3uParser.parse(text.reader().buffered()) { out += it }
        return out
    }

    private fun channel(
        id: Long,
        name: String,
        url: String,
        group: String = "Sports",
        logo: String? = null,
        tvgId: String? = null,
    ) = ItemEntity(
        id = id,
        kind = 0,
        name = name,
        searchName = Search.normalize(name),
        groupName = group,
        region = null,
        adult = false,
        logo = logo,
        url = url,
        tvgId = tvgId,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
