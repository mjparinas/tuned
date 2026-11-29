package com.tunedplayer.app.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

/**
 * How a sync copy's playlists are applied on this device ([SyncCopyRepository.applyPlaylists]): which ones to keep,
 * whether to start one, and whether the one in use needs a refresh or a switch. Plain so it is tested without a device.
 *
 * An empty list in the backup must not wipe this device's network playlists (2026-11-29): the website refuses to remove
 * the last playlist, so an empty copy is almost always a bad or partial backup. Keeping what is here lets the next push
 * put them back. Playlist files stay local either way.
 */
object PlaylistSync {
    /** What to write and which login to start, if any. */
    data class Plan(
        /** Network playlists to save (files are kept beside them by the caller). */
        val network: List<Credentials>,
        /** Write this as the playlist in use ([CredentialStore.save]). */
        val saveInUse: Credentials? = null,
        /**
         * [saveInUse] signed this device in from nothing (or from a file-only playlist): start its first download. False
         * when the same playlist was only updated (new password or guide).
         */
        val signedIn: Boolean = false,
        /** The playlist in use was removed elsewhere: switch to this one. */
        val switchTo: Credentials? = null,
        /** The playlist in use changed password or guide elsewhere, or was kept after a removal with nothing else. */
        val refresh: Boolean = false,
        /** Nothing else to switch to: keep the removed-in-use playlist among the saved ones. */
        val rememberInUse: Boolean = false,
    ) {
        /** After this plan, the device has a network playlist it can open (Xtream, link, portal, media server). */
        val hasNetworkPlaylist: Boolean
            get() = network.isNotEmpty() || (saveInUse != null && saveInUse.kind != Credentials.Kind.File)
    }

    /**
     * [incoming] is the copy's playlists; [inUse] and [saved] are this device's now. Files in [saved] are ignored here
     * for the network list (the caller keeps them on disk).
     */
    fun plan(
        incoming: List<Credentials>,
        inUse: Credentials?,
        saved: List<Credentials>,
    ): Plan {
        val keptNetwork = saved.filter { it.kind != Credentials.Kind.File }
        // Empty backup: keep what this device already has rather than wiping it.
        val network = incoming.ifEmpty { keptNetwork }
        val first = network.firstOrNull()
        return when {
            (inUse == null || inUse.kind == Credentials.Kind.File) && first != null -> {
                Plan(network = network, saveInUse = first, signedIn = true)
            }

            inUse == null || inUse.kind == Credentials.Kind.File -> {
                Plan(network = network)
            }

            else -> {
                val match = network.firstOrNull { it.samePlaylist(inUse) }
                when {
                    match == null -> {
                        // Prefer another network playlist; a file is last resort (it can't leave this device).
                        val next = network.firstOrNull() ?: saved.firstOrNull { it.kind == Credentials.Kind.File }
                        Plan(
                            network = network,
                            switchTo = next,
                            rememberInUse = next == null,
                            // Kept alone after a removal elsewhere: still open it and download again.
                            refresh = next == null,
                        )
                    }

                    match != inUse -> {
                        val reload =
                            match.password != inUse.password ||
                                match.guideUrl != inUse.guideUrl ||
                                match.extraGuides.toSet() != inUse.extraGuides.toSet()
                        Plan(network = network, saveInUse = match, refresh = reload)
                    }

                    else -> {
                        Plan(network = network)
                    }
                }
            }
        }
    }

    /** Whether a sync copy's JSON holds at least one playlist. */
    fun hasPlaylists(plain: ByteArray): Boolean = try {
        val playlists = Json.parseToJsonElement(plain.decodeToString()).jsonObject["playlists"]
        playlists is JsonArray && playlists.jsonArray.isNotEmpty()
    } catch (_: Exception) {
        false
    }
}
