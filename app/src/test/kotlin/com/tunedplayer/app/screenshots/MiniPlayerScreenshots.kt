package com.tunedplayer.app.screenshots

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.tunedplayer.app.R
import com.tunedplayer.app.player.PlayRequest
import com.tunedplayer.app.ui.browse.TvMiniPlayerBarContent
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Android TV Watch / Stop bar while the mini player picture-in-picture window is up (Melvin, 2026-12-16): the system
 * window never takes the remote, so this bar is how you select or stop the preview.
 */
@RunWith(RobolectricTestRunner::class)
class MiniPlayerScreenshots : Screenshots() {
    @Test
    @Config(qualifiers = TV)
    fun tvMiniPlayerBar() = part("tv-mini-player-bar", text(R.string.watch_now)) {
        Box(Modifier.fillMaxSize()) {
            TvMiniPlayerBarContent(
                request = PlayRequest(id = 0, tune = "Evening News", recording = 0, from = 0),
                onWatch = {},
                onStop = {},
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }
}
