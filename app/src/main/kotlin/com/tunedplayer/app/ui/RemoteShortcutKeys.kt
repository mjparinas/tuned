package com.tunedplayer.app.ui

import android.app.Activity
import android.content.Intent
import android.view.KeyEvent
import androidx.navigation.NavHostController
import com.tunedplayer.app.core.RemotePressDetector
import com.tunedplayer.app.core.RemoteRemap
import com.tunedplayer.app.core.RemoteRemap.Shortcut
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.widget.AppShortcuts
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

/**
 * Double-press Play/Pause on Android TV / Fire: open Search, Settings, Who's watching or Profiles when remapped in
 * Settings › Remote. Default leaves Media3 / the system play key alone.
 */
class RemoteShortcutKeys(
    private val scope: CoroutineScope,
    private val shortcut: () -> Shortcut,
    private val open: (Shortcut) -> Unit,
) {
    private val detector = RemotePressDetector()
    private var pending: Job? = null

    /** True when the event was consumed as a remapped double-press (or its waiting first press). */
    fun onKey(event: KeyEvent): Boolean {
        if (event.action != KeyEvent.ACTION_DOWN) return false
        if (!RemoteRemap.isPlayPause(event.keyCode)) return false
        val target = shortcut()
        if (target == Shortcut.DEFAULT) return false
        pending?.cancel()
        val kind =
            detector.onDown(event.keyCode, event.repeatCount, mayDouble = true)
                ?: run {
                    val key = event.keyCode
                    pending =
                        scope.launchSafely("RemoteShortcut") {
                            delay(RemoteRemap.DOUBLE_MS)
                            detector.confirmPress(key)
                        }
                    // Consume so a first press doesn't pause before a possible double.
                    return true
                }
        if (kind != RemoteRemap.PressKind.DOUBLE) return true
        open(target)
        return true
    }

    fun release() {
        pending?.cancel()
        detector.cancel()
    }

    companion object {
        const val SETTINGS = "settings"
        const val WHOS_WATCHING = "whos_watching"
        const val PROFILES = "profiles"

        fun openFromActivity(
            activity: Activity,
            target: Shortcut,
        ) {
            if (target == Shortcut.DEFAULT) return
            val screen =
                when (target) {
                    Shortcut.SEARCH -> AppShortcuts.SEARCH
                    Shortcut.SETTINGS -> SETTINGS
                    Shortcut.WHOS_WATCHING -> WHOS_WATCHING
                    Shortcut.PROFILES -> PROFILES
                    Shortcut.DEFAULT -> return
                }
            activity.startActivity(
                Intent(activity, MainActivity::class.java)
                    .setAction(AppShortcuts.ACTION_OPEN)
                    .putExtra(AppShortcuts.EXTRA_SCREEN, screen)
                    .addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            )
            if (activity !is MainActivity) activity.finish()
        }

        fun navigate(
            nav: NavHostController,
            name: String,
        ): Boolean = when (name) {
            AppShortcuts.SEARCH -> {
                nav.navigate(SearchRoute()) { launchSingleTop = true }
                true
            }

            SETTINGS -> {
                nav.navigate(SettingsRoute) { launchSingleTop = true }
                true
            }

            WHOS_WATCHING -> {
                nav.navigate(ProfilesRoute(atStart = true)) { launchSingleTop = true }
                true
            }

            PROFILES -> {
                nav.navigate(ProfilesRoute()) { launchSingleTop = true }
                true
            }

            else -> {
                false
            }
        }
    }
}
