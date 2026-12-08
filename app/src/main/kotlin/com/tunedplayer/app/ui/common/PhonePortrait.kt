package com.tunedplayer.app.ui.common

import android.app.Activity
import android.content.pm.ActivityInfo
import com.tunedplayer.app.core.ScreenLayout
import com.tunedplayer.app.work.TvHome

/**
 * Locks browse and settings to portrait on phones only. Tablets and TVs keep free rotation; the player uses Settings ›
 * Playback › Rotate to landscape for playback (docs/decisions/large-screens.md).
 */
fun Activity.lockPhoneBrowsePortrait() {
    if (!ScreenLayout.lockPhoneBrowsePortrait(TvHome.isTv(this), resources.configuration.smallestScreenWidthDp)) return
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
}
