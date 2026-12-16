package com.tunedplayer.app.data

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive

/**
 * Joins two versions of the sync copy that both changed since they last agreed (docs/decisions/accounts.md, "Playlists
 * and settings on the website"): this device's and the backup's, which the website or another device changed. Melvin,
 * 2026-11-20: the website should do "everything that the android app can do, and it should sync with the app and vice
 * versa". Whole-copy "newer wins" would let a TV that only added to its watch history wipe a playlist just added on the
 * website, so the copy is joined part by part against [base], the version both last agreed on: a part only one side
 * changed takes that side, and only a part both changed falls back to the newer side. Playlists, settings, intros and
 * profiles are joined item by item, so adding a playlist on the website and changing a setting on the TV both stay.
 */
object CopyMerge {
    /** Marks a copy the website made from nothing: it holds only playlists and settings, so it joins on an empty base. */
    const val PARTIAL = "partial"

    /**
     * The joined copy. [remoteWins] decides a part both sides changed differently: true when the backup's change is the
     * newer one (or this device has never synced, which takes the backup over a fresh device's defaults).
     */
    fun merge(
        base: JsonObject,
        local: JsonObject,
        remote: JsonObject,
        remoteWins: Boolean,
    ): JsonObject {
        val keys = (local.keys + remote.keys + base.keys) - PARTIAL
        val out = LinkedHashMap<String, JsonElement>()
        for (key in keys) {
            val joined =
                pick(empty(base[key]), empty(local[key]), empty(remote[key]), remoteWins) { b, l, r ->
                    when (key) {
                        "playlists" -> keyed(b, l, r, remoteWins, ::playlistKey)
                        "profiles" -> keyed(b, l, r, remoteWins, ::idKey) { bi, li, ri -> mergeProfile(bi, li, ri, remoteWins) }
                        "settings", "intros" -> fields(b as? JsonObject, l as? JsonObject, r as? JsonObject, remoteWins)
                        "hiddenChannels" -> keyedArrays(b, l, r, remoteWins, ::itemIdKey)
                        "seriesRules" -> keyed(b, l, r, remoteWins, ::idKey) { _, li, ri -> newerRule(li, ri, remoteWins) }
                        else -> if (remoteWins) r else l
                    }
                }
            // A missing nullable collection means an older copy that leaves this device alone.
            // Preserve an explicit clear so applying the merge cannot bring the last entry back.
            val value = joined ?: clearedCollection(key, base, local, remote)
            if (value != null) out[key] = value
        }
        return JsonObject(out)
    }

    private fun clearedCollection(
        key: String,
        vararg copies: JsonObject,
    ): JsonElement? = when (key) {
        "groupMerges", "guideFixes" -> JsonArray(emptyList()).takeIf { copies.any { it[key] is JsonArray } }
        "intros" -> JsonObject(emptyMap()).takeIf { copies.any { it[key] is JsonObject } }
        else -> null
    }

    /** Whether two copies hold the same, ignoring the website's [PARTIAL] mark and parts that are only empty. */
    fun same(
        a: JsonObject,
        b: JsonObject,
    ): Boolean = tidy(a) == tidy(b)

    private fun tidy(o: JsonObject) = o.filter { (k, v) -> k != PARTIAL && empty(v) != null }

    /** A saved playlist's identity, as `Credentials.samePlaylist` has it: the server, the username and the link. */
    private fun playlistKey(e: JsonElement) = listOf("server", "username", "playlistUrl").joinToString("\n") { e.field(it) }

    private fun idKey(e: JsonElement) = e.field("id")

    private fun itemIdKey(e: JsonElement) = e.field("itemId")

    private fun watchLaterKey(e: JsonElement) = e.field("key")

    private fun JsonElement.field(name: String): String = ((this as? JsonObject)?.get(name) as? JsonPrimitive)?.let {
        if (it is JsonNull) "" else it.jsonPrimitive.content
    } ?: ""

    private fun JsonElement.longField(name: String): Long? = field(name).toLongOrNull()

    /** Joins one profile field by field so watch progress, favourites, lists and seen episodes from both devices stay. */
    private fun mergeProfile(
        b: JsonElement?,
        l: JsonElement,
        r: JsonElement,
        remoteWins: Boolean,
    ): JsonElement {
        if (l !is JsonObject || r !is JsonObject) return if (remoteWins) r else l
        val base = b as? JsonObject
        val keys = (l.keys + r.keys + base.orEmpty().keys).distinct()
        val out = LinkedHashMap<String, JsonElement>()
        for (key in keys) {
            val joined =
                pick(empty(base?.get(key)), empty(l[key]), empty(r[key]), remoteWins) { bf, lf, rf ->
                    mergeProfileField(key, bf, lf, rf, remoteWins)
                }
            if (joined != null) out[key] = joined
        }
        return JsonObject(out)
    }

    private fun mergeProfileField(
        key: String,
        b: JsonElement?,
        l: JsonElement,
        r: JsonElement,
        remoteWins: Boolean,
    ): JsonElement? = when (key) {
        "history" -> keyedArrays(b, l, r, remoteWins, ::itemIdKey) { _, li, ri -> newerHistory(li, ri, remoteWins) }
        "favourites", "seen" -> keyedArrays(b, l, r, remoteWins, ::itemIdKey)
        "watchLater" -> keyedArrays(b, l, r, remoteWins, ::watchLaterKey)
        "lists" -> keyedArrays(b, l, r, remoteWins, ::idKey) { bi, li, ri -> mergeList(bi, li, ri, remoteWins) }
        else -> if (remoteWins) r else l
    }

    private fun mergeList(
        b: JsonElement?,
        l: JsonElement,
        r: JsonElement,
        remoteWins: Boolean,
    ): JsonElement {
        if (l !is JsonObject || r !is JsonObject) return if (remoteWins) r else l
        val base = b as? JsonObject
        val keys = (l.keys + r.keys + base.orEmpty().keys).distinct()
        val out = LinkedHashMap<String, JsonElement>()
        for (key in keys) {
            val joined =
                pick(empty(base?.get(key)), empty(l[key]), empty(r[key]), remoteWins) { bf, lf, rf ->
                    when (key) {
                        "items" -> keyedArrays(bf, lf, rf, remoteWins, ::itemIdKey)
                        else -> if (remoteWins) rf else lf
                    }
                }
            if (joined != null) out[key] = joined
        }
        return JsonObject(out)
    }

    /** When both devices updated the same title's watch position, the more recent watch time wins. */
    private fun newerHistory(
        l: JsonElement,
        r: JsonElement,
        remoteWins: Boolean,
    ): JsonElement {
        val lt = l.longField("watchedAt")
        val rt = r.longField("watchedAt")
        return when {
            lt != null && rt != null && lt != rt -> if (rt > lt) r else l
            else -> if (remoteWins) r else l
        }
    }

    /** When two devices changed the same series recording rule, the later change wins ([SeriesRuleStore]). */
    private fun newerRule(
        l: JsonElement,
        r: JsonElement,
        remoteWins: Boolean,
    ): JsonElement {
        val lt = l.longField("updatedAt")
        val rt = r.longField("updatedAt")
        return when {
            lt != null && rt != null && lt != rt -> if (rt > lt) r else l
            else -> if (remoteWins) r else l
        }
    }

    /** The three-way rule: equal sides agree, one side unchanged takes the other, and both changed asks [conflict]. */
    private inline fun pick(
        b: JsonElement?,
        l: JsonElement?,
        r: JsonElement?,
        remoteWins: Boolean,
        conflict: (JsonElement?, JsonElement, JsonElement) -> JsonElement?,
    ): JsonElement? = when {
        l == r -> l

        l == b -> r

        r == b -> l

        // One side removed a part the other changed: the newer change stands.
        l == null || r == null -> if (remoteWins) r else l

        else -> conflict(b, l, r)
    }

    private fun keyedArrays(
        b: JsonElement?,
        l: JsonElement?,
        r: JsonElement?,
        remoteWins: Boolean,
        key: (JsonElement) -> String,
        conflict: (JsonElement?, JsonElement, JsonElement) -> JsonElement = { _, li, ri -> if (remoteWins) ri else li },
    ): JsonElement? {
        if (l !is JsonArray || r !is JsonArray) return if (remoteWins) r else l
        return keyed(b, l, r, remoteWins, key, conflict)
    }

    /** Lists of items with an identity: each item joined on its own; the backup's order, then this device's additions. */
    private fun keyed(
        b: JsonElement?,
        l: JsonElement?,
        r: JsonElement?,
        remoteWins: Boolean,
        key: (JsonElement) -> String,
        conflict: (JsonElement?, JsonElement, JsonElement) -> JsonElement = { _, li, ri -> if (remoteWins) ri else li },
    ): JsonElement? {
        val base = (b as? JsonArray).orEmpty().associateBy(key)
        val local = (l as? JsonArray).orEmpty().associateBy(key)
        val remote = (r as? JsonArray).orEmpty().associateBy(key)
        val order = (remote.keys + local.keys + base.keys).distinct()
        val items = order.mapNotNull { k -> pick(base[k], local[k], remote[k], remoteWins) { bi, li, ri -> conflict(bi, li, ri) } }
        return if (items.isEmpty()) null else JsonArray(items)
    }

    /** Maps (settings by key, intros by show): each entry joined on its own. */
    private fun fields(
        b: JsonObject?,
        l: JsonObject?,
        r: JsonObject?,
        remoteWins: Boolean,
    ): JsonElement? {
        val keys = (r.orEmpty().keys + l.orEmpty().keys + b.orEmpty().keys).toSortedSet()
        val out = LinkedHashMap<String, JsonElement>()
        for (k in keys) {
            pick(b?.get(k), l?.get(k), r?.get(k), remoteWins) { _, li, ri -> if (remoteWins) ri else li }?.let { out[k] = it }
        }
        return if (out.isEmpty()) null else JsonObject(out)
    }

    /** A part left out, null, or empty counts as one thing: the app leaves empty lists out of its copy. */
    private fun empty(e: JsonElement?): JsonElement? = when (e) {
        null, JsonNull -> null
        is JsonArray -> e.takeIf { it.isNotEmpty() }
        is JsonObject -> e.takeIf { it.isNotEmpty() }
        else -> e
    }
}
