package com.tunedplayer.app.work

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.NewEpisodes
import com.tunedplayer.app.data.db.QuickLists
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.MainActivity
import com.tunedplayer.app.widget.AppShortcuts
import kotlinx.coroutines.flow.first

/**
 * Quiet notice when a playlist refresh adds episodes to shows this profile has opened (docs/decisions/home.md). Same
 * Room query as For you › New for you; never opens a stream. Skipped while Tuned is in the foreground — the shelf is
 * enough — and while the setting is off. Deduped by fingerprint so the same counts are not re-posted.
 */
object NewEpisodesNotice {
    private const val TAG = "NewEpisodes"
    private const val NOTIFICATION_ID = 15
    private const val CHANNEL = NotificationChannels.NEW_EPISODES
    private const val MAX_LINES = 6

    /** After a successful playlist refresh (not guide-only): post once when New for you grew. */
    suspend fun afterRefresh(context: Context) {
        attempt(TAG, "Couldn't check for new episodes") { check(context) }
    }

    /** Opening For you from the notice clears the shade entry and its icon dot. */
    fun clear(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }

    private suspend fun check(context: Context) {
        val container = context.container
        val settings = container.settings.settings.first()
        if (!settings.notifyNewEpisodes) return
        val rows =
            container.db
                .shows()
                .homeNewShows(settings.hiddenKeys(), settings.showAdult, null, listOf(QuickLists.ANY_LANG), genreMask = 0)
                .first()
        val fingerprint = NewEpisodes.fingerprint(rows.map { it.showKey to it.newEpisodes })
        if (!NewEpisodes.changed(fingerprint, settings.newEpisodesNotified)) return
        container.settings.update { it.copy(newEpisodesNotified = fingerprint) }
        // In the app the New for you shelf already shows; a shade notice is for when Tuned wasn't open.
        if (inForeground()) return
        post(context, rows)
    }

    private fun post(
        context: Context,
        rows: List<ShowSummary>,
    ) {
        if (!allowed(context) || rows.isEmpty()) return
        NotificationChannels.ensure(context)
        val open =
            PendingIntent.getActivity(
                context,
                NOTIFICATION_ID,
                Intent(context, MainActivity::class.java)
                    .setAction(AppShortcuts.ACTION_OPEN)
                    .putExtra(AppShortcuts.EXTRA_SCREEN, AppShortcuts.FOR_YOU)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        val text = body(context, rows)
        val builder =
            NotificationCompat
                .Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_tuned)
                .setContentTitle(context.getString(R.string.for_you_new))
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setNumber(rows.sumOf { it.newEpisodes })
                .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
        if (rows.size > 1) {
            builder.setStyle(
                NotificationCompat.InboxStyle().also { style ->
                    rows.take(MAX_LINES).forEach { show -> style.addLine(line(context, show)) }
                },
            )
        }
        notify(context, builder)
    }

    private fun body(
        context: Context,
        rows: List<ShowSummary>,
    ): String {
        if (rows.size == 1) return line(context, rows.single())
        return context.resources.getQuantityString(R.plurals.new_episodes_notice_many, rows.size, rows.size)
    }

    /** Same "Harbour Town · 2 new" wording the posters use ([R.string.episodes_with_new] + [R.plurals.new_episodes]). */
    private fun line(
        context: Context,
        show: ShowSummary,
    ): String {
        val count = context.resources.getQuantityString(R.plurals.new_episodes, show.newEpisodes, show.newEpisodes)
        return context.getString(R.string.episodes_with_new, show.showName, count)
    }

    @SuppressLint("MissingPermission") // allowed() checks POST_NOTIFICATIONS just before
    private fun notify(
        context: Context,
        builder: NotificationCompat.Builder,
    ) {
        if (!allowed(context)) return
        NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
    }

    private fun allowed(context: Context): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun inForeground(): Boolean = attempt(TAG, "Couldn't read whether Tuned is open") {
        ProcessLifecycleOwner
            .get()
            .lifecycle.currentState
            .isAtLeast(Lifecycle.State.STARTED)
    }.getOrDefault(false)
}
