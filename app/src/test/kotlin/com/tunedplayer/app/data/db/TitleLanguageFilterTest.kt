package com.tunedplayer.app.data.db

import android.content.Context
import androidx.paging.PagingSource
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.ui.browse.LivePlace
import com.tunedplayer.app.ui.browse.titleLanguageKeys
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Movies and Shows language chip: keeps titles whose stored region is in the language's tags, using the region index
 * (never re-parses names). Untagged titles stay out when a language is chosen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TitleLanguageFilterTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val counts = ListCounts(db, scope)

    @After
    fun close() {
        scope.cancel()
        db.close()
    }

    @Test
    fun moviesKeepOnlyTheChosenLanguage() = runTest {
        db.items().insertAll(
            listOf(
                film(1, "Heat", "US"),
                film(2, "Amélie", "FR"),
                film(3, "Untagged", null),
                film(4, "Dune", "EN"),
                film(5, "RRR", "IN"),
            ),
        )
        assertEquals(listOf(1L, 2L, 3L, 4L, 5L), movieIds(null))
        assertEquals(listOf(1L, 4L), movieIds(LivePlace.Language("en", listOf("EN", "US"))))
        assertEquals(listOf(2L), movieIds(LivePlace.Language("fr", listOf("FR"))))
    }

    @Test
    fun showsTabKeepsOnlyTheChosenLanguage() = runTest {
        val writer = PlaylistWriter(db)
        writer.begin()
        val rows =
            listOf(
                episode(1, "The Simpsons", "US| Cartoons", "US"),
                episode(2, "The Simpsons", "US| Cartoons", "US"),
                episode(3, "Call My Agent", "FR| Drama", "FR"),
                episode(4, "Bluey", "AU| Kids", "AU"),
            )
        rows.forEach { writer.accept(it.id) }
        writer.add(rows)
        writer.commit()

        assertEquals(listOf("The Simpsons", "Call My Agent", "Bluey"), showNames(null))
        assertEquals(listOf("The Simpsons", "Bluey"), showNames(LivePlace.Language("en", listOf("AU", "US"))))
        assertEquals(listOf("Call My Agent"), showNames(LivePlace.Language("fr", listOf("FR"))))
    }

    @Test
    fun languageFilterUsesTheRegionIndex() = runTest {
        db.items().insertAll(listOf(film(1, "Heat", "US"), film(2, "Amélie", "FR")))
        db.openHelper.readableDatabase
            .query(
                "EXPLAIN QUERY PLAN SELECT * FROM items i WHERE i.kind = 1 AND i.region IN ('US') ORDER BY i.sortOrder",
            ).use { c ->
                val plan =
                    buildString {
                        while (c.moveToNext()) append(c.getString(c.getColumnIndexOrThrow("detail"))).append('\n')
                    }
                assertTrue(plan.contains("region", ignoreCase = true) || plan.contains("INDEX", ignoreCase = true), plan)
            }
    }

    @Test
    fun titleRegionsOfferCountriesOnShow() = runTest {
        db.items().insertAll(listOf(film(1, "Heat", "US"), film(2, "Amélie", "FR"), film(3, "Heat 2", "US")))
        val regions =
            db
                .liveFilters()
                .titleRegions(ContentKind.MOVIE.code, listOf("US", "FR"), listOf(""), listOf(""), adult = false)
                .first()
        assertEquals(mapOf("FR" to 1, "US" to 2), regions.associate { it.region to it.count })
    }

    private suspend fun movieIds(language: LivePlace.Language?): List<Long> {
        val list =
            QuickLists.titles(
                TitleSort.Order.PROVIDER,
                ContentKind.MOVIE.code,
                emptyList(),
                false,
                null,
                false,
                "",
                "",
                0,
                titleLanguageKeys(language),
            )
        return QuickPagingSource(db, counts, list).all().map { it.id }
    }

    private suspend fun showNames(language: LivePlace.Language?): List<String> {
        val list = QuickLists.showsTab(TitleSort.Order.PROVIDER, emptyList(), false, null, langs = titleLanguageKeys(language))
        return QuickPagingSource(db, counts, list).all().map { it.showName }
    }

    private suspend fun <T : Any> PagingSource<Int, T>.all(): List<T> {
        val page = load(PagingSource.LoadParams.Refresh(null, 500, false)) as PagingSource.LoadResult.Page
        return page.data
    }

    private fun film(
        id: Long,
        name: String,
        region: String?,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.MOVIE.code,
        name = name,
        searchName = Search.normalize(name),
        groupName = "Movies",
        region = region,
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

    private fun episode(
        id: Long,
        show: String,
        group: String,
        region: String?,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.SERIES.code,
        name = "$show S01 E0$id",
        searchName = Search.normalize(show),
        groupName = group,
        region = region,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = Search.normalize(show),
        showName = show,
        season = 1,
        episode = id.toInt(),
        sortOrder = id.toInt(),
    )
}
