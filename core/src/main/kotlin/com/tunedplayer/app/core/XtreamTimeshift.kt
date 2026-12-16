package com.tunedplayer.app.core

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * A recording on a catch-up channel: [minutes] from [startMs], which the server reads in its own time zone
 * ([zone], from the account answer).
 */
fun XtreamUrls.timeshift(
    server: String,
    username: String,
    password: String,
    streamId: String,
    startMs: Long,
    minutes: Int,
    zone: ZoneId,
): String {
    // Locale.ROOT: the device language must not turn the date into Eastern Arabic digits, which the server 404s.
    val start = DateTimeFormatter.ofPattern("yyyy-MM-dd:HH-mm", Locale.ROOT).format(Instant.ofEpochMilli(startMs).atZone(zone))
    return "${normalizeServer(server)}/timeshift/${enc(username)}/${enc(password)}/$minutes/$start/$streamId.ts"
}
