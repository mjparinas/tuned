package com.tunedplayer.app.data.db

import androidx.sqlite.db.SimpleSQLiteQuery

/** Leaves room for scalar arguments on SQLite builds limited to 999 variables. */
internal const val SQL_ID_BATCH = 900

/**
 * Bind named arguments for raw browse and search queries. Short lists expand to one parameter per key,
 * long lists share a table expression, and empty lists match nothing, just as with Room.
 */
object SqlArgs {
    fun query(
        text: String,
        args: Map<String, Any?>,
    ): SimpleSQLiteQuery {
        val (sql, values) = bind(text, args)
        return SimpleSQLiteQuery(sql, values)
    }

    /** The SQL with `?` in place of each parameter, and the values in their order. */
    fun bind(
        sql: String,
        args: Map<String, Any?>,
    ): Pair<String, Array<Any?>> {
        val out = StringBuilder(sql.length + 32)
        val values = ArrayList<Any?>()
        val lists = largeLists(args, values)
        if (lists.isNotEmpty()) out.append("WITH RECURSIVE ").append(lists.values.joinToString()).append(' ')
        var i = 0
        while (i < sql.length) {
            val c = sql[i]
            when {
                c == '\'' -> {
                    i = copyLiteral(sql, i, out)
                }

                c == ':' && i + 1 < sql.length && sql[i + 1].isLetter() -> {
                    var end = i + 1
                    while (end < sql.length && (sql[end].isLetterOrDigit() || sql[end] == '_')) end++
                    val name = sql.substring(i + 1, end)
                    require(args.containsKey(name)) { "No value for :$name" }
                    when (val value = args[name]) {
                        is Collection<*> -> {
                            if (name in lists) {
                                out.append("SELECT value FROM args_").append(name).append(" WHERE value IS NOT NULL")
                            } else {
                                value.forEachIndexed { n, v ->
                                    if (n > 0) out.append(',')
                                    out.append('?')
                                    values += plain(v)
                                }
                            }
                        }

                        else -> {
                            out.append('?')
                            values += plain(value)
                        }
                    }
                    i = end
                }

                else -> {
                    out.append(c)
                    i++
                }
            }
        }
        return out.toString() to values.toTypedArray()
    }

    // Live TV uses the same quick keys seven times. Split long string lists once in SQL, in bounded chunks
    // so the substring work stays linear and Android 8's 999-variable limit covers even very large catalogues.
    private const val CHUNK = 32
    private const val MAX_CHUNKS = 128

    private fun largeLists(
        args: Map<String, Any?>,
        values: MutableList<Any?>,
    ): Map<String, String> = buildMap {
        for ((name, list) in args) {
            if (list !is Collection<*> || list.size <= CHUNK) continue
            val ids = list.all { it is Long }
            if (!ids && list.any { it !is String }) continue
            require(name.matches(Regex("[a-zA-Z][a-zA-Z0-9_]*")))
            val keys = list.map { it.toString() }
            // Escape the separator and the escape marker. Decode in the opposite order.
            // Keep space for other lists and scalar parameters even with tens of thousands of keys.
            val seeds =
                keys.chunked(maxOf(CHUNK, keys.size / MAX_CHUNKS + 1)).joinToString { chunk ->
                    values.add(chunk.joinToString("|", postfix = "|") { it.replace("%", "%25").replace("|", "%7C") })
                    "(NULL, ?)"
                }
            val split = "instr(rest, '|')"
            val key = "substr(rest, 1, $split - 1)"
            val decoded = if (ids) "CAST($key AS INTEGER)" else "replace(replace($key, '%7C', '|'), '%25', '%')"
            put(
                name,
                "args_$name(value, rest) AS (VALUES $seeds UNION ALL " +
                    "SELECT $decoded, " +
                    "substr(rest, $split + 1) FROM args_$name WHERE rest != '')",
            )
        }
    }

    /** Copies a quoted literal ('it''s' included) as it is, so a colon inside one ('g:0:') is never a parameter. */
    private fun copyLiteral(
        sql: String,
        start: Int,
        out: StringBuilder,
    ): Int {
        out.append('\'')
        var i = start + 1
        while (i < sql.length) {
            out.append(sql[i])
            if (sql[i] == '\'') {
                if (i + 1 < sql.length && sql[i + 1] == '\'') {
                    out.append('\'')
                    i += 2
                    continue
                }
                return i + 1
            }
            i++
        }
        return i
    }

    private fun plain(value: Any?): Any? = when (value) {
        is Boolean -> if (value) 1L else 0L
        is Int -> value.toLong()
        else -> value
    }
}
