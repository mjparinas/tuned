package com.tunedplayer.app.screenshots

import android.graphics.Color
import android.os.Looper
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.media3.common.PlaybackException
import androidx.media3.common.util.UnstableApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.tunedplayer.app.R
import com.tunedplayer.app.data.Accent
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.data.db.LibraryCounts
import com.tunedplayer.app.player.NextEpisodeCountdown
import com.tunedplayer.app.player.PlayerFailure
import com.tunedplayer.app.player.VpnRequired
import com.tunedplayer.app.player.placePlaybackAction
import com.tunedplayer.app.ui.browse.AllSet
import com.tunedplayer.app.ui.common.VpnBadge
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
 * The moments that used to end flat (delight audit, 2026-12-05): a stream that won't play, the end of an episode with
 * Autoplay next episode on, and the first download finishing. Built the way the player and Home build them.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = PHONE_SIDEWAYS)
class MomentScreenshots {
    /** A refused stream, in words with Try again and Back, over the last picture (here a plain backdrop). */
    @Test
    @OptIn(UnstableApi::class)
    fun playerFailure() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(24, 32, 44)) }
        val accent = playerAccent(activity, Accent.VIOLET, false)
        val failure = PlayerFailure(activity, { null }) { accent }
        failure.attach(root)
        activity.setContentView(root)
        failure.show(PlaybackException("Server answered 403", null, PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS))
        shadowOf(Looper.getMainLooper()).idle()
        root.captureRoboImage("player-failure.png")
    }

    /** Seven and a bit seconds left: "Next episode in 8", the button a quarter filled, the next episode's real name. */
    @Test
    fun nextEpisodeCountdown() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val root = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(24, 32, 44)) }
        val accent = playerAccent(activity, Accent.VIOLET, false)
        val countdown = NextEpisodeCountdown(activity, { accent }, {}, {})
        root.placePlaybackAction(countdown.view)
        activity.setContentView(root)
        countdown.name("The Keeper's Daughter")
        countdown.update(counting = true, remainingMs = 7_400)
        shadowOf(Looper.getMainLooper()).idle()
        root.captureRoboImage("player-next-episode-countdown.png")
    }

    /** VPN key on Home chrome while a system VPN is up (docs/decisions/vpn.md). */
    @Test
    @Config(qualifiers = PHONE)
    fun vpnBadge() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        activity.setContentView(
            ComposeView(activity).apply {
                setContent {
                    TunedTheme(ThemeMode.DARK, dynamicColour = false, pureBlack = false, accent = Accent.VIOLET) {
                        Surface {
                            Row(
                                Modifier.fillMaxWidth().padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(stringResource(R.string.tab_live))
                                VpnBadge(active = true)
                            }
                        }
                    }
                }
            },
        )
        shadowOf(Looper.getMainLooper()).idle()
        activity.window.decorView.captureRoboImage("vpn-badge.png")
    }

    /** Require-VPN is on and no system VPN is up: Open VPN settings and Try again (docs/decisions/vpn.md). */
    @Test
    @Config(qualifiers = PHONE)
    fun vpnRequired() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        activity.setContentView(
            ComposeView(activity).apply {
                setContent {
                    TunedTheme(ThemeMode.DARK, dynamicColour = false, pureBlack = false, accent = Accent.VIOLET) {
                        Surface {
                            VpnRequired.Dialog(onOpenSettings = {}, onRetry = {}, onDismiss = {})
                        }
                    }
                }
            },
        )
        shadowOf(Looper.getMainLooper()).idle()
        activity.window.decorView.captureRoboImage("vpn-required.png")
    }

    /** The first download's last moment before the lists. */
    @Test
    @Config(qualifiers = PHONE)
    fun allSet() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        activity.setContentView(
            ComposeView(activity).apply {
                setContent {
                    TunedTheme(ThemeMode.DARK, dynamicColour = false, pureBlack = false, accent = Accent.VIOLET) {
                        Surface {
                            AllSet(LibraryCounts(channels = 4_212, films = 9_870, shows = 1_204), onDone = {})
                        }
                    }
                }
            },
        )
        shadowOf(Looper.getMainLooper()).idle()
        activity.window.decorView.captureRoboImage("first-run-all-set.png")
    }
}
