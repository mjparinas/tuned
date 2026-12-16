package com.tunedplayer.app.player

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.Player
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.container
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.MainActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * The mini player (Melvin, 2026-11-21: "when i'm streaming something on live tv, and then click back, i want the video
 * to continue playing in a small video somewhere out of the way ... when i find something i like and click on it, it
 * should stop the mini live tv from streaming first before it streams the new show"; docs/decisions/player.md).
 *
 * Back on a live channel, film or episode shrinks the player into Android's picture-in-picture window, in a corner
 * over the app, and the app's lists show underneath to browse. It is the same player screen, player and connection,
 * so nothing reconnects, and downloads keep waiting as they do while anything plays. Tapping the window brings it back
 * to full screen, and so does picking the same channel again.
 *
 * One stream, ever: anything else picked while the window shows (a channel, a film, an episode, catch-up, a recording
 * or an event to tune) closes the window first, waits until its stream has hung up, and only then opens ([open]).
 * Back on the app's first screen closes the window too ([closeOnBack]). On a TV the system window never takes the
 * remote, so [com.tunedplayer.app.ui.browse.TvMiniPlayerBar] offers Watch and Stop over the lists (Melvin, 2026-12-16);
 * with the remote on that bar, Back also hangs up. When playback ends in the small window (a finished film or episode),
 * the window closes so it does not linger black ([shouldCloseWhenEnded]).
 */
object MiniPlayer {
    private const val TAG = "MiniPlayer"

    /** How long a closing player may take to hang up before the next pick opens anyway (the player then restarts on it). */
    const val HANG_UP_MS = 3_000L

    private val shown = MutableStateFlow<PlayRequest?>(null)

    /** What the mini player is playing, or null when there is none. */
    internal val showing: StateFlow<PlayRequest?> = shown

    @Volatile
    private var closer: (() -> Unit)? = null

    /**
     * Between closing the mini player for something new and that opening: the closing player doesn't let downloads
     * carry on, since the next stream is about to start.
     */
    @Volatile
    var handingOver = false
        private set

    internal fun follow(
        activity: Activity,
        id: Long,
    ) {
        val request = PlayRequest.of(activity.intent)
        if (request.recording != 0L || request.from != 0L || request.tune != null || !regularContent(id)) return
        activity.intent.putExtra(PlayerActivity.EXTRA_ID, id)
        if (activity.isInPictureInPictureMode && shown.value == request) shown.value = request.copy(id = id)
    }

    /** The player screen went into the small window, playing [request]; [close] ends it. */
    internal fun shown(
        request: PlayRequest,
        close: () -> Unit,
    ) {
        closer = close
        shown.value = request
    }

    /** The player screen that called [shown] with [close] is full screen again, or gone. */
    internal fun gone(close: () -> Unit) {
        if (closer !== close) return
        closer = null
        shown.value = null
    }

    /**
     * The player screen hung up its stream: downloads carry on, unless it closed for the next pick from the mini player,
     * which opens now, so they keep waiting.
     */
    internal fun playerClosed(container: AppContainer) {
        container.playerOpen.value = false
        if (!handingOver) container.appScope.launch { container.offline.start() }
    }

    /** Closes the mini player, which hangs up its stream. False when there was none. */
    fun close(): Boolean {
        val close = closer ?: return false
        AppLog.i(TAG) { "Closing the mini player" }
        attempt(TAG, "Couldn't close the mini player") { close() }
        return true
    }

    /**
     * Opens a player [intent] from the app. With the mini player showing something else, that closes first and the
     * pick opens once its stream has hung up; the same pick brings the window back to full screen.
     */
    fun open(
        context: Context,
        intent: Intent,
    ) {
        val now = shown.value
        val close = closer
        if (now == null || close == null || now == PlayRequest.of(intent)) {
            context.startActivity(intent)
            return
        }
        val container = context.container
        // Nothing opened after all: downloads carry on rather than wait for a player that never comes.
        val failed: (Throwable) -> Unit = { container.appScope.launch { container.offline.start() } }
        container.appScope.launchSafely(TAG, onError = failed) {
            handOver(close, container.playerOpen) { withContext(Dispatchers.Main) { context.startActivity(intent) } }
        }
    }

    /**
     * Closes the mini player with [close], waits until [playerOpen] says its stream hung up (at most [HANG_UP_MS]), then
     * calls [start]. The provider never sees the old stream and the new one at once.
     */
    internal suspend fun handOver(
        close: () -> Unit,
        playerOpen: StateFlow<Boolean>,
        start: suspend () -> Unit,
    ) {
        handingOver = true
        try {
            AppLog.i(TAG) { "Something new picked: the mini player hangs up first" }
            withContext(Dispatchers.Main.immediate) { close() }
            val hungUp = withTimeoutOrNull(HANG_UP_MS) { playerOpen.first { !it } } != null
            if (!hungUp) AppLog.w(TAG, "The mini player took over ${HANG_UP_MS / 1_000} s to close; the player restarts on the pick")
            start()
        } finally {
            handingOver = false
        }
    }

    /**
     * Whether Back should shrink the player into the mini player rather than close it: the setting is on, the device
     * has picture-in-picture, regular content (not catch-up or a recording) is playing on this device (not cast), and
     * the app's lists are open to browse under it (not opened straight from a widget or another app).
     */
    internal fun shrinksOnBack(
        enabled: Boolean,
        supported: Boolean,
        regularContent: Boolean,
        casting: Boolean,
        playing: Boolean,
        appOpen: Boolean,
    ): Boolean = enabled && supported && regularContent && !casting && playing && appOpen

    /** A playlist item may shrink; the sentinel is shared by one-off catch-up programmes and recordings. */
    internal fun regularContent(id: Long?): Boolean = id != null && id != CatchUpLinks.ID

    /**
     * A finished film or episode in picture-in-picture leaves a black window unless the player closes. Only
     * [Player.STATE_ENDED] while small: a pause keeps the window, and ending full screen leaves the player as before.
     */
    internal fun shouldCloseWhenEnded(
        inPictureInPicture: Boolean,
        playbackState: Int,
    ): Boolean = inPictureInPicture && playbackState == Player.STATE_ENDED

    /** Back on the app's own screens, once nothing else wants it, closes the mini player before it leaves the app. */
    fun closeOnBack(activity: ComponentActivity) {
        val callback =
            object : OnBackPressedCallback(false) {
                override fun handleOnBackPressed() {
                    if (!close()) isEnabled = false
                }
            }
        // Added before the screens' own, so they come first: this only takes Back that would leave the app.
        activity.onBackPressedDispatcher.addCallback(activity, callback)
        activity.lifecycleScope.launchSafely(TAG) { showing.collect { callback.isEnabled = it != null } }
    }

    /**
     * The player screen's side of it: Back, entering and leaving the small window, and closing. It wires itself to
     * [activity] when created, so the player only creates it (in onCreate, before the tools' own Back, so the guide and
     * the lock still come first).
     */
    class Screen(
        private val activity: ComponentActivity,
        private val settings: () -> AppSettings,
        private val casting: () -> Boolean,
        private val player: () -> Player?,
        /** True while a stall refill has cleared playWhenReady; Back should still shrink, not close. */
        private val refilling: () -> Boolean = { false },
        private val view: () -> PlayerView,
    ) {
        private val close: () -> Unit = { activity.finish() }

        /** Watches for a finished film or episode while small; cleared when the window goes. */
        private var endWhilePip: Player.Listener? = null

        /** Back: the mini player when it can, otherwise what Back always did (close the player). */
        private val back =
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (shrink()) return
                    isEnabled = false
                    activity.onBackPressedDispatcher.onBackPressed()
                    isEnabled = true
                }
            }

        init {
            activity.onBackPressedDispatcher.addCallback(activity, back)
            activity.addOnPictureInPictureModeChangedListener { change ->
                if (change.isInPictureInPictureMode) {
                    shown(PlayRequest.of(activity.intent), close)
                    watchEnd()
                } else {
                    unwatchEnd()
                    gone(close)
                }
            }
            activity.lifecycle.addObserver(
                LifecycleEventObserver { _, event ->
                    if (event == Lifecycle.Event.ON_DESTROY) {
                        unwatchEnd()
                        gone(close)
                    }
                },
            )
        }

        private fun shrink(): Boolean {
            val supported = activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
            val go =
                shrinksOnBack(
                    enabled = settings().miniPlayer,
                    supported = supported,
                    regularContent = regularContent(player()?.currentMediaItem?.mediaId?.toLongOrNull()),
                    casting = casting(),
                    playing = player()?.playWhenReady == true || refilling(),
                    appOpen = appOpen(activity),
                )
            if (!go) return false
            // Clear Skip intro / controls first so the small window never captures a button as its whole picture.
            (activity as? PipChromeHost)?.preparePictureInPictureChrome()
            // Android refuses when picture-in-picture is turned off for Tuned in its settings: Back closes the player then.
            val entered =
                attempt(TAG, "Couldn't shrink into the mini player") {
                    activity.enterPictureInPictureMode(pipParams(player(), view(), settings().pictureInPicture))
                }
            return entered.getOrDefault(false)
        }

        /** Close the black window when a film or episode finishes while picture-in-picture. */
        private fun watchEnd() {
            unwatchEnd()
            val p = player() ?: return
            val listener =
                object : Player.Listener {
                    override fun onPlaybackStateChanged(playbackState: Int) {
                        if (shouldCloseWhenEnded(true, playbackState)) {
                            AppLog.i(TAG) { "Playback ended in the mini player; closing" }
                            close()
                        }
                    }
                }
            endWhilePip = listener
            p.addListener(listener)
            if (shouldCloseWhenEnded(true, p.playbackState)) {
                AppLog.i(TAG) { "Playback already ended in the mini player; closing" }
                close()
            }
        }

        private fun unwatchEnd() {
            val listener = endWhilePip ?: return
            endWhilePip = null
            attempt(TAG, "Couldn't stop watching for the end in the mini player") { player()?.removeListener(listener) }
        }

        /** The app's lists are open in a task of their own or under the player. */
        private fun appOpen(activity: Activity): Boolean {
            val tasks = attempt(TAG, "Couldn't read the app's screens") { activity.getSystemService(ActivityManager::class.java)?.appTasks }
            return tasks.getOrNull().orEmpty().any { task ->
                val base = attempt(TAG, "Couldn't read a screen") { task.taskInfo?.baseActivity?.className }
                base.getOrNull() == MainActivity::class.java.name
            }
        }
    }
}
