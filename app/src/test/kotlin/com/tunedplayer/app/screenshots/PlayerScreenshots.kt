package com.tunedplayer.app.screenshots

import android.graphics.Color
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.compose.ui.platform.ComposeView
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.SleepTimer
import com.tunedplayer.app.data.Accent
import com.tunedplayer.app.data.CastMember
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.player.CastingScreen
import com.tunedplayer.app.player.ChannelZap
import com.tunedplayer.app.player.InfoPills
import com.tunedplayer.app.player.JumpToLive
import com.tunedplayer.app.player.NextEpisode
import com.tunedplayer.app.player.PlaybackButtons
import com.tunedplayer.app.player.PlayerDetailsContent
import com.tunedplayer.app.player.PlayerDetailsDialog
import com.tunedplayer.app.player.SleepTimerDialog
import com.tunedplayer.app.player.SleepTimerDialogState
import com.tunedplayer.app.player.StatusNote
import com.tunedplayer.app.player.StreamInfo
import com.tunedplayer.app.player.TvControls
import com.tunedplayer.app.player.TvState
import com.tunedplayer.app.player.ViewPlayer
import com.tunedplayer.app.player.addSkipButton
import com.tunedplayer.app.player.backButton
import com.tunedplayer.app.player.placeBesideCaptions
import com.tunedplayer.app.player.placePlaybackAction
import com.tunedplayer.app.player.playerClock
import com.tunedplayer.app.player.sampleAudioTracks
import com.tunedplayer.app.player.setSkipVisible
import com.tunedplayer.app.player.skipButton
import com.tunedplayer.app.player.subtitleText
import com.tunedplayer.app.player.tintScrubber
import com.tunedplayer.app.player.titleText
import com.tunedplayer.app.player.updateSubtitleTiming
import com.tunedplayer.app.player.usable
import com.tunedplayer.app.ui.theme.TunedTheme
import com.tunedplayer.app.ui.theme.playerAccent
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The player's controls while casting (docs/decisions/player.md): the player screen is an activity around Media3, not
 * a route, so these build its views the way `PlayerActivity` does and give the controls a stand-in TV. Everything on
 * the controls (time, seek bar, play and pause, CC, greyed-out buttons) is Media3's own control view reading the
 * app's [ViewPlayer], as in the app.
 */
@RunWith(RobolectricTestRunner::class)
@OptIn(ExperimentalRoborazziApi::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = PHONE_SIDEWAYS)
class PlayerScreenshots {
    private val multitrackEpisode =
        TvState(
            positionMs = 14 * MINUTE + 5_000,
            durationMs = 41 * MINUTE + 30_000,
            playWhenReady = true,
            playbackState = Player.STATE_READY,
            seekable = true,
            subtitle = TvState.Subtitle("en", on = true),
        )

    @Test
    fun castingPlaying() = shot(
        "player-casting",
        TvState(
            positionMs = 7 * MINUTE + 12_000,
            durationMs = 22 * MINUTE + 41_000,
            playWhenReady = true,
            playbackState = Player.STATE_READY,
            seekable = true,
            subtitle = TvState.Subtitle("en", on = true),
        ),
        note = null,
        busy = false,
        casting = true,
    )

    /** A live channel the TV is still loading: the only time the casting screen shows a spinner, besides connecting. */
    @Test
    fun castingLoading() = shot(
        "player-casting-loading",
        TvState(playbackState = Player.STATE_BUFFERING),
        note = null,
        busy = false,
        casting = true,
    )

    /** A DLNA TV says nothing back about its volume, so there is no slider; paused here. */
    @Test
    fun castingPausedDlna() = shot(
        "player-casting-paused",
        TvState(playWhenReady = false, playbackState = Player.STATE_READY),
        note = null,
        busy = false,
        casting = true,
        volume = null,
    )

    /** The seek bar in the accent, the fit and lock buttons and time of day at the top right, the stream's pills under the title. */
    @Test
    fun controlsAtAGlance() = shot(
        "player-controls",
        TvState(
            positionMs = 14 * MINUTE + 5_000,
            durationMs = 41 * MINUTE + 30_000,
            playWhenReady = true,
            playbackState = Player.STATE_READY,
            seekable = true,
        ),
        note = null,
        busy = false,
        glance = StreamInfo.pills(1920, 1080, 23.976f, "audio/mp4a-latm", 2),
    )

    /** Subtitles off on the phone: the subtitle timing button beside CC is greyed out (Melvin, 2026-11-20). */
    @Test
    fun subtitlesOff() = shot(
        "player-subtitles-off",
        TvState(
            positionMs = 14 * MINUTE + 5_000,
            durationMs = 41 * MINUTE + 30_000,
            playWhenReady = true,
            playbackState = Player.STATE_READY,
            seekable = true,
            subtitle = TvState.Subtitle("en", on = false),
        ),
        note = null,
        busy = false,
        captionsOn = false,
    )

    /** Films and episodes with more than one sound track: the audio button beside CC is usable (Melvin, 2026-11-29). */
    @Test
    fun audioPicker() = shot(
        "player-audio",
        multitrackEpisode,
        note = null,
        busy = false,
        audioUsable = true,
    )

    @Test
    @Config(qualifiers = "w960dp-h540dp-land-xhdpi")
    fun tvAudioAndSpeed() = shot(
        "player-tv-audio-and-speed",
        multitrackEpisode,
        note = null,
        busy = false,
        audioUsable = true,
        tvDevice = true,
    )

    @Test
    fun nextEpisode() = shot(
        "player-next-episode",
        multitrackEpisode.copy(positionMs = multitrackEpisode.durationMs - MINUTE),
        note = null,
        busy = false,
        audioUsable = true,
        nextEpisode = true,
    )

    @Test
    fun goLive() = shot(
        "player-go-live",
        TvState(positionMs = 3 * MINUTE, durationMs = 5 * MINUTE, playbackState = Player.STATE_READY, seekable = true),
        note = null,
        busy = false,
        behindLive = true,
    )

    @Test
    fun pausedDetails() = shot(
        "player-paused-details",
        multitrackEpisode.copy(playWhenReady = false),
        note = null,
        busy = false,
        details =
            PlayerDetailsContent(
                "The Lighthouse Keeper",
                "A storm cuts Harbour Town off from the mainland just as Maya finds a light burning in the old lighthouse.",
                listOf(CastMember("Isa Morgan", "Maya", null), CastMember("Ari Clarke", "Rowan", null)),
            ),
    )

    @Test
    fun castingStarting() = shot("player-casting-starting", TvState(), note = "Starting on SHIELD…", busy = true, casting = true)

    /** The TV refused the format: short words with Try again and Stop casting (cast / room-takeover calm). */
    @Test
    fun castingFailed() = shot(
        "player-casting-failed",
        TvState(playbackState = Player.STATE_IDLE),
        note = "SHIELD can't play this format.",
        busy = false,
        casting = true,
        recovery = true,
    )

    private fun shot(
        name: String,
        state: TvState,
        note: String?,
        busy: Boolean,
        glance: StreamInfo.Pills? = null,
        captionsOn: Boolean = true,
        audioUsable: Boolean = false,
        casting: Boolean = false,
        volume: Float? = 0.6f,
        tvDevice: Boolean = false,
        nextEpisode: Boolean = false,
        behindLive: Boolean = false,
        details: PlayerDetailsContent? = null,
        recovery: Boolean = false,
    ) {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val exo = ExoPlayer.Builder(activity).build().also(::loadSampleQueue)
        val tv = standInTv(state)
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.BLACK) }
        val tracks = if (audioUsable) sampleAudioTracks() else Tracks.EMPTY
        val shown = ViewPlayer(exo, { tv }, {}, { false })
        val playerView =
            (activity.layoutInflater.inflate(R.layout.tuned_player_view, root, false) as PlayerView).apply {
                setBackgroundColor(Color.BLACK)
                setShowSubtitleButton(true)
                setShowNextButton(true)
                setShowPreviousButton(true)
                player = if (casting) shown else samplePhonePlayer(shown, tracks)
            }
        val accent = playerAccent(activity, Accent.VIOLET, dynamicColour = false)
        tintScrubber(playerView, accent)
        placeBesideCaptions(
            playerView,
            captionButtons(activity, showing = captionsOn && state.subtitle?.on == true, casting = casting, search = !behindLive),
        )
        val density = activity.resources.displayMetrics.density
        val overlay = topBar(activity, density, glance, casting, tvDevice, behindLive)
        // Notes over the video are for the phone's own player; while casting they go on the casting screen.
        val status = StatusNote(activity).apply { if (!casting) note?.let { show(it, busy) } }
        root.apply {
            addView(playerView)
            addView(
                overlay,
                FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP),
            )
            addView(
                status,
                FrameLayout
                    .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
                    .apply { bottomMargin = (STATUS_RAISE_DP * density).toInt() },
            )
        }
        addContextActions(root, playerView, accent, nextEpisode, behindLive)
        if (details != null) {
            val dialog =
                ComposeView(activity).apply {
                    setContent { TunedTheme(ThemeMode.DARK) { PlayerDetailsDialog(details) {} } }
                }
            root.addView(dialog, FrameLayout.LayoutParams(0, 0))
        }
        if (casting) {
            castOnto(
                root,
                playerView,
                CastingScreen.Look("SHIELD", null, state.takeIf { note == null }, volume),
                note,
                busy,
                recovery,
            )
        }
        activity.setContentView(root)
        playerView.showController()
        shown.tvChanged()
        PlaybackButtons(playerView).update(tracks, live = behindLive || (casting && !state.seekable), casting = casting)
        shadowOf(Looper.getMainLooper()).idle()
        if (details != null) captureScreenRoboImage("$name.png") else root.captureRoboImage("$name.png")
        exo.release()
    }

    private fun loadSampleQueue(exo: ExoPlayer) {
        exo.setMediaItems(
            listOf(1L, 2L, 3L).map { id ->
                MediaItem
                    .Builder()
                    .setMediaId("$id")
                    .setUri("http://tv.invalid/$id.mp4")
                    .build()
            },
            1,
            0,
        )
    }

    /** The controls read this stand-in TV in every shot, for times and seek bars without a stream. */
    private fun standInTv(state: TvState): TvControls = object : TvControls {
        override val casting = true

        override fun state() = state

        override fun play() = Unit

        override fun pause() = Unit

        override fun seekTo(positionMs: Long) = Unit

        override fun showSubtitles(on: Boolean) = Unit
    }

    /** Sample playback uses the stand-in for timing, with the commands of a local player. */
    private fun samplePhonePlayer(
        shown: ViewPlayer,
        tracks: Tracks,
    ): Player = object : ForwardingPlayer(shown) {
        override fun getCurrentTracks() = Tracks(tracks.groups + super.getCurrentTracks().groups)

        override fun getAvailableCommands(): Player.Commands = super
            .getAvailableCommands()
            .buildUpon()
            .add(Player.COMMAND_SET_SPEED_AND_PITCH)
            .build()

        override fun isCommandAvailable(command: Int) = availableCommands.contains(command)
    }

    private fun addContextActions(
        root: FrameLayout,
        playerView: PlayerView,
        accent: Int,
        nextEpisode: Boolean,
        behindLive: Boolean,
    ) {
        if (nextEpisode) {
            val action = NextEpisode(root.context, { playerView.player }, { true }, { accent })
            root.placePlaybackAction(action.button)
            action.update(controls = true)
            playerView.findViewById<View>(androidx.media3.ui.R.id.exo_next).visibility = View.INVISIBLE
        }
        if (behindLive) {
            val action = JumpToLive(root.context, { true }, {}, { accent })
            root.placePlaybackAction(action.button)
            action.update(controls = true)
        }
    }

    /** Title, episode line, optional pills, and the top-row fit/lock/clock buttons. */
    private fun topBar(
        activity: ComponentActivity,
        density: Float,
        glance: StreamInfo.Pills?,
        casting: Boolean,
        tvDevice: Boolean,
        live: Boolean,
    ): LinearLayout {
        val titles =
            LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                addView(titleText(activity).apply { text = if (live) "Harbour News" else "The Lighthouse Keeper" })
                addView(subtitleText(activity).apply { text = if (live) "Now · Evening Report" else "Harbour Town · S2 E4" })
                if (glance != null) {
                    val pills = InfoPills(activity, { null }, { false }).apply { show(glance) }
                    addView(pills.view, LinearLayout.LayoutParams(WRAP, WRAP).apply { topMargin = (6 * density).toInt() })
                }
            }
        return LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundResource(R.drawable.player_top_scrim)
            val pad = (24 * density).toInt()
            setPadding(pad / 2, pad / 2, pad, pad * 2)
            gravity = Gravity.CENTER_VERTICAL
            addView(backButton(activity) {})
            addView(titles, LinearLayout.LayoutParams(0, WRAP, 1f))
            // The top row's own buttons (PlayerTools), with no three-dot menu: fit greyed out while the TV plays.
            addView(toolButton(activity, R.drawable.ic_player_fit, R.string.player_fit).apply { usable(!casting) })
            if (!tvDevice) addView(toolButton(activity, R.drawable.ic_player_lock, R.string.player_lock))
            addView(playerClock(activity))
        }
    }

    /**
     * The channel card the moment a live channel is flipped to (Melvin, 2026-11-28: faster zapping): number and name at
     * once, over the last picture, before the new stream has started. The logo sits at its left when the channel has one.
     */
    @Test
    fun channelCard() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val channel =
            ItemEntity(
                id = 7,
                kind = ContentKind.LIVE.code,
                name = "CA| Harbour News HD",
                searchName = "harbour news hd",
                groupName = "CA| NEWS",
                region = "CA",
                adult = false,
                logo = null,
                url = "http://tv.invalid/7.ts",
                tvgId = null,
                showKey = null,
                showName = null,
                season = null,
                episode = null,
                sortOrder = 7,
                number = 7,
            )
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(24, 32, 44)) }
        val zap = ChannelZap(activity, { listOf(channel) }, casting = { false })
        zap.attach(root)
        activity.setContentView(root)
        zap.listener.onMediaItemTransition(MediaItem.Builder().setMediaId("7").build(), Player.MEDIA_ITEM_TRANSITION_REASON_SEEK)
        shadowOf(Looper.getMainLooper()).idle()
        root.captureRoboImage("player-channel-card.png")
    }

    /**
     * The channel card with the guide (delight audit, 2026-12-05): what's on with a bar for how far through it is, and
     * what's next and when, under the channel's number and name.
     */
    @Test
    fun channelCardWithGuide() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val channel =
            ItemEntity(
                id = 7,
                kind = ContentKind.LIVE.code,
                name = "CA| Harbour News HD",
                searchName = "harbour news hd",
                groupName = "CA| NEWS",
                region = "CA",
                adult = false,
                logo = null,
                url = "http://tv.invalid/7.ts",
                tvgId = null,
                showKey = null,
                showName = null,
                season = null,
                episode = null,
                sortOrder = 7,
                number = 7,
            )
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(24, 32, 44)) }
        val zap = ChannelZap(activity, { listOf(channel) }, casting = { false })
        zap.attach(root)
        activity.setContentView(root)
        zap.listener.onMediaItemTransition(MediaItem.Builder().setMediaId("7").build(), Player.MEDIA_ITEM_TRANSITION_REASON_SEEK)
        val start = 1_764_979_200_000L // a sample evening; the times read in the test JVM's zone
        val hour = 3_600_000L

        fun programme(
            from: Long,
            title: String,
        ) = ProgrammeEntity(channelId = "harbour", start = from, stop = from + hour, title = title, description = null)
        zap.showGuide(
            listOf(programme(start, "Evening Report"), programme(start + hour, "The Late Desk")),
            at = start + hour * 2 / 3,
        )
        shadowOf(Looper.getMainLooper()).idle()
        root.captureRoboImage("player-channel-card-guide.png")
    }

    /**
     * Skip credits (Melvin, 2026-12-05): the button at the bottom right during an episode's credits, over the picture
     * with the controls hidden, where Skip intro sits near the start.
     */
    @Test
    fun skipCredits() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(24, 32, 44)) }
        val button = skipButton(activity, R.string.skip_credits, { Color.rgb(124, 77, 255) }) {}
        root.addSkipButton(button)
        // Auto-selected: the remote lands on it when it appears (accent ring).
        button.setSkipVisible(true)
        activity.setContentView(root)
        shadowOf(Looper.getMainLooper()).idle()
        root.captureRoboImage("player-skip-credits.png")
    }

    /**
     * Skip recap (Melvin, 2026-12-13): the button at the bottom right after the intro window, over the picture with the
     * controls hidden, where Skip intro and Skip credits also sit.
     */
    @Test
    fun skipRecap() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(24, 32, 44)) }
        val button = skipButton(activity, R.string.skip_recap, { Color.rgb(124, 77, 255) }) {}
        root.addSkipButton(button)
        // Auto-selected: the remote lands on it when it appears (accent ring).
        button.setSkipVisible(true)
        activity.setContentView(root)
        shadowOf(Looper.getMainLooper()).idle()
        root.captureRoboImage("player-skip-recap.png")
    }

    /** The sleep timer picker with a running timer: shows time left, +15 min, Turn off, End of programme and presets. */
    @Test
    fun sleepTimerDialog() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(24, 32, 44)) }
        val now = 1_700_000_000_000L
        root.addView(
            ComposeView(activity).apply {
                setContent {
                    TunedTheme(ThemeMode.DARK, dynamicColour = false, pureBlack = false, accent = Accent.VIOLET) {
                        SleepTimerDialog(
                            ui =
                                SleepTimerDialogState(
                                    state = SleepTimer.State.At(now + 15 * MINUTE),
                                    nowMs = now,
                                    isEpisode = false,
                                    showEndOfItem = false,
                                    programmeEndMs = now + 28 * MINUTE,
                                    programmeEndLabel = "10:30 PM",
                                ),
                            onPickMinutes = {},
                            onPickEndOfProgramme = {},
                            onPickEndOfItem = {},
                            onExtend = {},
                            onTurnOff = {},
                            onDismiss = {},
                        )
                    }
                }
            },
        )
        activity.setContentView(root)
        shadowOf(Looper.getMainLooper()).idle()
        captureScreenRoboImage("player-sleep-timer.png")
    }

    /** The casting screen over [playerView], as `PlayerActivity` shows it while a TV plays. */
    private fun castOnto(
        root: FrameLayout,
        playerView: PlayerView,
        look: CastingScreen.Look,
        note: String?,
        busy: Boolean,
        recovery: Boolean = false,
    ) {
        val screen = CastingScreen(root.context, { null }) { 0 }
        screen.attach(root, playerView)
        screen.tint(playerAccent(root.context, Accent.VIOLET, dynamicColour = false))
        screen.update(look)
        screen.note(note, busy, offerRecovery = recovery)
    }

    /**
     * Subtitle search and timing beside Media3's audio and CC buttons. Timing is hidden with captions off and
     * disabled while casting.
     */
    private fun captionButtons(
        activity: ComponentActivity,
        showing: Boolean,
        casting: Boolean,
        search: Boolean,
    ) = buildList {
        if (search) add(toolButton(activity, R.drawable.ic_player_subtitle_search, R.string.subtitle_search))
        add(
            toolButton(activity, R.drawable.ic_player_subtitle_timing, R.string.subtitle_timing).apply {
                updateSubtitleTiming(showing, casting)
            },
        )
    }

    private fun toolButton(
        activity: ComponentActivity,
        icon: Int,
        label: Int,
    ) = ImageButton(activity).apply {
        setImageResource(icon)
        contentDescription = activity.getString(label)
        setBackgroundColor(Color.TRANSPARENT)
    }

    private companion object {
        const val MINUTE = 60_000L
        const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT

        /** The same as PlayerActivity's: the note sits this far above the centre. */
        const val STATUS_RAISE_DP = 72
    }
}

/** A typical phone held sideways, as for watching: 891 by 411 dp at 3x. */
const val PHONE_SIDEWAYS = "w891dp-h411dp-land-xxhdpi"
