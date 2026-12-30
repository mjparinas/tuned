package com.tunedplayer.app.player

import android.app.Activity
import android.graphics.Color
import android.view.View
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.Player
import androidx.media3.common.TrackGroup
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.CaptionStyle
import com.tunedplayer.app.data.db.ItemEntity
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(UnstableApi::class)
@kotlin.OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlaybackExtrasTest {
    private lateinit var activity: Activity
    private lateinit var exo: ExoPlayer
    private lateinit var player: SamplePlayer

    @Before
    fun setUp() {
        activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        exo = ExoPlayer.Builder(activity).build()
        player = SamplePlayer(exo)
    }

    @After
    fun tearDown() = exo.release()

    @Test
    fun lateEpisodeActionPlaysTheNextEpisodeOnlyWhenOffered() {
        var hasNext = true
        val next = NextEpisode(activity, { player }, { hasNext }, { Color.WHITE })
        next.update(true)
        assertEquals(View.GONE, next.button.visibility)

        player.position = player.duration - 89_000
        next.update(false)
        assertEquals(View.GONE, next.button.visibility)
        next.update(true)
        assertEquals(View.VISIBLE, next.button.visibility)
        assertTrue(next.button.performClick())
        assertEquals(1, player.advances)
        assertTrue(player.played)

        hasNext = false
        next.update(true)
        assertEquals(View.GONE, next.button.visibility)
    }

    @Test
    fun replayRestoresOnlyCaptionsAtTheOriginalPosition() = runTest {
        player.trackSelectionParameters =
            player.trackSelectionParameters
                .buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .build()
        player.tracks = Tracks(listOf(textGroup("episode-one", "en")))
        val replay = ReplayCaptions(backgroundScope, player) { true }
        replay.beforeRewind()
        assertTrue(replay.active)
        assertFalse(player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT).disabled)

        player.position -= 10_000
        player.trackSelectionParameters =
            player.trackSelectionParameters
                .buildUpon()
                .setPreferredAudioLanguage("fr")
                .build()
        advanceTimeBy(250)
        assertTrue(replay.active)

        player.position += 10_000
        advanceTimeBy(250)
        assertFalse(replay.active)
        assertTrue(player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT).disabled)
        assertTrue(
            player.trackSelectionParameters
                .selection(C.TRACK_TYPE_TEXT)
                .overrides
                .isEmpty(),
        )
        assertEquals("fr", player.trackSelectionParameters.preferredAudioLanguages.firstOrNull())
    }

    @Test
    fun manualCaptionsTakePrecedenceOverReplay() = runTest {
        player.tracks = Tracks(listOf(textGroup("episode-one", "en"), textGroup("episode-one-fr", "fr")))
        val replay = ReplayCaptions(backgroundScope, player) { true }
        replay.beforeRewind()
        val french =
            player.tracks
                .playable(C.TRACK_TYPE_TEXT)
                .last()
                .selection
        replay.manualSelection()
        player.trackSelectionParameters =
            player.trackSelectionParameters
                .buildUpon()
                .setOverrideForType(french)
                .build()
        advanceTimeBy(250)

        assertFalse(replay.active)
        assertEquals(listOf(french), player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT).overrides)
    }

    @Test
    fun findsCompatibleAudioInANewGroupAndFallsBackWhenMissing() {
        val old = audioGroup("episode-one", "fr", 6)
        val preference = requireNotNull(SavedPlaybackTrack.of(old.getTrackFormat(0)))
        val stereo = audioGroup("episode-two-stereo", "fr", 2)
        val surround = audioGroup("episode-two-surround", "fr", 6)
        val commentary = audioGroup("episode-two-commentary", "fr", 6, C.ROLE_FLAG_COMMENTARY)
        val tracks = Tracks(listOf(stereo, surround, commentary))

        assertEquals(surround.mediaTrackGroup, preference.match(tracks, C.TRACK_TYPE_AUDIO)?.selection?.mediaTrackGroup)
        assertEquals(stereo.mediaTrackGroup, preference.match(Tracks(listOf(stereo)), C.TRACK_TYPE_AUDIO)?.selection?.mediaTrackGroup)
        assertNull(preference.match(Tracks(listOf(commentary)), C.TRACK_TYPE_AUDIO))
        assertNull(preference.match(sampleAudioTracks("en"), C.TRACK_TYPE_AUDIO))
    }

    @Test
    fun rememberedOpenSubtitlesPrefersTheSidecarOverAnInStreamTrack() {
        val inStream =
            group(
                "stream-en",
                Format
                    .Builder()
                    .setSampleMimeType(MimeTypes.APPLICATION_SUBRIP)
                    .setLanguage("en")
                    .build(),
            )
        val sidecar =
            group(
                "open-en",
                Format
                    .Builder()
                    .setId(OPEN_SUBTITLES_TRACK_ID)
                    .setSampleMimeType(MimeTypes.APPLICATION_SUBRIP)
                    .setLanguage("en")
                    .build(),
            )
        val saved =
            SavedPlaybackTrack(
                language = "en",
                mime = MimeTypes.APPLICATION_SUBRIP,
                id = OPEN_SUBTITLES_TRACK_ID,
            )
        assertEquals(
            sidecar.mediaTrackGroup,
            saved.match(Tracks(listOf(inStream, sidecar)), C.TRACK_TYPE_TEXT)?.selection?.mediaTrackGroup,
        )
    }

    @Test
    fun carriesManualEpisodeChoicesWithoutReusingTrackIds() = runTest {
        val memory =
            PlaybackTrackMemory(
                activity,
                backgroundScope,
                backgroundScope,
                player,
                { "8|harbour" },
                { CaptionStyle(enabled = true) },
                { false },
            )
        val french = audioGroup("first-audio", "fr", 2)
        memory.itemChanged()
        memory.save(C.TRACK_TYPE_AUDIO, SavedPlaybackTrack.of(french.getTrackFormat(0)))
        memory.save(C.TRACK_TYPE_TEXT, SavedPlaybackTrack(off = true))

        val nextAudio = audioGroup("second-audio", "fr", 2)
        player.episodeId = "episode-two"
        player.tracks = Tracks(listOf(nextAudio, textGroup("second-subtitles", "en")))
        memory.itemChanged()
        memory.restore()
        assertEquals(
            nextAudio.mediaTrackGroup,
            player.trackSelectionParameters
                .selection(C.TRACK_TYPE_AUDIO)
                .overrides
                .single()
                .mediaTrackGroup,
        )
        assertTrue(player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT).disabled)

        player.episodeId = "episode-three"
        player.tracks = sampleAudioTracks("en")
        memory.itemChanged()
        memory.restore()
        assertTrue(
            player.trackSelectionParameters
                .selection(C.TRACK_TYPE_AUDIO)
                .overrides
                .isEmpty(),
        )
    }

    @Test
    fun filmAndShowKeysStayApartAndLiveHasNone() {
        assertEquals("4|harbour", playbackTrackMemoryKey(episode(12, "harbour"), 4))
        assertEquals("4|movie|9", playbackTrackMemoryKey(film(9), 4))
        assertNull(playbackTrackMemoryKey(channel(1), 4))
    }

    @Test
    fun rememberedFilmCaptionAppliesWhenSettingsHaveThemOff() = runTest {
        val french = textGroup("film-fr", "fr")
        player.episodeId = "film"
        player.tracks = Tracks(listOf(french, textGroup("film-en", "en")))
        player.trackSelectionParameters =
            player.trackSelectionParameters
                .buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .build()
        val memory =
            PlaybackTrackMemory(
                activity,
                backgroundScope,
                backgroundScope,
                player,
                { "4|movie|9" },
                { CaptionStyle(enabled = false) },
                { false },
            )
        memory.itemChanged()
        memory.save(C.TRACK_TYPE_TEXT, SavedPlaybackTrack.of(french.getTrackFormat(0)))
        // A new play starts from Settings (captions off). Clearing the item lets restore run as it does on reopen.
        player.episodeId = "film-again"
        player.trackSelectionParameters =
            player.trackSelectionParameters
                .buildUpon()
                .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .build()
        memory.itemChanged()
        memory.restore()
        assertFalse(player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT).disabled)
        assertEquals(
            french.mediaTrackGroup,
            player.trackSelectionParameters
                .selection(C.TRACK_TYPE_TEXT)
                .overrides
                .single()
                .mediaTrackGroup,
        )
    }

    private fun episode(
        id: Long,
        showKey: String,
    ) = ItemEntity(
        id = id,
        kind = 2,
        name = "Show S01E01",
        searchName = Search.normalize("Show S01E01"),
        groupName = "Shows",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/ep/$id.mkv",
        tvgId = null,
        showKey = showKey,
        showName = "Show",
        season = 1,
        episode = 1,
        sortOrder = id.toInt(),
    )

    private fun film(id: Long) = ItemEntity(
        id = id,
        kind = 1,
        name = "A Film",
        searchName = Search.normalize("A Film"),
        groupName = "Movies",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/film/$id.mkv",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )

    private fun channel(id: Long) = ItemEntity(
        id = id,
        kind = 0,
        name = "News",
        searchName = Search.normalize("News"),
        groupName = "News",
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

    private class SamplePlayer(
        private val exo: ExoPlayer,
    ) : ExoPlayer by exo {
        var position = 20_000L
        var tracks: Tracks = Tracks.EMPTY
        var episodeId = "episode-one"
        var advances = 0
        var played = false

        override fun getCurrentPosition() = position

        override fun getDuration() = 1_200_000L

        override fun getPlaybackState() = Player.STATE_READY

        override fun isCurrentMediaItemSeekable() = true

        override fun getCurrentMediaItem(): MediaItem = MediaItem.Builder().setMediaId(episodeId).build()

        override fun getCurrentTracks() = tracks

        override fun seekToNextMediaItem() {
            advances++
        }

        override fun play() {
            played = true
        }
    }

    private fun textGroup(
        id: String,
        language: String,
    ): Tracks.Group = group(
        id,
        Format
            .Builder()
            .setSampleMimeType(MimeTypes.TEXT_VTT)
            .setLanguage(language)
            .build(),
    )

    private fun audioGroup(
        id: String,
        language: String,
        channels: Int,
        roles: Int = 0,
    ): Tracks.Group = group(
        id,
        Format
            .Builder()
            .setSampleMimeType(MimeTypes.AUDIO_AAC)
            .setLanguage(language)
            .setChannelCount(channels)
            .setRoleFlags(roles)
            .build(),
    )

    private fun group(
        id: String,
        format: Format,
    ) = Tracks.Group(TrackGroup(id, format), false, intArrayOf(C.FORMAT_HANDLED), booleanArrayOf(false))
}
