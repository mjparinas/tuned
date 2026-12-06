package com.tunedplayer.app.ui

import androidx.navigation.NavController
import com.tunedplayer.app.work.DownloadNotices
import com.tunedplayer.app.work.NoticeTarget

/** Opens the page a download notice names: the film, the show, or Downloads ([DownloadNotices.target]). */
internal fun openNotice(
    nav: NavController,
    screen: String,
) {
    when (val target = DownloadNotices.target(screen)) {
        NoticeTarget.Downloads -> nav.navigate(DownloadsRoute) { launchSingleTop = true }
        is NoticeTarget.Movie -> nav.navigate(MovieRoute(target.id)) { launchSingleTop = true }
        is NoticeTarget.Show -> nav.navigate(ShowRoute(target.key, target.title)) { launchSingleTop = true }
        null -> Unit
    }
}
