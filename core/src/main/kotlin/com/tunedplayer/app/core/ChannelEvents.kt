package com.tunedplayer.app.core

import java.time.DateTimeException
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import kotlin.math.abs

/**
 * Live events read from a channel's own name when the guide lists none for it (docs/decisions/events.md). Providers
 * rename event slots before each event ("PPV 7: UFC 312 10PM ET", "US| NHL 05: Leafs vs Canucks @ 7:00 PM EST",
 * "US (Paramount 006) | Liverpool vs. AFC Bournemouth (2026-12-16 15:00:00)", "DAZN 3 | Canelo vs Crawford Sat 9PM ET",
 * "End | Rockets vs. Nuggets | all | 21-11-2026 | 00:00 (GMT) | …", "(Apple) (MLS) 002 | New England vs. Philadelphia …")
 * and follow no one format, so this takes the slot label and country off the front, reads a time (with its date,
 * weekday and zone, if any) from anywhere in the name, and keeps what is left when [Events.isEvent] says it names an
 * event. A name that says nothing ("PPV 7", "NFL 01 -- No Event --") is no event.
 *
 * Only java.time that Android 8.0 has (minSdk 26).
 */
object ChannelEvents {
    /** A sports or pay-per-view channel, for [find]. */
    data class Channel(
        val itemId: Long,
        val name: String,
    )

    /** What a channel's name says: the event and, when the name gives one, when it starts. */
    data class Named(
        val title: String,
        val start: Long?,
    )

    /** How long an event read from a name lasts, since the name gives only its start. */
    const val LENGTH_MS = 3 * 3_600_000L

    /**
     * Reads [name]. A time without a zone is in [zone] (Settings › Guide › Time zone); a time without a date is the one
     * first that hasn't ended by [now]; a weekday alone is the next such day. Throws [DateTimeException] for a date
     * that doesn't exist ("2/30"); [find] skips those.
     */
    fun parse(
        name: String,
        now: Long,
        zone: ZoneId,
    ): Named? {
        // Most channels ("Sky Sports 1") can't name an event: one look instead of every rule below.
        if (!hint.containsMatchIn(name)) return null
        var text = " " + quality.replace(name, " ") + " "
        var start: Long? = null
        // Full ISO / SQL datetimes first ("(2026-12-16 15:00:00)", "2026-12-16T15:00:00Z"). The clock regex alone
        // rejects times with seconds because of its digit look-ahead, so Paramount-style names used to stay "No time".
        while (true) {
            val iso = isoDateTime.find(text) ?: break
            if (start == null) start = isoStart(iso, zone)
            val range = parenAround(text, iso.range)
            text = text.substring(0, range.first) + " | " + text.substring(range.last + 1)
        }
        val first = time.find(text)
        if (first != null) {
            if (start == null) start = startOf(text, first, now, zone)
            // Remove every time and its date, weekday and zone ("7PM ET / 4PM PT").
            while (true) {
                val t = time.find(text) ?: break
                val range = chunk(text, t)
                text = text.substring(0, range.first) + " | " + text.substring(range.last + 1)
            }
        }
        text = trailingDate.replace(text, " ")
        val (stripped, split) = strip(text)
        var title = preferEventSegment(stripped)
        title = trailingNetwork.replace(title, " ")
        title = trailingAt.replace(title, " ")
        title = edges.replace(emptyBrackets.replace(title, " "), "").replace(spaces, " ").trim()
        if (title.length < MIN_TITLE) return null
        if (isSlot(title)) return null
        if (!Events.isEvent(title)) return null
        // A plain channel name ("Sky Sports Golf Open") only counts with a time, a slot label or a match.
        if (start == null && !split && !match.containsMatchIn(title)) return null
        return Named(Events.clean(title), start)
    }

    /**
     * The events named by [channels] whose guide lists none. Events that ended before [now] or start after [to] are
     * left out. Mistakes in one name never stop the others.
     */
    fun find(
        channels: List<Channel>,
        now: Long,
        to: Long,
        zone: ZoneId,
    ): List<Pair<Long, Named>> = channels.mapNotNull { c ->
        val named =
            try {
                parse(c.name, now, zone)
            } catch (_: DateTimeException) {
                // A date that doesn't exist ("2/30"): skip this name, keep the rest.
                null
            }
        when {
            named == null -> null
            named.start != null && (named.start + LENGTH_MS <= now || named.start >= to) -> null
            else -> c.itemId to named
        }
    }

    /**
     * What [Events.isEvent] needs somewhere in a title, looser than its rules because the rules see the name with parts
     * taken out. Anything added to those rules is added here.
     */
    private val hint =
        Regex(
            """@|(?<!\p{L})(?:vs?|at)(?!\p{L})|ufc|fight|ppv|per[- ]view|prix|gp|bowl|cup|series|final|playoff|championship|open|""" +
                """derby|classic|wrestlemania|main card|prelims|undercard|boxing""",
            RegexOption.IGNORE_CASE,
        )

    // Full datetime: "2026-12-16 15:00:00", "2026-12-16T15:00", optional Z / ±offset. Seconds optional.
    private val isoDateTime =
        Regex(
            """(?<![\d])(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?(?![\d])""",
        )

    // A time: "10PM", "10:30 pm", "7p", "19:30", "19h30", "19:30:00". Not a score or a number inside a word.
    // Character classes must not start with "[:": Android's ICU treats that as a POSIX class and throws
    // PatternSyntaxException ("Incorrect Unicode property") — so "[.:]" / "[h:]", never "[:.]" / "[:h]".
    private val time =
        Regex(
            """(?<![\d:./])(?:(1[0-2]|0?[1-9])(?:[.:]([0-5]\d))?(?::([0-5]\d))?\s?(a\.m\.|p\.m\.|am|pm|a|p)(?![\p{L}\d])""" +
                """|([01]?\d|2[0-3])[h:]([0-5]\d)(?::([0-5]\d))?(?![\d]))""",
            RegexOption.IGNORE_CASE,
        )

    private const val WEEKDAY =
        """(?:mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday)\.?"""
    private const val MONTH =
        """(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|""" +
            """nov|november|dec|december)\.?"""

    // ISO yyyy-MM-dd, European dd-MM-yyyy (End|…|21-11-2026|), and US slash dates.
    private const val DATE =
        """(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}-\d{4}|\d{1,2}/\d{1,2}(?:/\d{2,4})?|""" +
            """\d{1,2}(?:st|nd|rd|th)?\s+$MONTH|$MONTH\s+\d{1,2}(?:st|nd|rd|th)?)"""
    private const val ZONE =
        """(?:et|est|edt|ct|cst|cdt|mt|mst|mdt|pt|pst|pdt|(?-i:AT)|ast|adt|gmt|utc|bst|uk|cet|cest|aest|aedt)"""

    // What sits right before a time: its weekday and date, and "@", "at", "on", commas.
    private val before = Regex("""(?:(?<![\p{L}\d])(?:$WEEKDAY|$DATE|@|at|on)[\s,|\-]*)+$""", RegexOption.IGNORE_CASE)

    // What sits right after it: its zone, then perhaps a date ("9PM ET Sat 9/13").
    private val after =
        Regex("""^\s*(?:\(?$ZONE\)?(?![\p{L}]))?(?:[\s,]*(?:$WEEKDAY|$DATE)(?![\p{L}\d]))*""", RegexOption.IGNORE_CASE)

    private val zoneWord = Regex("""(?<![\p{L}])$ZONE(?![\p{L}])""", RegexOption.IGNORE_CASE)
    private val weekdayWord = Regex("""(?<![\p{L}])$WEEKDAY(?![\p{L}])""", RegexOption.IGNORE_CASE)
    private val isoDate = Regex("""(\d{4})-(\d{1,2})-(\d{1,2})""")
    private val dmyDate = Regex("""(\d{1,2})-(\d{1,2})-(\d{4})""")
    private val slashDate = Regex("""(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?""")
    private val dayMonth = Regex("""(\d{1,2})(?:st|nd|rd|th)?\s+($MONTH)""", RegexOption.IGNORE_CASE)
    private val monthDay = Regex("""($MONTH)\s+(\d{1,2})""", RegexOption.IGNORE_CASE)

    // A date left at the end of an untimed name ("UFC 312 (Feb 8)").
    private val trailingDate = Regex("""[(\[]?\s*(?:$WEEKDAY\s*)?$DATE\s*[)\]]?\s*$""", RegexOption.IGNORE_CASE)

    private val quality =
        Regex("""[(\[](?:hd|fhd|uhd|sd|4k|hevc|h265|backup|vip)[)\]]|\b(?:fhd|uhd|hevc|h265)\b""", RegexOption.IGNORE_CASE)

    // Where a slot label or country ends and the event begins. "|" before ":" so the class doesn't start with "[:".
    private val separator = Regex("""\s*(?:[|»▎┃•:]|\s[-–—]+\s|^[-–—]+\s|\s[-–—]+$)\s*""")

    // "PPV 7", "NHL 05", "ESPN+ 12", "Event #3": a slot, not an event. "UFC 312" is an event.
    private val slot =
        Regex(
            """^(?!(?:ufc|bellator|pfl|one|rizin|wwe|aew|ksw|cage warriors)\b)[\p{L}+&.' ]{1,24}?\s*#?\d{1,3}$""",
            RegexOption.IGNORE_CASE,
        )
    private val country = Regex("""^(?:[A-Z]{2,3}|USA|LATAM|VIP|4K)$""")

    /**
     * "US (Paramount 05)", "CA (TSN+ 02)", "US (P+)": IPTV country plus a stream-brand tag. Allowlisted countries so
     * titles like "FBI (5) …" are not eaten. Paren must look like a brand (letter plus a digit or +).
     */
    private const val COUNTRY_CODES =
        """(?:US|UK|CA|AU|FR|DE|ES|IT|NL|SE|NO|DK|BR|MX|AR|IN|IE|NZ|PT|CH|AT|BE|PL|TR|JP|KR|CN|USA|LATAM|EU|EN)"""

    private val countryTagged = Regex("""^$COUNTRY_CODES\s*\(([^)]{1,48})\)$""")

    /** Leading "US (P+) " with only a space before the event (no pipe) — common on Paramount+/P+ slots. */
    private val countryTaggedLeading = Regex("""^$COUNTRY_CODES\s*\(([^)]{1,48})\)\s+""")

    /** "(Victory+ 001)", "(Fanatiz 01)", "(MX) (VIX 01)", "(Apple) (MLS) 002" — platform tags before the event. */
    private val platformSlot = Regex("""^(?:\([A-Za-z][^)]{0,39}\)\s*)+(?:\d{1,3})?$""")

    /** "End | …", "Next | …", "Live | …" status chips on 8K-exclusive style names. */
    private val statusLabel = Regex("""^(?i:end(?:ed)?|next|live|now|upcoming)$""")

    /** "Fotboll:", "Basket:", "Övrigt - Fotboll:" language sport labels before the match. */
    private val sportLang =
        Regex(
            """^(?i:(?:ö?vrigt|ovrigt)\s*-\s*)?(?:fotboll|basket|bandy|ishockey|hockey|handboll|tennis|football|soccer|""" +
                """baseball|boxing|rugby|cricket)$""",
        )

    /**
     * Trailing ":Expressen 02", ":MAX FR 01" network tags left after an ISO stamp is removed. Must end with a slot
     * number so "Week 6: New York Slice vs. Atlanta Blazers" is not eaten.
     */
    private val trailingNetwork = Regex("""\s*:\s*[A-Za-z][A-Za-z0-9 .+-]{0,24}\d{1,3}\s*$""")
    private val trailingAt = Regex("""\s*@\s*$""")

    /** Pipe segments that are metadata, not the fixture title. */
    private val metaSegment =
        Regex(
            """(?i)^(?:all|exclusive|\d+k(?:\s+exclusive)?|(?:fr|en|es|de|pt)\s*:.*|max\s+fr.*|expressen.*|spanish|english|""" +
                """em\s+portugu[eê]s|multiview|portugu[eê]s)$""",
        )

    private val match = Regex("""\S\s(vs?\.?|@|at)\s\S""", RegexOption.IGNORE_CASE)
    private val edges = Regex("""^[\s|:,@\-–—»▎┃•/]+|[\s|:,@\-–—»▎┃•/(\[]+$""")

    /** The span of [t]'s time with its weekday, date and zone around it. */
    private fun chunk(
        text: String,
        t: MatchResult,
    ): IntRange {
        val lead = before.find(text.substring(0, t.range.first))
        val from = lead?.range?.first ?: t.range.first
        val tail = after.find(text.substring(t.range.last + 1))
        val to = t.range.last + (tail?.value?.length ?: 0)
        return from..to
    }

    private fun startOf(
        text: String,
        t: MatchResult,
        now: Long,
        localZone: ZoneId,
    ): Long? {
        val g = t.groupValues
        val local =
            if (g[4].isNotEmpty()) {
                val h = g[1].toInt()
                if (h !in 1..12) return null
                val pm = g[4].startsWith("p", ignoreCase = true)
                LocalTime.of((h % 12) + if (pm) 12 else 0, g[2].ifEmpty { "0" }.toInt())
            } else {
                LocalTime.of(g[5].toInt(), g[6].toInt())
            }
        val range = chunk(text, t)
        val around = text.substring(range.first, range.last + 1)
        val zone = zoneWord.find(text.substring(t.range.last + 1, range.last + 1))?.let { zoneOf(it.value) } ?: localZone
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val date = dateIn(around, today)
        if (date != null) return ZonedDateTime.of(date, local, zone).toInstant().toEpochMilli()
        val weekday = weekdayWord.find(around)?.let { dayOf(it.value) }
        // The first such time that hasn't ended: a name is renamed for what's on or coming up.
        val days = if (weekday != null) (-1L..7L) else (-1L..1L)
        return days
            .map { today.plusDays(it) }
            .filter { weekday == null || it.dayOfWeek == weekday }
            .map { ZonedDateTime.of(it, local, zone).toInstant().toEpochMilli() }
            .firstOrNull { it + LENGTH_MS > now }
    }

    /** Epoch millis for an [isoDateTime] match; Z / ±offset when present, otherwise [localZone]. */
    private fun isoStart(
        match: MatchResult,
        localZone: ZoneId,
    ): Long {
        val g = match.groupValues
        val date = LocalDate.of(g[1].toInt(), g[2].toInt(), g[3].toInt())
        val local = LocalTime.of(g[4].toInt(), g[5].toInt(), g[6].ifEmpty { "0" }.toInt())
        val zone: ZoneId =
            when (val offset = g[7]) {
                "" -> localZone
                "Z", "z" -> ZoneOffset.UTC
                else -> ZoneOffset.of(offset)
            }
        return ZonedDateTime.of(date, local, zone).toInstant().toEpochMilli()
    }

    /** Widen [range] to include wrapping parentheses so "(2026-12-16 15:00:00)" comes off cleanly. */
    private fun parenAround(
        text: String,
        range: IntRange,
    ): IntRange {
        var from = range.first
        var to = range.last
        if (from > 0 && text[from - 1] == '(') from--
        if (to + 1 < text.length && text[to + 1] == ')') to++
        return from..to
    }

    /** A date written in [text], in the year that puts it nearest [today]. */
    private fun dateIn(
        text: String,
        today: LocalDate,
    ): LocalDate? {
        isoDate.find(text)?.let { m ->
            return LocalDate.of(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt())
        }
        // European dd-MM-yyyy on End/Next/Live rows ("21-11-2026") — after ISO so yyyy-MM-dd stays unambiguous.
        dmyDate.find(text)?.let { m ->
            val day = m.groupValues[1].toInt()
            val month = m.groupValues[2].toInt()
            val year = m.groupValues[3].toInt()
            if (month in 1..12 && day in 1..31) return LocalDate.of(year, month, day)
        }
        val (month, day, year) =
            slashDate.find(text)?.let { m ->
                val a = m.groupValues[1].toInt()
                val b = m.groupValues[2].toInt()
                val y =
                    m.groupValues[3]
                        .takeIf { it.isNotEmpty() }
                        ?.toInt()
                        ?.let { if (it < 100) 2000 + it else it }
                // Month first, as North American providers write it, unless that can't be a month.
                if (a > 12) Triple(b, a, y) else Triple(a, b, y)
            } ?: dayMonth.find(text)?.let { m -> Triple(monthOf(m.groupValues[2]), m.groupValues[1].toInt(), null) }
                ?: monthDay.find(text)?.let { m -> Triple(monthOf(m.groupValues[1]), m.groupValues[2].toInt(), null) }
                ?: return null
        if (month !in 1..12 || day !in 1..31) return null
        if (year != null) return LocalDate.of(year, month, day)
        return (today.year - 1..today.year + 1)
            .mapNotNull { y -> if (day <= YearMonth.of(y, month).lengthOfMonth()) LocalDate.of(y, month, day) else null }
            .minByOrNull { abs(it.toEpochDay() - today.toEpochDay()) }
            ?: throw DateTimeException("No $month/$day in any year")
    }

    /** Takes the country and slot label off the front. Whether one came off says the name was written as "slot: event". */
    private fun strip(text: String): Pair<String, Boolean> {
        var rest = edges.replace(text.trim(), "")
        var split = false
        while (true) {
            val step = stripOnce(rest) ?: break
            rest = step.rest
            split = split || step.split
        }
        return edges.replace(emptyBrackets.replace(rest, " "), "").replace(spaces, " ") to split
    }

    private data class StripStep(
        val rest: String,
        val split: Boolean,
    )

    /** One strip pass: leading country tag, separator label, or soft colon lead-in. Null when nothing more comes off. */
    private fun stripOnce(rest: String): StripStep? {
        // "US (P+) Liverpool vs …" — country tag with only a space, no pipe.
        val leading = countryTaggedLeading.find(rest)
        if (leading != null && looksLikeStreamTag(leading.groupValues[1])) {
            val right = rest.substring(leading.range.last + 1).trim()
            if (right.length >= MIN_TITLE) return StripStep(right, split = false)
        }
        val sep = separator.find(rest) ?: return null
        if (sep.range.first == 0) return StripStep(rest.substring(sep.range.last + 1), split = false)
        val left = rest.substring(0, sep.range.first).trim()
        val right = rest.substring(sep.range.last + 1).trim()
        val slot = isSlot(left)
        val platform = isPlatformSlot(left)
        if (isStripLabel(left, slot, platform) && right.length >= MIN_TITLE) {
            // A country or "Sky Sports" off the front says nothing; "PPV 7:" / platform slots say an event follows.
            return StripStep(right, split = slot || platform)
        }
        // "THSCA Game of the Week : Frisco Lone Star at Melissa" — descriptive lead-in before the match.
        val softColon =
            ':' in sep.value &&
                right.length >= MIN_TITLE &&
                !match.containsMatchIn(left) &&
                match.containsMatchIn(right)
        return if (softColon) StripStep(right, split = false) else null
    }

    private fun isStripLabel(
        left: String,
        slot: Boolean,
        platform: Boolean,
    ): Boolean = slot ||
        statusLabel.matches(left) ||
        sportLang.matches(left) ||
        isCountryTagged(left) ||
        platform ||
        country.matches(left) ||
        (EventChannels.matches(left, "") && !Events.isEvent(left))

    /**
     * When pipes remain after times are removed ("Rockets vs. Nuggets | all | | 8K EXCLUSIVE | FR: …"), keep the
     * fixture segment and drop the metadata tails.
     */
    private fun preferEventSegment(title: String): String {
        val pipeBest =
            if ('|' !in title) {
                title
            } else {
                val parts =
                    title
                        .split('|')
                        .map { edges.replace(it.trim(), "").replace(spaces, " ").trim() }
                        .filter { it.length >= MIN_TITLE }
                when {
                    parts.isEmpty() -> {
                        title
                    }

                    parts.size == 1 -> {
                        parts[0]
                    }

                    else -> {
                        parts.firstOrNull { match.containsMatchIn(it) && Events.isEvent(it) }
                            ?: parts.firstOrNull { Events.isEvent(it) && !metaSegment.matches(it) }
                            ?: parts.firstOrNull { !metaSegment.matches(it) }
                            ?: parts.first()
                    }
                }
            }
        // "MLTT - Week 6: New York Slice vs. Atlanta Blazers" → keep the match after the colon.
        val colon = pipeBest.lastIndexOf(':')
        if (colon > 0) {
            val right = pipeBest.substring(colon + 1).trim()
            if (right.length >= MIN_TITLE && match.containsMatchIn(right) && Events.isEvent(right)) return right
        }
        return pipeBest
    }

    private fun isCountryTagged(text: String): Boolean {
        val m = countryTagged.matchEntire(text.trim()) ?: return false
        return looksLikeStreamTag(m.groupValues[1])
    }

    /** Paren content like "Paramount 006", "P+", "ESPN+ 14" — not bare numbers. */
    private fun looksLikeStreamTag(inside: String): Boolean {
        val t = inside.trim()
        if (t.isEmpty() || !t.any { it.isLetter() }) return false
        return t.any { it.isDigit() || it == '+' }
    }

    private fun isPlatformSlot(text: String): Boolean {
        val t = text.trim()
        if (!platformSlot.matches(t)) return false
        // Brand-ish: a +, a slot number, or two adjacent paren groups — not a lone "(L)".
        return '+' in t || t.any { it.isDigit() } || Regex("""\)\s*\(""").containsMatchIn(t)
    }

    private fun isSlot(text: String) = slot.matches(text) && !match.containsMatchIn(text)

    private val emptyBrackets = Regex("""[(\[][\s|,/\-]*[)\]]""")

    private val spaces = Regex("""\s{2,}""")

    private fun zoneOf(word: String): ZoneId = when (word.lowercase()) {
        "et", "est", "edt" -> ZoneId.of("America/New_York")
        "ct", "cst", "cdt" -> ZoneId.of("America/Chicago")
        "mt", "mst", "mdt" -> ZoneId.of("America/Denver")
        "pt", "pst", "pdt" -> ZoneId.of("America/Los_Angeles")
        "at", "ast", "adt" -> ZoneId.of("America/Halifax")
        "bst", "uk" -> ZoneId.of("Europe/London")
        "cet", "cest" -> ZoneId.of("Europe/Paris")
        "aest", "aedt" -> ZoneId.of("Australia/Sydney")
        else -> ZoneId.of("UTC")
    }

    private fun dayOf(word: String): DayOfWeek? {
        val w = word.lowercase().take(3)
        return DayOfWeek.entries.firstOrNull { it.name.lowercase().startsWith(w) }
    }

    private fun monthOf(word: String): Int {
        val w = word.lowercase().take(3)
        return listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec").indexOf(w) + 1
    }

    private const val MIN_TITLE = 4
}
