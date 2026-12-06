package com.tunedplayer.app.work

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.annotation.StringRes
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.SyncFailure
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.MainActivity
import com.tunedplayer.app.widget.AppShortcuts

/**
 * What a finished download says (delight audit, 2026-12-05): until now only the progress notification told you
 * anything, and it simply went away. A film or episode that finishes posts "Ready to watch offline" with its name,
 * which opens its page; several finished downloads share one notice that counts them and opens Downloads. A download
 * that fails says why where that is known (the provider refused it, the file is gone, the device is full, the
 * connection dropped), rather than a bare "Couldn't download", and opens Downloads, where Try again is.
 */
internal class DownloadNotices(
    private val context: Context,
) {
    /** A film or episode finished; [item] is its playlist row, for opening its page. */
    fun ready(
        name: String,
        item: ItemEntity?,
    ) {
        attempt(TAG, "Couldn't post the download notice") { postReady(name, item) }
    }

    private fun postReady(
        name: String,
        item: ItemEntity?,
    ) {
        if (!allowed()) return
        val names = (shownNames() + name).distinct()
        val single = names.size == 1
        val screen = if (single) item?.let(::titleScreen) ?: DOWNLOADS else DOWNLOADS
        val text =
            if (single) {
                name
            } else {
                context.resources.getQuantityString(R.plurals.download_ready_many, names.size, names.size)
            }
        val builder =
            base(screen, READY_ID)
                .setContentTitle(context.getString(R.string.download_ready))
                .setContentText(text)
                .setNumber(names.size)
                .addExtras(Bundle().apply { putStringArray(EXTRA_NAMES, names.toTypedArray()) })
        if (!single) {
            builder.setStyle(NotificationCompat.InboxStyle().also { style -> names.takeLast(MAX_LINES).forEach(style::addLine) })
        }
        notify(READY_ID, builder)
    }

    /** A download failed with [error]; says why when that is known. */
    fun failed(
        name: String,
        error: Throwable,
    ) {
        attempt(TAG, "Couldn't post the download failure") {
            val builder =
                base(DOWNLOADS, FAILED_ID)
                    .setContentTitle(context.getString(R.string.download_failed_named, name))
                    .setContentText(context.getString(reason(error)))
            notify(FAILED_ID, builder)
        }
    }

    private fun base(
        screen: String,
        id: Int,
    ): NotificationCompat.Builder {
        NotificationChannels.ensure(context)
        val open =
            PendingIntent.getActivity(
                context,
                id,
                Intent(context, MainActivity::class.java)
                    .setAction(AppShortcuts.ACTION_OPEN)
                    .putExtra(AppShortcuts.EXTRA_SCREEN, screen)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        return NotificationCompat
            .Builder(context, NotificationChannels.DOWNLOADS)
            .setSmallIcon(R.drawable.ic_stat_tuned)
            .setContentIntent(open)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
    }

    @SuppressLint("MissingPermission") // allowed() checks POST_NOTIFICATIONS just before
    private fun notify(
        id: Int,
        builder: NotificationCompat.Builder,
    ) {
        if (!allowed()) return
        NotificationManagerCompat.from(context).notify(id, builder.build())
    }

    /** The names on the "Ready to watch offline" notice still in the shade, so the next one joins them. */
    private fun shownNames(): List<String> = context
        .getSystemService(NotificationManager::class.java)
        ?.activeNotifications
        ?.firstOrNull { it.id == READY_ID }
        ?.notification
        ?.extras
        ?.getStringArray(EXTRA_NAMES)
        ?.toList()
        .orEmpty()

    private fun allowed(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    companion object {
        private const val TAG = "Downloads"
        private const val READY_ID = 9
        private const val FAILED_ID = 10
        private const val MAX_LINES = 6
        private const val EXTRA_NAMES = "com.tunedplayer.app.READY_NAMES"

        /** Opens Downloads ([AppShortcuts.EXTRA_SCREEN]). */
        const val DOWNLOADS = "downloads"
        private const val MOVIE = "movie/"
        private const val SHOW = "show/"

        /** Where a notice for [item] opens: its film page, or its show's page for an episode. */
        fun titleScreen(item: ItemEntity): String? = when {
            item.kind == ContentKind.MOVIE.code -> {
                "$MOVIE${item.id}"
            }

            item.kind == ContentKind.SERIES.code && item.showKey != null -> {
                "$SHOW${Uri.encode(item.showKey)}/${Uri.encode(item.showName ?: item.name)}"
            }

            else -> {
                null
            }
        }

        /** Reads a screen from [titleScreen] or [DOWNLOADS]; null for any other screen. */
        fun target(screen: String): NoticeTarget? = when {
            screen == DOWNLOADS -> {
                NoticeTarget.Downloads
            }

            screen.startsWith(MOVIE) -> {
                screen.removePrefix(MOVIE).toLongOrNull()?.let(NoticeTarget::Movie)
            }

            screen.startsWith(SHOW) -> {
                val parts = screen.removePrefix(SHOW).split('/')
                if (parts.size == 2) NoticeTarget.Show(Uri.decode(parts[0]), Uri.decode(parts[1])) else null
            }

            else -> {
                null
            }
        }

        /** Why a download failed, as the notice says it. */
        @StringRes
        fun reason(error: Throwable): Int {
            val noSpace = generateSequence(error) { it.cause }.take(MAX_CAUSES).any { it.message.orEmpty().contains("ENOSPC") }
            if (noSpace) return R.string.download_failed_space
            if (error is IllegalArgumentException) return R.string.download_failed_link
            return when (SyncFailure.of(error)) {
                SyncFailure.Login -> R.string.download_failed_refused
                SyncFailure.Refused -> R.string.download_failed_gone
                SyncFailure.NoServer, SyncFailure.Network, SyncFailure.TimedOut -> R.string.download_failed_network
                SyncFailure.Server -> R.string.download_failed_server
                SyncFailure.Other -> R.string.download_failed
            }
        }

        private const val MAX_CAUSES = 8
    }
}

/** A page a notice opens: a film's id, or a show's key and title. */
internal sealed interface NoticeTarget {
    data object Downloads : NoticeTarget

    data class Movie(
        val id: Long,
    ) : NoticeTarget

    data class Show(
        val key: String,
        val title: String,
    ) : NoticeTarget
}
