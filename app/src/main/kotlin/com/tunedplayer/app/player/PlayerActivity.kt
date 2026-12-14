package com.tunedplayer.app.player

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.Toast
import androidx.annotation.OptIn
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.ServerFlags
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.premium.Premium
import com.tunedplayer.app.ui.theme.playerAccent
import com.tunedplayer.app.work.TvHome
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Full-screen playback. Nothing on screen but the video until a tap shows the standard Media3 controls: play and
 * pause, seek, previous and next (the next channel in the category, or the next episode), and direct buttons for
 * captions, audio tracks and on-demand playback speed. PlayerView is Media3's own tested playback surface.
 */
@OptIn(UnstableApi::class)
class PlayerActivity : FragmentActivity() {
    private var player: ExoPlayer? = null
    private val session =
        PlayerSession(
            context = this,
            enabled = { settings.mediaButtons },
            background = { settings.backgroundPlay },
            sessionActivity = {
                // Back to this player as it is: the same request, which the single-task player doesn't restart.
                PendingIntent.getActivity(this, 0, Intent(intent), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            },
        )

    /** Leaving the app or locking the screen keeps the sound playing; see [BackgroundPlay]. */
    private val background by lazy {
        BackgroundPlay(this, lifecycleScope, { settings.backgroundPlay }, { player }, { cast?.casting == true })
    }
    private lateinit var playerView: PlayerView
    private lateinit var overlay: LinearLayout
    private var settings = AppSettings()
    private var queue: List<ItemEntity> = emptyList()

    /** Headers the playlist asks for, by stream host; read by the player's network requests on their own threads. */
    private val streamHeaders = ConcurrentHashMap<String, Map<String, String>>()
    private var progressJob: Job? = null
    private var siblingsJob: Job? = null
    private var liveRetries = 0
    private var gestures: PlayerGestures? = null
    private val skipIntro by lazy {
        SkipIntro(
            activity = this,
            player = { player?.takeIf { cast?.casting != true } },
            current = {
                player
                    ?.currentMediaItem
                    ?.mediaId
                    ?.toLongOrNull()
                    ?.let { id -> queue.firstOrNull { it.id == id } }
            },
            settings = { settings },
        )
    }
    private val levelBars by lazy { LevelBars(this) }

    /** Mid-playback stall: pause-to-buffer + bottom bar; see [StallBuffer]. */
    private val stallBuffer by lazy {
        StallBuffer(
            activity = this,
            player = { player },
            playerView = { playerView },
            buffer = { settings.buffer },
            accent = { playerAccent(this, settings.accent, settings.dynamicColour) },
            casting = { cast?.casting == true },
            holdOpen = { autoTune?.searching == true || backups.searching },
        )
    }

    /** Picture size, frame rate and sound under the title; see [InfoPills]. */
    private val pills by lazy { InfoPills(this, { player }, { cast?.casting == true }) }
    private lateinit var tools: PlayerTools
    private var cast: CastControl? = null

    /** The phone's screen while a TV plays: a remote, not the stale frame; see [CastingScreen]. */
    private val castScreen by lazy { CastingScreen(this, { cast }) { AccessibleControls.timeoutMs(this, settings.controlsTimeoutMs) } }

    /** Saved copies in the queue, by item id: played from the device here, and served from the phone when casting. */
    private var savedFiles: Map<Long, File> = emptyMap()
    private val subtitleTiming = SubtitleTiming()
    private val progress by lazy { PlaybackProgress(container) }
    private val playUsage by lazy { PlayUsage(container.usage) }
    private val subtitleSearch by lazy {
        SubtitleSearch(this, container.subtitles, { player }, { queue }, { settings }, { cast?.casting == true }, loading::flash) {
            (playerView.player as? ViewPlayer)?.rememberSubtitle(it)
        }
    }
    private val reconnect by lazy {
        ReconnectWhenOnline(this) {
            lifecycleScope.launchSafely("Player") {
                val p = player ?: return@launchSafely
                if (cast?.casting != true && (p.playerError != null || p.playbackState == Player.STATE_IDLE)) {
                    liveRetries = 0
                    loading.show(getString(R.string.player_reconnecting), busy = true)
                    p.prepare()
                }
            }
        }
    }
    private var autoTune: AutoTune? = null
    private val tuneNext by lazy {
        TuneNext(
            activity = this,
            hasNext = { autoTune != null && player?.hasNextMediaItem() == true },
            onNext = { player?.seekToNextMediaItem() },
        )
    }
    private val tuneSave by lazy {
        TuneSave(this, container, { settings }) {
            player
                ?.currentMediaItem
                ?.mediaId
                ?.toLongOrNull()
                ?.let { id -> queue.firstOrNull { it.id == id } }
        }
    }

    /** The current channel has drawn a picture since it started (a channel that never did gets one retry, not five). */
    private var pictured = false

    /** Backup copies and hiding channels that won't play; see [Backups]. */
    private val backups by lazy {
        Backups(
            context = this,
            scope = lifecycleScope,
            container = container,
            hooks =
                Backups.Hooks(
                    settings = { settings },
                    queue = { queue },
                    setQueue = { queue = it },
                    mediaItem = { it.toMediaItem(null, streamHeaders) },
                    showing = ::updateOverlay,
                    status = { text -> if (text == null) statusView.visibility = View.GONE else loading.show(text, busy = true) },
                    flash = loading::flash,
                    casting = { cast?.casting == true },
                ),
        )
    }

    /** The HQ button's copies of the live channel in other picture qualities; see [QualityCopies]. */
    private val qualityCopies: QualityCopies by lazy {
        QualityCopies(
            scope = lifecycleScope,
            tune = container.tune,
            hooks =
                QualityCopies.Hooks(
                    casting = { cast?.casting == true },
                    switchTo = { id ->
                        player?.let { backups.swapTo(it, id) }
                        backups.onChannelChanged(id)
                        qualityCopies.onChannel(id)
                    },
                    changed = { if (::tools.isInitialized) tools.refreshQuality() },
                ),
        )
    }

    /** Typing a channel number and flipping back; see [ChannelDial]. */
    private val dial by lazy {
        ChannelDial(
            scope = lifecycleScope,
            hooks =
                ChannelDial.Hooks(
                    find = { n ->
                        container.db
                            .channelNumbers()
                            .liveByNumber(n)
                            ?.takeIf { settings.mayPlay(it) }
                    },
                    get = { id ->
                        container.db
                            .items()
                            .get(id)
                            ?.takeIf { settings.mayPlay(it) }
                    },
                    jump = { item ->
                        val exo = player
                        val index = queue.indexOfFirst { it.id == item.id }
                        if (exo != null && index >= 0) {
                            exo.seekTo(index, C.TIME_UNSET)
                        } else if (exo != null) {
                            // Another group: its channels become next and previous. The same player, so one stream.
                            siblingsJob?.cancel()
                            queue = playerSiblings(container.db, settings, item)
                            val at = queue.indexOfFirst { it.id == item.id }.coerceAtLeast(0)
                            exo.setMediaItems(queue.map { it.toMediaItem(null, streamHeaders) }, at, C.TIME_UNSET)
                            exo.prepare()
                            exo.playWhenReady = true
                            playerView.setShowNextButton(queue.size > 1)
                            playerView.setShowPreviousButton(queue.size > 1)
                        }
                    },
                    say = loading::flash,
                    noSuchChannel = { n -> getString(R.string.player_no_channel_number, n) },
                ),
        )
    }
    private lateinit var statusView: StatusNote
    private val audioCheck by lazy {
        AudioCheck { codec -> Toast.makeText(this, getString(R.string.player_no_sound, codec), Toast.LENGTH_LONG).show() }
    }
    private val timeshift by lazy { playerTimeshift { settings } }

    private val extras by lazy {
        PlaybackExtras(this, container, playerView, { queue }, { settings }, { cast?.casting == true }, { timeshift.behind }) {
            player?.let(timeshift::goLive)
        }
    }

    private val recorder by lazy {
        LiveRecorder(
            this,
            LiveRecorder.Hooks(
                channel = {
                    player
                        ?.let { queue.getOrNull(it.currentMediaItemIndex) }
                        ?.takeIf { it.kind == ContentKind.LIVE.code && it.id != CatchUpLinks.ID }
                },
                uri = { player?.currentMediaItem?.localConfiguration?.uri },
                stream = timeshift::stream,
                casting = { cast?.casting == true },
                say = loading::flash,
                locked = { !container.premium.unlocked.value },
                unlock = { Premium.open(this) },
            ),
        )
    }

    // One line so Simkl beside Trakt does not push this activity over detekt's LargeClass limit.
    private val scrobblers by lazy {
        WatchScrobblers(container.trakt, container.simkl, container.appScope, {
            player?.let { queue.getOrNull(it.currentMediaItemIndex) }
        }, { cast?.tvPosition() })
    }

    /** The channel card and quick flips; see [ChannelZap]. */
    private val zap by lazy { channelZapFor(this, { queue }, { cast?.casting == true }) { settings } }

    private val frameRate by lazy { FrameRateMatch(this) { settings.matchFrameRate && cast?.casting != true } }

    /** Opening / resume / reconnect notes; built in [buildViews] so the activity stays under LargeClass. */
    private lateinit var loading: PlayerLoading

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // One connection to the provider at a time: downloads and channel scans wait while anything plays.
        container.playerOpen.value = true
        container.offline.pause()
        // A cast carries on while the app is in the background; downloads keep waiting while a TV plays.
        container.tvCasting.watch()
        // Back keeps regular content playing in a small window over the app; before the tools' own Back, so they come first.
        MiniPlayer.Screen(this, { settings }, { cast?.casting == true }, { player }) { playerView }
        buildViews()
        loading.opening()
        hideSystemBars(window)
        // Nothing to show if the channel can't be read: log it and close rather than sit on a black screen.
        lifecycleScope.launchSafely("Player", onError = { finish() }) {
            val launch = resolvePlayLaunch(container, this@PlayerActivity, intent)
            settings = launch.settings
            if (!launch.allowed) {
                if (launch.needsVpn) {
                    VpnRequired.show(
                        this@PlayerActivity,
                        launch.settings,
                        onRetry = { recreate() },
                        onDismiss = { finish() },
                    )
                } else {
                    Toast.makeText(this@PlayerActivity, launch.refusal, Toast.LENGTH_LONG).show()
                    finish()
                }
                return@launchSafely
            }
            if (settings.landscapePlayback) requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            tools.applyFit(settings.videoFit)
            tintScrubber(playerView, playerAccent(this@PlayerActivity, settings.accent, settings.dynamicColour).also(castScreen::tint))
            if (settings.playerGestures) setUpGestures()
            if (settings.autoReconnect) reconnect.start()
            if (launch.tune != null) {
                startTune(launch.tune)
                return@launchSafely
            }
            val item = launch.item ?: return@launchSafely finish()
            // Favourites / Search / a filter keep that list; else siblings splice in behind ([openingQueue]).
            val flipIds = intent.getLongArrayExtra(EXTRA_FLIP)?.toList()
            val (openQueue, deferSiblings) = openingQueue(container.db, settings, item, flipIds)
            queue = openQueue
            start(item, deferSiblings = deferSiblings && launch.hasSiblings)
        }
    }

    private fun buildViews() {
        // TV remote buttons go to the tools before the player's own controls; see [PlayerTools.onKey].
        val root =
            object : FrameLayout(this) {
                override fun dispatchKeyEvent(event: KeyEvent): Boolean =
                    extras.onKey(event) || tools.onKey(event) || super.dispatchKeyEvent(event)
            }
        playerView =
            (layoutInflater.inflate(R.layout.tuned_player_view, root, false) as PlayerView).apply {
                setBackgroundColor(Color.BLACK)
                keepScreenOn = true
                setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
                setShowSubtitleButton(true)
                wireBitmapCaptionPicker(this)
            }
        // Back sits with the title, so it shows whenever the controls do (system back and gestures work too).
        val back = backButton(this) { onBackPressedDispatcher.onBackPressed() }
        val titles = extras.title.view
        overlay = topBar(this, back, titles)
        // Before the tools: opening the player mid-cast shows its note as the cast button is set up.
        statusView = StatusNote(this)
        loading = PlayerLoading(this, statusView, lifecycleScope, { autoTune?.searching == true || backups.searching })
        setUpTools()
        // The time of day at the top right, after the tools, and the stream's pills under the title.
        addGlance(overlay, titles, pills)
        root.addView(playerView)
        root.addView(
            overlay,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP),
        )
        root.addView(
            statusView,
            // Above the centre, so a lasting note ("Playing on SHIELD") doesn't cover the play button (Melvin, 2026-11-19).
            FrameLayout
                .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
                .apply { bottomMargin = (STATUS_RAISE_DP * resources.displayMetrics.density).toInt() },
        )
        attachFeatures(root)
        // The title shows and hides with the controls, so a tap reveals everything and the video is otherwise bare.
        playerView.setControllerVisibilityListener(
            PlayerView.ControllerVisibilityListener { visibility ->
                overlay.visibility = visibility
                if (visibility == View.VISIBLE) pills.update()
                tools.onControls(visibility)
                recorder.onControls(visibility)
                extras.onControls(visibility)
                tuneNext.onControls(visibility)
                zap.onControls(visibility)
            },
        )
        setContentView(root)
        // Opened while a TV plays: the casting screen from the start.
        if (cast?.tvName != null) castChanged()
    }

    /** The player features drawn over the video, each in its own file. */
    private fun attachFeatures(root: FrameLayout) {
        tools.attach(root)
        recorder.attach(root)
        skipIntro.attach(root)
        extras.attach(root, tools::addButton, loading::flash)
        tuneNext.attach(root)
        tuneSave.attach(root)
        zap.attach(root)
        levelBars.attach(root)
        stallBuffer.attach(root)
        castScreen.attach(root, playerView)
    }

    /** The buttons at the top right (channels, flip back, quality, fit, lock); see [PlayerTools]. */
    private fun setUpTools() {
        tools =
            PlayerTools(
                activity = this,
                playerView = playerView,
                overlay = overlay,
                hooks =
                    PlayerTools.Hooks(
                        player = { player },
                        queue = { queue },
                        isLive = ::live,
                        touch = { gestures },
                        say = loading::flash,
                        onFitChanged = { fit ->
                            lifecycleScope.launchSafely("Player") { container.settings.update { it.copy(videoFit = fit) } }
                        },
                        subtitles = subtitleTiming,
                        casting = { cast?.casting == true },
                        dial = dial,
                        tv = TvHome.isTv(this),
                    ),
                copies = qualityCopies,
            )
        overlay.addView(tools.toolbar)
        val captionButtons = listOf(subtitleSearch.button, tools.subtitleTimingButton)
        if (!placeBesideCaptions(playerView, captionButtons)) captionButtons.reversed().forEach(tools::addButton)
        cast =
            CastControl(
                activity = this,
                player = { player },
                current = { player?.let { queue.getOrNull(it.currentMediaItemIndex) } },
                isLive = ::live,
                savedFile = { id -> savedFiles[id] },
                // From the moment a TV is picked, its steps and problems show on the casting screen.
                onStatus =
                    castScreen.notesOr { text, busy ->
                        if (text ==
                            null
                        ) {
                            statusView.visibility = View.GONE
                        } else {
                            statusView.show(text, busy)
                        }
                    },
                subtitleOffsetMs = { subtitleTiming.offsetMs },
                onTvChanged = ::castChanged,
                resolve = container::resolveStreamAsync,
            ).also { c -> if (ServerFlags.now.value.cast) tools.addButton(c.button) } // the admin's `cast` switch
        tools.addButton(recorder.button)
    }

    @SuppressLint("ClickableViewAccessibility") // PlayerGestures performs the click once a single tap is confirmed
    private fun setUpGestures() {
        val g =
            PlayerGestures(
                activity = this,
                playerView = playerView,
                isLive = ::live,
                onSeek = { forward ->
                    playerView.player?.let { p ->
                        if (forward) p.seekForward() else p.seekBack()
                        val seconds = (if (forward) settings.seekForwardMs else settings.seekBackMs) / 1_000
                        loading.flash(getString(if (forward) R.string.gesture_forward else R.string.gesture_back, seconds))
                    }
                },
                onChannel = { next -> playerView.player?.let { p -> if (next) p.seekToNextMediaItem() else p.seekToPreviousMediaItem() } },
                bars = levelBars,
            )
        gestures = g
        playerView.setOnTouchListener(g)
    }

    /** A cast began or ended, or the TV changed: the controls show the TV, and what can't work there is greyed out. */
    private fun castChanged() {
        (playerView.player as? ViewPlayer)?.tvChanged()
        castScreen.follow(player?.let { queue.getOrNull(it.currentMediaItemIndex) })
        tools.onControls(View.VISIBLE)
        recorder.onControls(View.VISIBLE)
        pills.update()
    }

    /** Auto-tune: queue the channels for an event, best first, and let [AutoTune] find one that plays. */
    private suspend fun startTune(query: String) {
        val prepared =
            TuneStart.prepare(
                this,
                container.db,
                container.tune,
                TuneStart.Request(
                    query,
                    intent.getLongArrayExtra(EXTRA_TUNE_CHANNELS)?.toList().orEmpty(),
                    settings.tuneTimeoutMs.toLong(),
                    settings.tuneMinHeight,
                ),
                TuneStart.Hooks(
                    queueSize = { queue.size },
                    onStatusClear = loading::clear,
                    onStatusTrying = { position, total -> loading.show(getString(R.string.tune_trying, position, total), busy = true) },
                    onFlashNext = tuneNext::flash,
                    onDead = backups::channelFailed,
                    onFound = tuneSave::offerAfterTune,
                ),
            ) ?: return finish()
        queue = prepared.queue
        autoTune = prepared.tuner
        start(queue.first())
        TuneStart.attach(prepared.tuner, requireNotNull(player))
    }

    private suspend fun start(
        item: ItemEntity,
        deferSiblings: Boolean = false,
    ) {
        val kind = ContentKind.fromCode(item.kind)
        val live = kind == ContentKind.LIVE
        val (exo, local, resumeAt) =
            coroutineScope {
                val localDeferred = async { container.offline.files(queue.map { it.id }) }
                val resumeDeferred = async { if (!live && settings.resumePlayback) progress.resumePosition(item.id) else C.TIME_UNSET }
                val built = buildPlayer(live)
                Triple(built, localDeferred.await(), resumeDeferred.await())
            }
        exo.pauseAtEndOfMediaItems = kind == ContentKind.SERIES && !settings.autoPlayNext
        player = exo
        scrobblers.attach(exo)
        val shown =
            ViewPlayer(
                exo,
                { cast?.tv },
                { statusView.visibility = View.GONE },
                ::pauseLive,
                ::live,
                extras.localActions(exo),
            ) { zap.flip(exo, it) }
        playerView.player = shown
        shown.addListener(extras.listener)
        tools.onTracks(shown.currentTracks)
        // Media buttons and the Assistant act through the same player as the on-screen controls.
        session.attach(shown)
        playerView.setControllerShowTimeoutMs(castScreen.timeoutMs())
        playerView.setShowNextButton(queue.size > 1)
        playerView.setShowPreviousButton(queue.size > 1)
        // Live channels can rewind and catch up once paused (see [LiveTimeshift]); the buttons are greyed out until then.
        playerView.setShowFastForwardButton(!live || timeshift.enabled)
        playerView.setShowRewindButton(!live || timeshift.enabled)
        CaptionStyles.apply(requireNotNull(playerView.subtitleView), settings.captions)

        // Saved films and episodes play from the device.
        savedFiles = local
        // Offline with a saved episode: next and previous keep to the saved ones, which are all that can play.
        if (item.id in local && !container.connectivity.onlineNow()) {
            queue = queue.filter { it.id in local }
            playerView.setShowNextButton(queue.size > 1)
            playerView.setShowPreviousButton(queue.size > 1)
        }
        val mediaItems = subtitleSearch.withSaved(exo, queue, item.id, queue.map { it.toMediaItem(local[it.id], streamHeaders) })
        val index = queue.indexOfFirst { it.id == item.id }.coerceAtLeast(0)
        exo.setMediaItems(mediaItems, index, resumeAt)
        val castNow = cast?.takeIf { it.casting }
        // Every connection on the account is in use on another device: opening one more could go over the limit, so
        // wait for the person to press play. A saved file opens no connection, so it never waits.
        val full = if (castNow == null && !playsFromDevice(queue[index], local)) container.account.fullElsewhere() else null
        loading.openStream(
            resumeAt = resumeAt,
            castLoad = castNow?.let { c -> { c.load(queue[index], live, resumeAt) } },
            fullMessage = full?.let { getString(R.string.account_full_wait, it.activeConnections ?: 0, it.maxConnections ?: 0) },
            onFull = { playerView.showController() },
            play = {
                awaitHangUp()
                exo.prepare()
                exo.playWhenReady = true
            },
        )
        updateOverlay(queue[index])
        if (live) dial.onChannel(queue[index].id)
        if (!live) {
            progressJob =
                lifecycleScope.launchSafely("Player") {
                    progress.saveProgressEvery(exo, applicationContext)
                }
        }
        if (live && autoTune == null && item.id != CatchUpLinks.ID) backups.attach(exo)
        val target =
            DeferredQueueTarget(exo, playerView, local, streamHeaders, { player === exo }) { q, files ->
                queue = q
                savedFiles = files
            }
        siblingsJob = launchDeferredQueue(deferSiblings, lifecycleScope, container, settings, item, target)
    }

    /** A saved download or a recording, which play from the device and open no connection. */
    private fun playsFromDevice(
        item: ItemEntity,
        saved: Map<Long, *>,
    ): Boolean = item.id in saved || item.url.startsWith("file:")

    private fun buildPlayer(live: Boolean): ExoPlayer {
        // Streams over OkHttp (through the live rewind copy on live TV), with the headers the playlist asks for;
        // saved downloads from the device.
        val agent = settings.playerAgent()
        val http =
            PlayerSources.factory(
                this,
                container.http,
                agent,
                headers = { uri -> uri.host?.let(streamHeaders::get).orEmpty() },
                network = { network -> if (live) timeshift.factory(network) else network },
                portal = container::resolveStream,
                cacheRedirects = !live,
            )
        // Decoder fallback, and the sound delay from Settings › Player (lip sync); see [TunedRenderersFactory].
        val renderers = TunedRenderersFactory(this) { settings.audioDelayMs }
        return ExoPlayer
            .Builder(this, renderers)
            .setMediaSourceFactory(
                DefaultMediaSourceFactory(http, PlayerSetup.extractors()).setSubtitleParserFactory(subtitleTiming.parsers),
            ).setLoadControl(PlayerSetup.loadControl(settings, live = live))
            .setTrackSelector(PlayerSetup.trackSelector(this, settings))
            .setSeekBackIncrementMs(settings.seekBackMs)
            .setSeekForwardIncrementMs(settings.seekForwardMs)
            .setAudioAttributes(PlayerSetup.audio, true)
            .setHandleAudioBecomingNoisy(true)
            // Playing on with the screen off needs the CPU and Wi-Fi kept awake (only while it plays).
            .setWakeMode(if (settings.backgroundPlay) C.WAKE_MODE_NETWORK else C.WAKE_MODE_NONE)
            .build()
            .apply {
                setSeekParameters(PlayerSetup.seekParameters(live))
                addListener(listener(live))
                addListener(background.listener)
                addListener(skipIntro.listener)
                addListener(subtitleSearch.listener)
                addListener(pills.listener)
                addListener(zap.listener)
                addListener(stallBuffer.listener)
            }
    }

    private fun listener(live: Boolean) = object : Player.Listener {
        override fun onMediaItemTransition(
            mediaItem: MediaItem?,
            reason: Int,
        ) {
            val id = mediaItem?.mediaId?.toLongOrNull() ?: return
            val item = queue.firstOrNull { it.id == id } ?: return
            updateOverlay(item)
            // Subtitles picked while casting reload the same video: the TV gets it again with them, where it was.
            val c = cast?.takeIf { it.casting }
            val again = reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED
            if (c != null) c.load(item, live, if (again) c.positionOnTv(item) else 0)
            liveRetries = 0
            pictured = false
            player?.let(timeshift::onChannelChanged)
            if (live) dial.onChannel(id)
            // Flipping to another channel ends the search for a copy of the last one.
            backups.onChannelChanged(id)
            qualityCopies.onChannel(if (live && id != CatchUpLinks.ID) id else null)
        }

        override fun onRenderedFirstFrame() {
            loading.clear()
            player
                ?.currentMediaItem
                ?.mediaId
                ?.toLongOrNull()
                ?.let { id ->
                    pictured = true
                    backups.pictureShown(id)
                    playUsage.pictured(queue.firstOrNull { it.id == id }, id in savedFiles, cast?.casting == true)
                }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            // Playing again after a drop: the next drop gets the full set of retries.
            if (playbackState == Player.STATE_READY) {
                liveRetries = 0
                // Reconnect prepared again: the note can go once Media3 is ready, even before the next frame.
                if (pictured) loading.clear()
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            AppLog.w("Player", "Playback error: ${error.errorCodeName}", error)
            val p = player ?: return
            // A page, an empty answer or a playlist can come back instead of the video; try those again first.
            val busy = { text: String -> loading.show(text, busy = true) }
            val words = { n: Int, of: Int -> getString(R.string.player_reconnecting_try, n, of) }
            if (extras.retryUnreadable(error, p, busy, words)) return
            afterUnreadable(error, p, live)
        }

        fun afterUnreadable(
            error: PlaybackException,
            p: ExoPlayer,
            live: Boolean,
        ) {
            // Auto-tune: a channel that fails while being tried is dead; move straight on to the next one.
            val tuner = autoTune
            if (tuner != null && tuner.searching) {
                tuner.failCurrent()
                return
            }
            if (backups.searching) {
                backups.failCurrent()
                return
            }
            if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                p.seekToDefaultPosition()
                p.prepare()
                return
            }
            // Streams drop now and then: try again a few times, with a short note, before saying anything else. A film or
            // episode picks up where it was (prepare keeps the position).
            val network =
                error.errorCode in PlaybackException.ERROR_CODE_IO_UNSPECIFIED..PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE
            // A live channel that never showed a picture gets one retry before its backup copies are tried, for speed.
            val tries = backups.retries(fresh = live && !pictured, usual = MAX_RETRIES)
            if (settings.autoReconnect && (live || network) && liveRetries < tries) {
                liveRetries++
                // Lasts until READY / first frame — the old flash hid after 0.9 s while the wait kept going.
                loading.show(getString(R.string.player_reconnecting_try, liveRetries, tries), busy = true)
                lifecycleScope.launchSafely("Player") {
                    delay(1_500L * liveRetries)
                    p.prepare()
                }
                return
            }
            // A tuned channel that dropped for good: carry on to the next working one, as a radio would.
            if (tuner != null) {
                tuner.failCurrent()
                return
            }
            // A live channel that died for good: play a backup copy of it if there is one. Then say so in the player, in
            // words with Try again; the error code stays in the log above ([PlayerFailure]).
            val sayError: (Boolean) -> Unit = { copiesTried ->
                extras.failure.show(error, noCopy = copiesTried, refused = extras.refusedBody())
            }
            val failedId = p.currentMediaItem?.mediaId?.toLongOrNull()
            playUsage.failed(queue.firstOrNull { it.id == failedId }, error)
            if (!live || !backups.takeOver(failedId, onNone = sayError)) sayError(false)
        }

        override fun onTracksChanged(tracks: Tracks) {
            player?.let { audioCheck.onTracks(it, tracks) }
            tools.onTracks(tracks)
        }

        override fun onVideoSizeChanged(videoSize: VideoSize) {
            frameRate.onVideo(player?.videoFormat?.frameRate)
            tools.refreshFitScale()
            if (Build.VERSION.SDK_INT >=
                Build.VERSION_CODES.S
            ) {
                setPictureInPictureParams(pipParams(player, playerView, settings.pictureInPicture))
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (Build.VERSION.SDK_INT >=
                Build.VERSION_CODES.S
            ) {
                setPictureInPictureParams(pipParams(player, playerView, settings.pictureInPicture))
            }
        }
    }

    private fun updateOverlay(item: ItemEntity) {
        extras.title.show(item)
        if (castScreen.shown) castChanged()
        if (item.kind == ContentKind.LIVE.code) progress.rememberChannel(item.id)
    }

    private fun live(): Boolean = queue.firstOrNull()?.kind == ContentKind.LIVE.code

    /** A live channel pauses into the copy kept on the device, so it can carry on, rewind or catch up. */
    private fun pauseLive(exo: ExoPlayer): Boolean = live() && timeshift.shift(exo)

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // Android 12+ enters picture-in-picture by itself (setAutoEnterEnabled); older versions need asking.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && settings.pictureInPicture && player?.isPlaying == true) {
            enterPictureInPictureMode(pipParams(player, playerView, settings.pictureInPicture))
        }
    }

    // The player handles rotation itself (configChanges in the manifest), so the guide is placed again here.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        tools.onScreenChanged()
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration,
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        playerView.useController = !isInPictureInPictureMode && !tools.locked
        recorder.hideMark(isInPictureInPictureMode)
        if (isInPictureInPictureMode) {
            playerView.hideController()
            overlay.visibility = View.GONE
            tools.hidePanels()
        }
    }

    /**
     * The player is single-task, so picking another channel while it is open (from the app behind picture-in-picture,
     * the widget, the quick-settings tile or a game alert) arrives here rather than in [onCreate]. It used to be
     * ignored and the old channel kept playing. Now the player starts over on the new pick; Android destroys this
     * one first, so its stream closes before the next opens.
     */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (PlayRequest.of(intent) == PlayRequest.of(getIntent())) return
        setIntent(intent)
        recreate()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars(window)
    }

    override fun onStart() {
        super.onStart()
        background.onStart()
    }

    override fun onStop() {
        super.onStop()
        // Outlives the activity, so the last position is saved and synced even as it closes.
        player?.let { if (!live()) progress.saveOnStop(it, applicationContext) }
        // Leaving the app, or closing the picture-in-picture window, stops the activity: playback ends there, unless
        // it carries on in the background. (In picture-in-picture the activity is only paused, so it keeps playing.)
        if (!isChangingConfigurations && !background.keepPlaying(isInPictureInPictureMode)) {
            player?.pause()
            finish()
        }
    }

    override fun onDestroy() {
        progressJob?.cancel()
        siblingsJob?.cancel()
        scrobblers.release()
        autoTune?.release()
        tuneSave.release()
        backups.release()
        recorder.release()
        timeshift.release()
        gestures?.release()
        tools.release()
        dial.release()
        cast?.release(leaving = isFinishing)
        reconnect.stop()
        background.release()
        session.release()
        // The stream closes before downloads carry on, so the provider never sees two connections.
        player?.release()
        player = null
        container.account.noStreamSince = System.currentTimeMillis()
        MiniPlayer.playerClosed(container)
        super.onDestroy()
    }

    /** A download or scheduled recording stopped as the player opened hangs up first: never two connections. */
    private suspend fun awaitHangUp() {
        withTimeoutOrNull(DOWNLOAD_STOP_MS) {
            combine(container.downloadOpen, container.recordingOpen) { down, rec -> down || rec }.first { !it }
        }
    }

    companion object {
        internal const val EXTRA_ID = "id"

        /** How far the status note sits above the centre: clear of the play button, below the title. */
        private const val STATUS_RAISE_DP = 72
        internal const val EXTRA_TUNE = "tune"

        /** Optional long-array of channel ids to try before the title search (Live events match sheet). */
        internal const val EXTRA_TUNE_CHANNELS = "tune_channels"
        internal const val EXTRA_FROM = "catchup_from"
        internal const val EXTRA_UNTIL = "catchup_until"
        internal const val EXTRA_TITLE = "catchup_title"
        internal const val EXTRA_RECORDING = "recording"
        private const val MAX_RETRIES = 5
        private const val DOWNLOAD_STOP_MS = 2_000L

        fun intent(
            context: Context,
            itemId: Long,
        ): Intent = Intent(context, PlayerActivity::class.java).putExtra(EXTRA_ID, itemId)

        fun start(
            context: Context,
            itemId: Long,
            flipIds: List<Long>? = null,
        ) {
            startPlayback(context, itemId, flipIds)
        }

        /** A recording of a live channel ([com.tunedplayer.app.data.Recordings]), from the device. */
        fun recording(
            context: Context,
            id: Long,
        ) {
            MiniPlayer.open(context, Intent(context, PlayerActivity::class.java).putExtra(EXTRA_RECORDING, id))
        }

        /** Catch-up: the recording of [title] on channel [itemId], from [from] to [until]. */
        fun catchUp(
            context: Context,
            itemId: Long,
            title: String,
            from: Long,
            until: Long,
        ) {
            MiniPlayer.open(
                context,
                intent(context, itemId).putExtra(EXTRA_FROM, from).putExtra(EXTRA_UNTIL, until).putExtra(EXTRA_TITLE, title),
            )
        }

        /** Auto-tune: find a working stream for [query] (a channel or an event) and play it. */
        fun tuneIntent(
            context: Context,
            query: String,
            preferChannels: List<Long> = emptyList(),
        ): Intent {
            val intent = Intent(context, PlayerActivity::class.java).putExtra(EXTRA_TUNE, query)
            if (preferChannels.isNotEmpty()) intent.putExtra(EXTRA_TUNE_CHANNELS, preferChannels.toLongArray())
            return intent
        }

        /** Auto-tune: find a working channel showing [query]; [preferChannels] are tried first when non-empty. */
        fun tune(
            context: Context,
            query: String,
            preferChannels: List<Long> = emptyList(),
        ) {
            MiniPlayer.open(context, tuneIntent(context, query, preferChannels))
        }
    }
}
