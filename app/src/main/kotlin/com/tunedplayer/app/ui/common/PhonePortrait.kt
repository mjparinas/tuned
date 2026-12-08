package com.tunedplayer.app.ui.common

import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.ActivityInfo
import com.tunedplayer.app.core.ScreenLayout
import com.tunedplayer.app.work.TvHome

/**
 * Locks browse and settings to portrait on phones only. Tablets and TVs keep free rotation; the player uses Settings ›
 * Playback › Rotate to landscape for playback (docs/decisions/large-screens.md).
 */
// SourceLockedOrientationActivity: intentional — phones only (tablets/TV skipped above); Melvin 2026-12-08.
@SuppressLint("SourceLockedOrientationActivity")
fun Activity.lockPhoneBrowsePortrait() {
    if (!ScreenLayout.lockPhoneBrowsePortrait(TvHome.isTv(this), resources.configuration.smallestScreenWidthDp)) return
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
}
