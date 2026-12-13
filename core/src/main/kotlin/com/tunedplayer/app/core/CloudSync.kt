package com.tunedplayer.app.core

import java.security.MessageDigest

/**
 * The rules of keeping a phone and a TV the same through the backup in the Tuned account (docs/decisions/accounts.md):
 * what one run does. Plain Kotlin so it is tested without a device.
 */
object CloudSync {
    enum class Step { NOTHING, PULL, PUSH }

    /**
     * What one run does, from three fingerprints of the synced copy: [local] (this device now), [synced] (what this
     * device last sent or took, null before the first run) and [remote] (what the backup holds, null when there is none).
     * Only one side changed: it wins. Both changed: the newer change wins, [remoteChangedAt] against [localChangedAt]
     * (when this device first saw its own change).
     */
    fun decide(
        local: String,
        synced: String?,
        remote: String?,
        remoteChangedAt: Long,
        localChangedAt: Long,
    ): Step {
        if (remote == null) return Step.PUSH
        if (local == remote) return Step.NOTHING
        // First run on this device with a backup already there: take it rather than overwrite another device's.
        if (synced == null) return Step.PULL
        val localChanged = local != synced
        val remoteChanged = remote != synced
        return when {
            localChanged && !remoteChanged -> Step.PUSH
            !localChanged -> Step.PULL
            remoteChangedAt > localChangedAt -> Step.PULL
            else -> Step.PUSH
        }
    }

    /**
     * The backup's version from the server's answer: its own `X-Backup-Version` header first, then the ETag. Vercel
     * compresses the answer and so turns the ETag `"5"` into the weak `W/"5"`; read as a plain number that was null, so
     * every save went on top of version 0 and was turned down as a conflict, run after run (2026-11-21). Null when
     * neither header holds a version.
     */
    fun backupVersion(
        header: String?,
        etag: String?,
    ): Int? = sequenceOf(header, etag).firstNotNullOfOrNull { value ->
        value
            ?.trim()
            ?.removePrefix("W/")
            ?.trim('"')
            ?.takeIf { it.length in 1..MAX_VERSION_DIGITS && it.all(Char::isDigit) }
            ?.toInt()
    }

    private const val MAX_VERSION_DIGITS = 9

    /** A fingerprint of the synced copy (SHA-256), stored with the backup to tell whether it changed. */
    fun fingerprint(plain: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(plain).joinToString("") { "%02x".format(it) }

    /**
     * How often an unfinished film or episode is pushed to the account while it still plays (mid-watch), so a pause on
     * the phone can resume on the TV without waiting for the player to close. 45 s was measured against the previous
     * 2 min: enough headroom under the account's 120 uploads/hour, and close enough to feel instant (2026-12-12).
     */
    const val PROGRESS_SYNC_EVERY_MS = 45_000L

    /** A last sync within this window reads as "Synced just now" / "Backed up just now" in the quiet UI. */
    const val JUST_NOW_MS = 60_000L

    /** True when [lastSyncAt] is recent enough to say the devices are in step without a clock stamp. */
    fun justNow(
        lastSyncAt: Long,
        now: Long,
    ): Boolean = lastSyncAt > 0L && now - lastSyncAt in 0 until JUST_NOW_MS
}
