package com.tunedplayer.app.player

import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Trakt
import com.tunedplayer.app.data.TraktAccount
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job

/**
 * Tells Trakt what's playing ([TraktAccount.scrobble]): start when a film or episode plays, pause when the person
 * pauses (a stop from 80%, where Trakt refuses a pause), stop when it ends, another starts or the player closes. Trakt
 * marks it watched from 80%. Live TV, catch-up
 * and recordings aren't sent, and nothing is when no Trakt account is signed in. Buffering isn't a pause: only the
 * person's play and pause count. Messages go out one after another, in order, from the app's scope, so the last stop
 * still arrives after the player closes.
 */
internal class TraktScrobbler(
    /** Whether a Trakt account is signed in. */
    private val signedIn: () -> Boolean,
    /** Sends one scrobble ([TraktAccount.scrobble]). */
    private val scrobble: suspend (action: String, target: Trakt.Target, progress: Double) -> Unit,
    private val scope: CoroutineScope,
    /** The item the player is on now. */
    private val current: () -> ItemEntity?,
    /** Where the TV is, as position and length in ms, while a cast has the video; null when the phone plays it. */
    private val elsewhere: () -> Pair<Long, Long>? = { null },
) : Player.Listener {
    constructor(
        account: TraktAccount,
        scope: CoroutineScope,
        current: () -> ItemEntity?,
        elsewhere: () -> Pair<Long, Long>? = { null },
    ) : this({ account.available && account.session.value != null }, account::scrobble, scope, current, elsewhere)

    private var player: Player? = null
    private var started: Trakt.Target? = null
    private var lastProgress = 0.0

    /** The length of what [started] is, kept for the moment the player has already moved on to the next. */
    private var length = 0L
    private var last: Job? = null

    private var refilling: () -> Boolean = { false }
    private var paused = false

    fun attach(
        p: Player,
        refilling: () -> Boolean = { false },
    ) {
        this.refilling = refilling
        player?.removeListener(this)
        player = p
        started = null
        if (signedIn()) p.addListener(this) else player = null
    }

    /**
     * Next episode (or a seek into another item) moves on before [onMediaItemTransition] says so, and by then the
     * player only knows the new item. The spot left is here: without it the stop carried the spot from the start, and
     * an episode watched to the credits never reached 80% on Trakt.
     */
    override fun onPositionDiscontinuity(
        oldPosition: Player.PositionInfo,
        newPosition: Player.PositionInfo,
        reason: Int,
    ) {
        if (started == null || oldPosition.mediaItemIndex == newPosition.mediaItemIndex || elsewhere() != null) return
        if (length > 0) lastProgress = Trakt.progress(oldPosition.positionMs, length)
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
        val p = player ?: return
        when (playbackState) {
            Player.STATE_READY -> if (p.playWhenReady && (started == null || paused)) start(p)
            Player.STATE_ENDED -> stop(FULL)
            else -> Unit
        }
    }

    override fun onPlayWhenReadyChanged(
        playWhenReady: Boolean,
        reason: Int,
    ) {
        val p = player ?: return
        if (refilling()) return
        val remote = reason == Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE
        if (remote && p.playbackState != Player.STATE_READY) return
        if (playWhenReady) {
            if (p.playbackState == Player.STATE_READY && (paused || started == null)) start(p)
        } else {
            val target = started ?: return
            if (remote && paused) return
            paused = true
            val at = progress(p)
            // From 80% Trakt wants a stop, not a pause; that ends this play, so closing while paused sends no second one.
            if (Trakt.pauseAction(at) == "stop") {
                stop(at)
            } else if (Trakt.sendsSpot(at)) {
                send("pause", target, at)
            }
        }
    }

    override fun onMediaItemTransition(
        mediaItem: MediaItem?,
        reason: Int,
    ) {
        // The one before finished on its own, or the person moved on from it.
        val automatic = reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO
        stop(if (automatic) FULL else lastProgress)
        // Gapless autoplay can remain READY with no further state change.
        val p = player ?: return
        if (automatic && p.playWhenReady && p.playbackState == Player.STATE_READY) start(p)
    }

    /** The player is closing: the last spot goes to Trakt. */
    fun release() {
        val p = player ?: return
        stop(progress(p))
        p.removeListener(this)
        player = null
    }

    private fun start(p: Player) {
        val item = current()?.takeIf { it.id != CatchUpLinks.ID } ?: return
        val target = Trakt.target(ContentKind.fromCode(item.kind), item.name, item.showName, item.season, item.episode) ?: return
        paused = false
        started = target
        send("start", target, progress(p))
    }

    private fun stop(progress: Double) {
        val target = started ?: return
        started = null
        if (Trakt.sendsSpot(progress)) send("stop", target, progress)
    }

    private fun progress(p: Player): Double {
        val tv = elsewhere()
        if (tv == null) length = p.duration
        val (position, duration) = tv ?: (p.currentPosition to p.duration)
        return Trakt.progress(position, duration).also { lastProgress = it }
    }

    private fun send(
        action: String,
        target: Trakt.Target,
        progress: Double,
    ) {
        val before = last
        last =
            scope.launchSafely(TAG) {
                before?.join()
                scrobble(action, target, progress)
            }
    }

    private companion object {
        const val TAG = "TraktScrobbler"
        const val FULL = 100.0
    }
}
