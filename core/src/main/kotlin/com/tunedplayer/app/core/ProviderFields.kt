package com.tunedplayer.app.core

/**
 * Numbers and 0/1 flags a panel sends as `3`, `"3"` or `"3.0"`. Some Xtream forks write every integer that way
 * (`tv_archive`, `tv_archive_duration`, `is_adult`, season and episode). A fractional part is truncated (`7.5` is 7).
 */
object ProviderFields {
    /** A whole number, or null when [text] is missing or not numeric. */
    fun whole(text: String?): Int? {
        val raw = text?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        raw.toIntOrNull()?.let { return it }
        val n = raw.toDoubleOrNull() ?: return null
        if (!n.isFinite()) return null
        return n.toInt()
    }

    /** True for `1` and `1.0`. `1.5` is not a flag. */
    fun one(text: String?): Boolean {
        val raw = text?.trim()?.takeIf { it.isNotEmpty() } ?: return false
        if (raw == "1") return true
        val n = raw.toDoubleOrNull() ?: return false
        return n == 1.0
    }
}
