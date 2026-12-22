package com.tunedplayer.app.updates

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.tunedplayer.app.BuildConfig
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.data.ServerFlags
import com.tunedplayer.app.ui.MainActivity
import com.tunedplayer.app.work.NotificationChannels
import kotlinx.coroutines.flow.first

/**
 * Looks for a new Play Store release from the background refresh, so Tuned says so even when it isn't open: a
 * notification that opens the app. Copies Play installed also update through Play when Tuned comes to the front.
 */
object UpdateNotice {
    private const val CHANNEL = NotificationChannels.UPDATES
    private const val NOTIFICATION_ID = 9

    suspend fun checkInBackground(context: Context) {
        val container = context.container
        val updates = container.updates
        val checkUpdates =
            container.settings.settings
                .first()
                .checkUpdates
        val tooOld = ServerFlags.now.value.tooOld(BuildConfig.VERSION_CODE)
        if (!checkUpdates && !tooOld) {
            return
        }
        val already = updates.state.value is PlayStoreUpdates.State.Available
        val found = updates.check()
        if (found !is PlayStoreUpdates.State.Available || already) return
        notify(context, found.versionName)
    }

    /**
     * Opening Tuned clears the notification and its dot on the app icon: Settings and the Play update flow say the
     * same, so the icon doesn't keep a dot for news the person has already seen.
     */
    fun clear(context: Context) {
        NotificationManagerCompat.from(context).cancel(CHANNEL, NOTIFICATION_ID)
    }

    private fun notify(
        context: Context,
        versionName: String,
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        NotificationChannels.ensure(context)
        val open =
            PendingIntent.getActivity(
                context,
                NOTIFICATION_ID,
                Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        val notification =
            NotificationCompat
                .Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_tuned)
                .setContentTitle(context.getString(R.string.update_on_play, versionName))
                .setContentText(context.getString(R.string.update_notification_text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build()
        NotificationManagerCompat.from(context).notify(CHANNEL, NOTIFICATION_ID, notification)
    }
}
