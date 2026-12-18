package com.tunedplayer.app.player

import android.content.pm.PackageManager
import android.graphics.Color
import android.widget.TextView
import androidx.activity.ComponentActivity
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.db.ItemEntity
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * On Android TV the film or show title in the playback controls must never take focus or open details.
 * Do not bring that back. A paused live channel, and a paused title on a phone, still can.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlayerTitleTest {
    private lateinit var activity: ComponentActivity
    private lateinit var title: PlayerTitle

    @Before
    fun setUp() {
        activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        title = PlayerTitle(activity, AppContainer(activity), { error("unused") }, { Color.WHITE })
    }

    @After
    fun phone() = television(false)

    @Test
    fun `a film or show on a television never opens details from the title`() {
        assertFalse(titleOpensDetails(onTv = true, ContentKind.MOVIE.code, paused = true, controlsVisible = true))
        assertFalse(titleOpensDetails(onTv = true, ContentKind.SERIES.code, paused = true, controlsVisible = true))
        assertFalse(titleOpensDetails(onTv = true, ContentKind.MOVIE.code, paused = false, controlsVisible = true))
        assertFalse(titleOpensDetails(onTv = true, ContentKind.SERIES.code, paused = false, controlsVisible = true))
        assertTrue(titleOpensDetails(onTv = false, ContentKind.MOVIE.code, paused = true, controlsVisible = true))
        assertTrue(titleOpensDetails(onTv = false, ContentKind.SERIES.code, paused = true, controlsVisible = true))
        assertTrue(titleOpensDetails(onTv = true, ContentKind.LIVE.code, paused = true, controlsVisible = true))
        assertFalse(titleOpensDetails(onTv = false, ContentKind.MOVIE.code, paused = false, controlsVisible = true))
    }

    @Test
    fun `a movie on tv stays plain text while the controls are up`() {
        television(true)
        title.show(item(ContentKind.MOVIE))
        title.paused(paused = false, controls = true)
        assertFalse(heading().isFocusable)
        assertFalse(heading().isClickable)

        title.paused(paused = true, controls = true)
        assertFalse(heading().isFocusable)
        assertFalse(heading().isClickable)
    }

    @Test
    fun `a show on tv stays plain text while paused`() {
        television(true)
        title.show(item(ContentKind.SERIES, "Pilot"))
        title.paused(paused = true, controls = true)
        assertFalse(heading().isFocusable)
        assertFalse(heading().isClickable)
    }

    @Test
    fun `a paused movie on a phone can still be selected`() {
        television(false)
        title.show(item(ContentKind.MOVIE))
        title.paused(paused = true, controls = true)
        assertTrue(heading().isFocusable)
        assertTrue(heading().isClickable)
    }

    @Test
    fun `a paused episode on a phone can still be selected`() {
        television(false)
        title.show(item(ContentKind.SERIES, "Pilot"))
        title.paused(paused = true, controls = true)
        assertTrue(heading().isFocusable)
        assertTrue(heading().isClickable)
    }

    @Test
    fun `playing with the controls up does not select the title`() {
        television(true)
        title.show(item(ContentKind.LIVE))
        title.paused(paused = false, controls = true)
        assertFalse(heading().isFocusable)
        assertFalse(heading().isClickable)
    }

    @Test
    fun `moving from a live channel to a show on tv drops the title from the remote`() {
        television(true)
        title.show(item(ContentKind.LIVE))
        title.paused(paused = true, controls = true)
        assertTrue(heading().isFocusable)

        title.show(item(ContentKind.SERIES, "Pilot").copy(id = 2))
        assertFalse(heading().isFocusable)
        assertFalse(heading().isClickable)
    }

    private fun heading(): TextView = title.view.getChildAt(0) as TextView

    private fun television(on: Boolean) {
        shadowOf(activity.packageManager).setSystemFeature(PackageManager.FEATURE_LEANBACK, on)
    }

    private fun item(
        kind: ContentKind,
        name: String = "Glass Harbour",
    ) = ItemEntity(
        id = 1,
        kind = kind.code,
        name = name,
        searchName = name.lowercase(),
        groupName = "Films",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/1",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = 1,
    )
}
