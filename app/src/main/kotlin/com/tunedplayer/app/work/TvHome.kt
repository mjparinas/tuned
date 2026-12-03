package com.tunedplayer.app.work

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.graphics.drawable.toBitmap
import androidx.core.net.toUri
import androidx.tvprovider.media.tv.PreviewChannel
import androidx.tvprovider.media.tv.PreviewChannelHelper
import androidx.tvprovider.media.tv.PreviewProgram
import androidx.tvprovider.media.tv.TvContractCompat
import androidx.tvprovider.media.tv.WatchNextProgram
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.db.ContinueRow
import com.tunedplayer.app.data.db.FavouriteRow
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.logFailures
import com.tunedplayer.app.ui.ACTION_PLAY
import com.tunedplayer.app.ui.EXTRA_PLAY_ID
import com.tunedplayer.app.ui.MainActivity
import kotlinx.coroutines.flow.first
import java.util.concurrent.TimeUnit
import androidx.tvprovider.media.tv.TvContractCompat.PreviewProgramColumns as Columns

/**
 * TV home / launcher rows.
 *
 * - **Android TV**: films and episodes in progress in the system's Continue watching row (Watch Next), and favourite
 *   channels as Tuned's own PreviewChannel row (`androidx.tvprovider`).
 * - **Fire OS**: the Watch Next TvProvider is usually missing, and Amazon's shared Continue Watching row needs catalog
 *   integration Tuned cannot do. Fire TV's recommendation channel API still works (`PreviewChannel` /
 *   `com.amazon.feature.fos7_tv_provider`): one Tuned row with continue-watching clips (`TYPE_CLIP`) and favourite
 *   live channels (`TYPE_CHANNEL`).
 *
 * Cards open the player through [MainActivity]. Phones have neither path, so nothing runs there. Published program ids
 * are kept so an update changes cards in place and removes ones that no longer belong.
 */
class TvHome(
    private val context: Context,
) {
    private val helper = PreviewChannelHelper(context)
    private val prefs = context.getSharedPreferences("tv_home", Context.MODE_PRIVATE)
    private val fireOs = isFireOs(context)

    suspend fun update() {
        if (!previewProgramsSupported(context) && fireOs) {
            AppLog.i(TAG, "Fire OS recommendation channels unavailable; skipping home row update")
            return
        }
        val c = context.container
        val s = c.settings.settings.first()
        val hidden = s.hiddenKeys()
        val items = c.db.items()
        val inProgress =
            (
                items.continueWatching(ContentKind.MOVIE.code, hidden, s.showAdult).first() +
                    items.continueWatching(ContentKind.SERIES.code, hidden, s.showAdult).first()
            ).take(MAX_CARDS)
        val favourites =
            c.db
                .library()
                .favouriteChannels()
                .first()
                .filter { it.allowed(s) }
                .take(MAX_CARDS)
        if (fireOs) {
            // Fire OS: one recommendation channel only; Watch Next is not available without Amazon catalog.
            ids(WATCH_NEXT).values.forEach(::deleteWatchNext)
            save(WATCH_NEXT, emptyMap())
            updateFireRecommendationRow(inProgress, favourites)
        } else {
            updateWatchNext(inProgress)
            updateFavourites(favourites)
        }
    }

    /** Signing out: every card points at channels and films that are gone. */
    fun clear() {
        ids(WATCH_NEXT).values.forEach(::deleteWatchNext)
        ids(PROGRAMS).values.forEach { attempt(TAG, "Couldn't remove a home screen card") { helper.deletePreviewProgram(it) } }
        prefs.edit { clear() }
    }

    // The tvprovider builders inherit their setters from a base class marked @RestrictTo, so Lint flags every
    // public setter (a known false positive in androidx.tvprovider). The calls are the library's documented API.
    @SuppressLint("RestrictedApi")
    private fun updateWatchNext(rows: List<ContinueRow>) {
        val old = ids(WATCH_NEXT)
        val now = System.currentTimeMillis()
        val kept = HashMap<Long, Long>()
        rows.forEachIndexed { i, row ->
            val program =
                WatchNextProgram
                    .Builder()
                    .setType(if (row.showName != null) Columns.TYPE_TV_EPISODE else Columns.TYPE_MOVIE)
                    .setWatchNextType(TvContractCompat.WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE)
                    .setLastEngagementTimeUtcMillis(now - i) // keeps the app's order
                    .setLastPlaybackPositionMillis(row.positionMs.toInt())
                    .setDurationMillis(row.durationMs.toInt())
                    .setTitle(row.showName ?: row.name)
                    .setEpisodeTitle(if (row.showName != null) row.name else null)
                    .setPosterArtUri(row.logo?.toUri())
                    .setIntentUri(playUri(row.id))
                    .setInternalProviderId(row.id.toString())
                    .build()
            val existing = old[row.id]
            val updated = existing != null && attempt(TAG, UPDATE_FAILED) { helper.updateWatchNextProgram(program, existing) }.isSuccess
            val id = if (updated && existing != null) existing else helper.publishWatchNextProgram(program)
            kept[row.id] = id
        }
        old.filterKeys { it !in kept }.values.forEach(::deleteWatchNext)
        save(WATCH_NEXT, kept)
    }

    @SuppressLint("RestrictedApi") // the same false positive as updateWatchNext
    private fun updateFavourites(rows: List<FavouriteRow>) {
        val channel = channelId(context.getString(R.string.tv_home_favourites)) ?: return
        ids(PROGRAMS).values.forEach { attempt(TAG, "Couldn't remove a home screen card") { helper.deletePreviewProgram(it) } }
        val kept = HashMap<Long, Long>()
        rows.forEachIndexed { i, row ->
            val program =
                PreviewProgram
                    .Builder()
                    .setChannelId(channel)
                    .setType(Columns.TYPE_CHANNEL)
                    .setTitle(row.name)
                    .setShortDescription(row.name)
                    .setPosterArtUri(row.logo?.toUri())
                    .setPosterArtAspectRatio(Columns.ASPECT_RATIO_16_9)
                    .setLive(true)
                    .setIntentUri(playUri(row.id))
                    .setInternalProviderId(row.id.toString())
                    .setWeight(rows.size - i)
                    .build()
            kept[row.id] = helper.publishPreviewProgram(program)
        }
        save(PROGRAMS, kept)
    }

    /**
     * Fire TV recommendation channel (Events Integration / PreviewChannel): continue-watching as `TYPE_CLIP`, favourite
     * live channels as `TYPE_CHANNEL`. One channel only; display name matches the app.
     */
    @SuppressLint("RestrictedApi")
    private fun updateFireRecommendationRow(
        continueRows: List<ContinueRow>,
        favouriteRows: List<FavouriteRow>,
    ) {
        val channel = channelId(context.getString(R.string.app_name)) ?: return
        ids(PROGRAMS).values.forEach { attempt(TAG, "Couldn't remove a home screen card") { helper.deletePreviewProgram(it) } }
        // Keys are only ordinals: every update deletes all programs first; clear() needs the program ids.
        val kept = HashMap<Long, Long>()
        var ordinal = 0L
        var weight = continueRows.size + favouriteRows.size
        continueRows.forEach { row ->
            val title = row.showName ?: row.name
            val program =
                PreviewProgram
                    .Builder()
                    .setChannelId(channel)
                    .setType(Columns.TYPE_CLIP)
                    .setLive(false)
                    .setStartTimeUtcMillis(Long.MIN_VALUE)
                    .setEndTimeUtcMillis(Long.MAX_VALUE)
                    .setTitle(title)
                    .setEpisodeTitle(if (row.showName != null) row.name else null)
                    .setShortDescription(title)
                    .setDurationMillis(row.durationMs.toInt().coerceAtLeast(0))
                    .setLastPlaybackPositionMillis(row.positionMs.toInt().coerceAtLeast(0))
                    .setPosterArtUri(row.logo?.toUri())
                    .setPosterArtAspectRatio(Columns.ASPECT_RATIO_16_9)
                    .setIntentUri(playUri(row.id))
                    .setInternalProviderId("cw:${row.id}")
                    .setWeight(weight--)
                    .build()
            kept[ordinal++] = helper.publishPreviewProgram(program)
        }
        favouriteRows.forEach { row ->
            val program =
                PreviewProgram
                    .Builder()
                    .setChannelId(channel)
                    .setType(Columns.TYPE_CHANNEL)
                    .setTitle(row.name)
                    .setShortDescription(row.name)
                    .setPosterArtUri(row.logo?.toUri())
                    .setPosterArtAspectRatio(Columns.ASPECT_RATIO_16_9)
                    .setLive(true)
                    .setIntentUri(playUri(row.id))
                    .setInternalProviderId("fav:${row.id}")
                    .setWeight(weight--)
                    .build()
            kept[ordinal++] = helper.publishPreviewProgram(program)
        }
        save(PROGRAMS, kept)
    }

    /** Tuned's own row on the home screen, made once (or remade when the saved display name changes). */
    private fun channelId(displayName: String): Long? {
        val saved = prefs.getLong(CHANNEL, -1)
        val savedName = prefs.getString(CHANNEL_NAME, null)
        if (saved >= 0 && savedName == displayName && helper.getPreviewChannel(saved) != null) return saved
        if (saved >= 0) {
            attempt(TAG, "Couldn't remove the old home row") { helper.deletePreviewChannel(saved) }
        }
        val logo = ContextCompat.getDrawable(context, R.mipmap.ic_launcher)?.toBitmap() ?: return null
        val channel =
            PreviewChannel
                .Builder()
                .setDisplayName(displayName)
                .setAppLinkIntentUri(Intent(context, MainActivity::class.java).toUri(Intent.URI_INTENT_SCHEME).toUri())
                .setLogo(logo)
                .build()
        val id =
            attempt(TAG, "Couldn't publish the home row") { helper.publishDefaultChannel(channel) }.getOrNull()
                ?: return null
        prefs.edit {
            putLong(CHANNEL, id)
            putString(CHANNEL_NAME, displayName)
        }
        return id
    }

    private fun playUri(id: Long) = Intent(context, MainActivity::class.java)
        .setAction(ACTION_PLAY)
        .putExtra(EXTRA_PLAY_ID, id)
        .toUri(Intent.URI_INTENT_SCHEME)
        .toUri()

    private fun deleteWatchNext(id: Long) {
        attempt(TAG, "Couldn't remove a Watch Next card") {
            context.contentResolver.delete(TvContractCompat.buildWatchNextProgramUri(id), null, null)
        }
    }

    private fun ids(key: String): Map<Long, Long> = prefs
        .getStringSet(key, emptySet())
        .orEmpty()
        .mapNotNull { entry ->
            val (item, program) = entry.split('=').takeIf { it.size == 2 } ?: return@mapNotNull null
            val i = item.toLongOrNull() ?: return@mapNotNull null
            val p = program.toLongOrNull() ?: return@mapNotNull null
            i to p
        }.toMap()

    private fun save(
        key: String,
        ids: Map<Long, Long>,
    ) = prefs.edit { putStringSet(key, ids.map { (i, p) -> "$i=$p" }.toSet()) }

    companion object {
        private const val TAG = "TvHome"
        private const val UPDATE_FAILED = "Couldn't update a Watch Next card"
        private const val MAX_CARDS = 20
        private const val WATCH_NEXT = "watch_next"
        private const val PROGRAMS = "programs"
        private const val CHANNEL = "channel"
        private const val CHANNEL_NAME = "channel_name"
        private const val NAME = "tv-home"
        private const val DELAY_S = 3L
        private const val AMAZON_PREVIEW_FEATURE = "com.amazon.feature.fos7_tv_provider"
        private const val AMAZON_FIRE_TV = "amazon.hardware.fire_tv"

        fun isTv(context: Context): Boolean = context.packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)

        /** Fire TV / Fire OS (the `amazon` build and sideloads on a stick). */
        fun isFireOs(context: Context): Boolean {
            val pm = context.packageManager
            if (pm.hasSystemFeature(AMAZON_FIRE_TV)) return true
            return Build.MANUFACTURER.equals("Amazon", ignoreCase = true)
        }

        /**
         * Preview / recommendation channels: Android O+, or Amazon's Fire OS backport of the same API.
         * Watch Next is separate and typically absent on Fire OS.
         */
        fun previewProgramsSupported(context: Context): Boolean {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) return true
            val pm = context.packageManager
            return pm.hasSystemFeature(AMAZON_PREVIEW_FEATURE) && pm.hasSystemFeature(AMAZON_PREVIEW_FEATURE, 1)
        }

        /** Brings the cards up to date soon: after playing, after a favourite changes, and when the app opens. */
        fun schedule(context: Context) {
            if (!isTv(context)) return
            val request =
                OneTimeWorkRequestBuilder<TvHomeWorker>()
                    .setInitialDelay(DELAY_S, TimeUnit.SECONDS)
                    .build()
            WorkManager.getInstance(context).enqueueUniqueWork(NAME, ExistingWorkPolicy.REPLACE, request)
        }
    }
}

class TvHomeWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = logFailures("TvHome", failed = { Result.failure() }) {
        applicationContext.container.quietStart.await()
        if (applicationContext.container.credentials.load() != null) TvHome(applicationContext).update()
        Result.success()
    }
}
