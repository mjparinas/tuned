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
 * On Android TV the movie title in the playback controls used to take focus and open its description.
 * The remote skips it. A paused episode, and a paused film on a phone, still open details.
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
    fun `a film on a television never opens details from the title`() {
        assertFalse(titleOpensDetails(onTv = true, ContentKind.MOVIE.code, paused = true, controlsVisible = true))
        assertFalse(titleOpensDetails(onTv = true, ContentKind.MOVIE.code, paused = false, controlsVisible = true))
        assertTrue(titleOpensDetails(onTv = false, ContentKind.MOVIE.code, paused = true, controlsVisible = true))
        assertTrue(titleOpensDetails(onTv = true, ContentKind.SERIES.code, paused = true, controlsVisible = true))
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
    fun `a paused movie on a phone can still be selected`() {
        television(false)
        title.show(item(ContentKind.MOVIE))
        title.paused(paused = true, controls = true)
        assertTrue(heading().isFocusable)
        assertTrue(heading().isClickable)
    }

    @Test
    fun `a paused episode on tv can still be selected`() {
        television(true)
        title.show(item(ContentKind.SERIES, "Pilot"))
        title.paused(paused = true, controls = true)
        assertTrue(heading().isFocusable)
        assertTrue(heading().isClickable)
    }

    @Test
    fun `playing with the controls up does not select the title`() {
        television(true)
        title.show(item(ContentKind.SERIES, "Pilot"))
        title.paused(paused = false, controls = true)
        assertFalse(heading().isFocusable)
        assertFalse(heading().isClickable)
    }

    @Test
    fun `moving from an episode to a movie on tv drops the title from the remote`() {
        television(true)
        title.show(item(ContentKind.SERIES, "Pilot"))
        title.paused(paused = true, controls = true)
        assertTrue(heading().isFocusable)

        title.show(item(ContentKind.MOVIE).copy(id = 2))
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
