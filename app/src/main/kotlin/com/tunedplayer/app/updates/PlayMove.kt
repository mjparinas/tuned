package com.tunedplayer.app.updates

import android.content.Context
import android.content.Intent
import androidx.core.net.toUri
import com.tunedplayer.app.BuildConfig
import com.tunedplayer.app.diagnostics.startActivitySafely

/**
 * Sideloaded GitHub copies move to Google Play (Melvin, 2026-12-21: start deprecating the GitHub version and post
 * exclusive Android updates to the Play Store). Play App Signing uses a different key from the GitHub APK, so Play
 * cannot update a sideloaded copy in place: the person uninstalls this copy, installs from Play, and restores from
 * their Tuned account.
 */
object PlayMove {
    const val LISTING = "https://play.google.com/store/apps/details?id=com.tunedplayer.app"
    private const val MARKET = "market://details?id=com.tunedplayer.app"
    private const val TAG = "PlayStore"

    /** The `github` build is the sideload; Play and Amazon copies already update through their store. */
    fun needed(): Boolean = BuildConfig.STORE == STORE_GITHUB

    /** Opens the Play listing, first in the Play Store app and then in a browser. */
    fun open(context: Context): Boolean {
        val market = Intent(Intent.ACTION_VIEW, MARKET.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (context.startActivitySafely(market, TAG)) return true
        val web = Intent(Intent.ACTION_VIEW, LISTING.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return context.startActivitySafely(web, TAG)
    }

    private const val STORE_GITHUB = "github"
}
