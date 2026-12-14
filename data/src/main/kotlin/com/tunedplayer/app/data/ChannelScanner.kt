package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.tunedplayer.app.core.ChannelScan
import com.tunedplayer.app.core.ChannelScan.Failure
import com.tunedplayer.app.core.EventChannels
import com.tunedplayer.app.core.Placeholders
import com.tunedplayer.app.core.RadioChannels
import com.tunedplayer.app.core.RoundTheClock
import com.tunedplayer.app.core.ScanEngine
import com.tunedplayer.app.core.StreamLink
import com.tunedplayer.app.data.db.ChannelScanEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.TimeUnit

private val Context.scanStore by preferencesDataStore(name = "channel_scan")

/**
 * The channel scan on the device (see [ChannelScan] and [ScanEngine] for the rules). Each look at a channel opens its
 * stream, reads the first few kilobytes and closes it, one channel at a time. Nothing is looked at while the player is
 * open or a download runs ([busy]), and a look in progress is cut short the moment either starts, so Tuned never
 * holds two streams at once.
 */
class ChannelScanner(
    private val context: Context,
    private val db: TunedDatabase,
    private val http: OkHttpClient,
    private val credentials: CredentialStore,
    private val settings: SettingsRepository,
    private val busy: StateFlow<Boolean>,
    /** A Stalker portal's channel turned into its stream ([StalkerLinks]); any other link as it is. */
    private val resolve: suspend (String) -> String = { it },
) {
    /** The last scan's outcome, for the report. */
    data class Summary(
        val finishedAt: Long,
        val outcome: ScanEngine.Outcome,
        val checked: Int,
        val working: Int,
        val failed: Int,
        val unsure: Int,
        /** Channels this scan newly hid (second separate failure). */
        val hidden: Int,
        /** Channels this scan brought back after finding them working. */
        val restored: Int,
    )

    /** Live counts while a scan runs: how far it is, and what it has kept, failed, hidden or restored so far. */
    data class LiveStats(
        val done: Int,
        val total: Int,
        val working: Int,
        val failed: Int,
        val hidden: Int,
        val restored: Int,
    )

    val summary: Flow<Summary?> =
        context.scanStore.data.map { p ->
            val at = p[K.at] ?: return@map null
            Summary(
                finishedAt = at,
                outcome = ScanEngine.Outcome.entries.firstOrNull { it.name == p[K.outcome] } ?: ScanEngine.Outcome.DONE,
                checked = p[K.checked] ?: 0,
                working = p[K.working] ?: 0,
                failed = p[K.failed] ?: 0,
                unsure = p[K.unsure] ?: 0,
                hidden = p[K.hidden] ?: 0,
                restored = p[K.restored] ?: 0,
            )
        }

    private val check by lazy { ServiceCheck(context, client, credentials) }

    private val client by lazy {
        http
            .newBuilder()
            .connectTimeout(ChannelScan.TIMEOUT_MS, TimeUnit.MILLISECONDS)
            .readTimeout(ChannelScan.TIMEOUT_MS, TimeUnit.MILLISECONDS)
            .callTimeout(ChannelScan.TIMEOUT_MS, TimeUnit.MILLISECONDS)
            .retryOnConnectionFailure(false)
            .build()
    }

    suspend fun scan(progress: (LiveStats) -> Unit): ScanEngine.Result {
        releaseEventChannels()
        val s = settings.settings.first()
        // Hidden-by-scan channels are scanned too (to bring them back); empty event slots never play, so they aren't.
        val hidden =
            (s.hiddenCountries() + s.hiddenGroups).toList() +
                listOfNotNull(
                    Placeholders.HIDDEN_KEY.takeIf { s.hidePlaceholders },
                    RoundTheClock.HIDDEN_KEY.takeIf { s.hide247 },
                )
        val channels = db.channelScan().channels(hidden, s.showAdult)
        val agent = s.userAgent.ifBlank { "Tuned/${BuildConfig.VERSION_NAME}" }
        val io = DeviceIo(agent, progress)
        val result = ScanEngine(io).run(channels, db.channelScan().knownGood())
        context.scanStore.edit { p ->
            p[K.at] = System.currentTimeMillis()
            p[K.outcome] = result.outcome.name
            p[K.checked] = result.checked
            p[K.working] = result.working
            p[K.failed] = result.failed
            p[K.unsure] = result.unsure
            p[K.hidden] = io.hidden
            p[K.restored] = io.restored
        }
        return result
    }

    /** Signing out: the last scan's report is forgotten. */
    suspend fun forgetReport() {
        context.scanStore.edit { it.clear() }
    }

    /**
     * The player found that [itemId] won't play while the internet and the service work ([ChannelScan.blameOnPlay]):
     * hide it now, unless the person chose to keep it. A scan that finds it working brings it back.
     */
    suspend fun hideAfterPlayFailure(itemId: Long) {
        val record = ChannelScan.afterPlayFailure(db.channelScan().get(itemId)?.toRecord(), System.currentTimeMillis())
        save(itemId, record)
    }

    /** Is it the channel, or the internet or the service? See [ServiceCheck]. */
    suspend fun channelToBlame(anotherChannelPlayed: Boolean): Boolean {
        if (!anotherChannelPlayed || !check.internetUp()) return false
        val agent =
            settings.settings
                .first()
                .userAgent
                .ifBlank { "Tuned/${BuildConfig.VERSION_NAME}" }
        return ChannelScan.blameOnPlay(true, check.server(agent), anotherChannelPlayed = true)
    }

    /** "Show again" in the report: the channel comes back and scans never hide it again. */
    suspend fun keep(itemId: Long) {
        val record = ChannelScan.keep(db.channelScan().get(itemId)?.toRecord())
        save(itemId, record)
    }

    /**
     * Brings back sports, PPV, event and radio channels hidden before they were exempt ([EventChannels],
     * [RadioChannels]), or that a playlist refresh has since renamed into one. Cheap: it reads only the hidden rows.
     */
    suspend fun releaseEventChannels() {
        val ids =
            db
                .channelScan()
                .hiddenNames()
                .filter { neverHide(it.name, it.groupName) }
                .map { it.itemId }
        if (ids.isNotEmpty()) db.channelScan().unhide(ids)
    }

    /** Saves what a scan or the player found. Sports, PPV, event and radio channels are never hidden. */
    private suspend fun save(
        itemId: Long,
        record: ChannelScan.Record,
    ) {
        val item = db.items().get(itemId)
        val exempt = item != null && neverHide(item.name, item.groupName)
        db.channelScan().save(record.toEntity(itemId).let { if (exempt) it.copy(hidden = false) else it })
    }

    private fun neverHide(
        name: String,
        group: String,
    ): Boolean = EventChannels.matches(name, group) || RadioChannels.matches(name, group)

    private inner class DeviceIo(
        private val agent: String,
        private val onProgress: (LiveStats) -> Unit,
    ) : ScanEngine.Io {
        var working = 0
            private set
        var failed = 0
            private set
        var hidden = 0
            private set
        var restored = 0
            private set

        override fun now(): Long = System.currentTimeMillis()

        override suspend fun probe(id: Long): Failure? {
            val link = StreamLink.split(db.items().get(id)?.url ?: return Failure.HTTP)
            while (true) {
                busy.first { !it }
                // A portal that won't hand out the stream is a connection problem, which the scan checks before blaming the channel.
                val url =
                    try {
                        resolve(link.url)
                    } catch (_: IOException) {
                        return Failure.CONNECTION
                    }
                val look = interruptible { calls -> look(url, calls, link.headers) }
                if (look != null) return look.failure
                // The player opened or a download started mid-look: wait, then look again.
            }
        }

        override suspend fun internetUp(): Boolean = check.internetUp()

        override suspend fun server(): ScanEngine.Server {
            busy.first { !it }
            return check.server(agent)
        }

        override suspend fun pause(ms: Long) = delay(ms)

        override suspend fun recordOk(id: Long) {
            val previous = db.channelScan().get(id)
            val record = ChannelScan.afterOk(previous?.toRecord(), now())
            noteHideChange(previous?.hidden == true, willHide(id, record))
            save(id, record)
            working++
        }

        override suspend fun recordFailure(
            id: Long,
            failure: Failure,
        ) {
            val previous = db.channelScan().get(id)
            val record = ChannelScan.afterFailure(previous?.toRecord(), failure, now())
            noteHideChange(previous?.hidden == true, willHide(id, record))
            save(id, record)
            failed++
        }

        /** Same hidden flag [save] will store (sports, PPV, event and radio channels stay shown). */
        private suspend fun willHide(
            id: Long,
            record: ChannelScan.Record,
        ): Boolean {
            if (!record.hidden) return false
            val item = db.items().get(id) ?: return record.hidden
            return !neverHide(item.name, item.groupName)
        }

        private fun noteHideChange(
            wasHidden: Boolean,
            nowHidden: Boolean,
        ) {
            when {
                wasHidden && !nowHidden -> restored++
                !wasHidden && nowHidden -> hidden++
            }
        }

        override fun progress(
            done: Int,
            total: Int,
        ) = onProgress(LiveStats(done, total, working, failed, hidden, restored))

        /** Runs [block] with a call that is cancelled if the player opens; null when that happened. */
        private suspend fun <T> interruptible(block: (Call.Factory) -> T): T? = coroutineScope {
            var cut = false
            val calls = mutableListOf<Call>()
            val factory = Call.Factory { req -> client.newCall(req).also { synchronized(calls) { calls += it } } }
            val watcher =
                launch {
                    busy.first { it }
                    cut = true
                    synchronized(calls) { calls.forEach(Call::cancel) }
                }
            val result = withContext(Dispatchers.IO) { block(factory) }
            watcher.cancel()
            if (cut) null else result
        }

        /** The playlist's own headers for the stream (a user agent or referrer it asks for) win over the app's. */
        private fun request(
            url: String,
            headers: Map<String, String>,
        ) = Request
            .Builder()
            .url(url)
            .header("User-Agent", agent)
            .apply { headers.forEach { (name, value) -> header(name, value) } }
            .build()

        private inner class Look(
            val failure: Failure?,
        )

        /** Reads the start of a stream; for an HLS playlist, the start of what it points at (two levels at most). */
        private fun look(
            url: String,
            calls: Call.Factory,
            headers: Map<String, String>,
            depth: Int = 0,
        ): Look {
            var code: Int? = null
            var bytes = ByteArray(0)
            var timedOut = false
            var failed = false
            try {
                calls.newCall(request(url, headers)).execute().use { r ->
                    code = r.code
                    if (r.isSuccessful) bytes = read(r.body.byteStream())
                }
            } catch (_: InterruptedIOException) {
                timedOut = true
            } catch (_: IOException) {
                failed = true
            }
            val failure = ChannelScan.classify(code, bytes, timedOut, failed)
            if (failure == null && depth < MAX_DEPTH && ChannelScan.isPlaylist(bytes)) {
                val next = ChannelScan.firstUri(bytes.decodeToString(), url) ?: return Look(Failure.NO_DATA)
                return look(next, calls, headers, depth + 1)
            }
            return Look(failure)
        }

        private fun read(input: java.io.InputStream): ByteArray {
            val buffer = ByteArray(ChannelScan.SAMPLE_BYTES)
            var total = 0
            try {
                while (total < buffer.size) {
                    val n = input.read(buffer, total, buffer.size - total)
                    if (n < 0) break
                    total += n
                }
            } catch (_: InterruptedIOException) {
                // The time ran out part-way: what arrived still counts.
            }
            return buffer.copyOf(total)
        }
    }

    private fun ChannelScanEntity.toRecord() = ChannelScan.Record(
        failures = failures,
        firstFailAt = firstFailAt,
        lastFailAt = lastFailAt,
        lastOkAt = lastOkAt,
        reason = reason?.let { r -> Failure.entries.firstOrNull { it.name == r } },
        kept = kept,
    )

    private fun ChannelScan.Record.toEntity(itemId: Long) = ChannelScanEntity(
        itemId = itemId,
        failures = failures,
        firstFailAt = firstFailAt,
        lastFailAt = lastFailAt,
        lastOkAt = lastOkAt,
        reason = reason?.name,
        kept = kept,
        hidden = hidden,
    )

    private object K {
        val at = longPreferencesKey("finished_at")
        val outcome = stringPreferencesKey("outcome")
        val checked = intPreferencesKey("checked")
        val working = intPreferencesKey("working")
        val failed = intPreferencesKey("failed")
        val unsure = intPreferencesKey("unsure")
        val hidden = intPreferencesKey("hidden")
        val restored = intPreferencesKey("restored")
    }

    private companion object {
        const val MAX_DEPTH = 2
    }
}
