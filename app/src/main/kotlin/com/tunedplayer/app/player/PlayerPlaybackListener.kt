package com.tunedplayer.app.player

import android.app.Activity
import android.app.PictureInPictureParams
import android.os.Build
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.R
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.CoroutineScope

/**
 * Playback listener for live reconnect, channel flips, audio-only radio and picture-in-picture refresh. Lives outside
 * [PlayerActivity] so that activity stays under detekt's LargeClass limit.
 */
@OptIn(UnstableApi::class)
internal class PlayerPlaybackListener(
    private val hooks: Hooks,
    private val live: Boolean,
) : Player.Listener {
    data class Hooks(
        val activity: Activity,
        val scope: CoroutineScope,
        val settings: () -> AppSettings,
        val player: () -> ExoPlayer?,
        val playerView: () -> PlayerView,
        val queue: () -> List<ItemEntity>,
        val loading: PlayerLoading,
        val backups: Backups,
        val autoTune: () -> AutoTune?,
        val extras: PlaybackExtras,
        val playUsage: PlayUsage,
        val onAir: PlayerOnAir,
        val audioOnly: PlayerAudioOnly,
        val audioCheck: AudioCheck,
        val tools: PlayerTools,
        val frameRate: FrameRateMatch,
        val dial: ChannelDial,
        val qualityCopies: QualityCopies,
        val timeshift: LiveTimeshift,
        val cast: () -> CastControl?,
        val liveRetries: () -> Int,
        val setLiveRetries: (Int) -> Unit,
        val updateOverlay: (ItemEntity) -> Unit,
        val pipParams: (Player?, PlayerView, Boolean) -> PictureInPictureParams,
    )

    override fun onMediaItemTransition(
        mediaItem: MediaItem?,
        reason: Int,
    ) {
        val id = mediaItem?.mediaId?.toLongOrNull() ?: return
        val item = hooks.queue().firstOrNull { it.id == id } ?: return
        hooks.updateOverlay(item)
        val c = hooks.cast()?.takeIf { it.casting }
        val again = reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED
        if (c != null) c.load(item, live, if (again) c.positionOnTv(item) else 0)
        PlaybackErrors.cancelReconnect()
        hooks.setLiveRetries(0)
        hooks.onAir.reset()
        hooks.audioOnly.onChannelChanged()
        hooks.player()?.let(hooks.timeshift::onChannelChanged)
        if (live) hooks.dial.onChannel(id)
        hooks.backups.onChannelChanged(id)
        hooks.qualityCopies.onChannel(if (live && id != CatchUpLinks.ID) id else null)
    }

    override fun onRenderedFirstFrame() {
        onAirFromCurrentItem()
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_READY) {
            hooks.setLiveRetries(0)
            val p = hooks.player()
            val playing = p?.isPlaying == true
            // playWhenReady + READY is on air even when isPlaying never becomes true (Melvin: Loading… text stayed).
            if (PlayerLoading.clearWhenOnAir(hooks.onAir.pictured, playing) || p?.playWhenReady == true) {
                clearLoadingWhenOnAir()
            }
        }
    }

    /**
     * Some devices (notably certain Fire / Android TVs) draw and play without ever firing [onRenderedFirstFrame],
     * which left "Loading…" over a picture that was already moving (and Skip intro / Skip recap still appeared).
     * Treat real playback as on air the same way a first frame does.
     */
    override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isPlaying) clearLoadingWhenOnAir()
        refreshPip()
    }

    private fun clearLoadingWhenOnAir() {
        val id =
            hooks
                .player()
                ?.currentMediaItem
                ?.mediaId
                ?.toLongOrNull()
        if (id != null) {
            hooks.onAir.mark(id)
        }
        // Always drop Opening/Loading/Resuming when on air — mark does too, and this covers a missing media id
        // so a playing stream is never covered (Melvin photo: Resuming stuck over video, 2026-12-15).
        // Force: a backup/auto-tune search that never saw first-frame used to block clear while video played.
        hooks.loading.clear(force = true)
        // Opening is StatusNote; mid-stalls are the bottom bar — never leave Media3's centre spinner up on air.
        hooks.playerView().setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
    }

    private fun onAirFromCurrentItem() {
        hooks
            .player()
            ?.currentMediaItem
            ?.mediaId
            ?.toLongOrNull()
            ?.let(hooks.onAir::mark)
    }

    override fun onPlayerError(error: PlaybackException) {
        AppLog.w("Player", "Playback error: ${error.errorCodeName}", error)
        val p = hooks.player() ?: return
        val busy = { text: String -> hooks.loading.show(text, busy = true) }
        val words = { n: Int, of: Int -> hooks.activity.getString(R.string.player_reconnecting_try, n, of) }
        if (hooks.extras.retryUnreadable(error, p, busy, words)) return
        afterUnreadable(error, p)
    }

    private fun afterUnreadable(
        error: PlaybackException,
        player: ExoPlayer,
    ) {
        val tuner = hooks.autoTune()
        if (tuner != null && tuner.searching) {
            tuner.failCurrent()
            return
        }
        if (hooks.backups.searching) {
            hooks.backups.failCurrent()
            return
        }
        if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
            player.seekToDefaultPosition()
            player.prepare()
            return
        }
        // Refused / format: do not reconnect in a loop (ban prevention). Network/timeout: capped set.
        val mayRetry = PlaybackRetry.worthAutoReconnect(error.errorCode)
        val network = PlaybackRetry.isNetworkIo(error.errorCode)
        val triedPicture = hooks.onAir.pictured
        val tries = hooks.backups.retries(fresh = live && !triedPicture, usual = PlaybackRetry.MAX)
        val retries = hooks.liveRetries()
        if (hooks.settings().autoReconnect && mayRetry && (live || network) && retries < tries) {
            val at = retries + 1
            hooks.setLiveRetries(at)
            hooks.loading.show(hooks.activity.getString(R.string.player_reconnecting_try, at, tries), busy = true)
            PlaybackErrors.scheduleReconnect(hooks.scope, at, player)
            return
        }
        if (tuner != null) {
            tuner.failCurrent()
            return
        }
        val sayError: (Boolean) -> Unit = { copiesTried ->
            hooks.setLiveRetries(0)
            PlaybackErrors.giveUp(
                hooks.loading,
                player,
                hooks.extras.failure,
                error,
                PlaybackErrors.GiveUp(copiesTried, hooks.extras.refusedBody(), !triedPicture),
            )
        }
        val failedId = player.currentMediaItem?.mediaId?.toLongOrNull()
        hooks.playUsage.failed(hooks.queue().firstOrNull { it.id == failedId }, error)
        if (!live || !hooks.backups.takeOver(failedId, onNone = sayError)) sayError(false)
    }

    override fun onTracksChanged(tracks: Tracks) {
        hooks.player()?.let { hooks.audioCheck.onTracks(it, tracks) }
        hooks.tools.onTracks(tracks)
        hooks.audioOnly.onTracks(tracks)
    }

    override fun onVideoSizeChanged(videoSize: VideoSize) {
        // A non-zero picture while playing is on air even when first-frame / isPlaying callbacks were missed
        // (same Resuming-over-video hole as Loading; Melvin, 2026-12-15).
        if (videoSize.height > 0 && hooks.player()?.isPlaying == true) clearLoadingWhenOnAir()
        hooks.frameRate.onVideo(hooks.player()?.videoFormat?.frameRate)
        hooks.tools.refreshFitScale()
        refreshPip()
    }

    private fun refreshPip() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            hooks.activity.setPictureInPictureParams(
                hooks.pipParams(hooks.player(), hooks.playerView(), hooks.settings().pictureInPicture),
            )
        }
    }
}
