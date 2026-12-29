package com.tunedplayer.app.data

import com.tunedplayer.app.core.FavouriteGenres
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.HomeRows
import com.tunedplayer.app.data.db.FavouriteEntity
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ListEntity
import com.tunedplayer.app.data.db.ListItemEntity
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.data.db.SeenEpisodeEntity
import com.tunedplayer.app.data.db.SyncDao
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.WatchLaterEntity
import kotlinx.serialization.Serializable

/**
 * The "Who's watching" profiles in the sync copy ([SyncCopyRepository]), each with what it keeps: favourites, watch
 * later, its own lists, where it left off (with a film or episode snapshot so Continue watching can come back after
 * an Xtream restore), the episodes it has seen, its Home / browse row layout, its custom Home carousels, its
 * favourite genres for For you, and its Movies/Shows Layout (Melvin, 2026-11-19: "Does this also sync user accounts?
 * It should save All possible settings"; Layout 2026-12-29). A profile's PIN travels as its salted hash, never the PIN.
 */
class ProfileSync(
    private val db: TunedDatabase,
    private val homeRowStore: HomeRowStore,
    private val homeCarouselStore: HomeCarouselStore,
    private val favouriteGenreStore: FavouriteGenreStore,
    private val posterLayoutStore: PosterLayoutStore,
) {
    @Serializable
    data class Profile(
        val id: Long,
        val name: String,
        val colour: Int,
        val kids: Boolean,
        val pinHash: String? = null,
        val createdAt: Long,
        val avatar: String? = null,
        val favourites: List<Favourite> = emptyList(),
        val watchLater: List<Later> = emptyList(),
        val lists: List<OwnList> = emptyList(),
        val history: List<Progress> = emptyList(),
        val seen: List<Seen> = emptyList(),
        /**
         * Home / browse row order and visibility ([HomeRows.encode]); blank in older copies means the defaults.
         */
        val homeRows: String = "",
        /**
         * Custom Home carousels ([HomeCarousels.encode]); blank in older copies means none.
         */
        val homeCarousels: String = "",
        /**
         * Preferred genres for For you ([FavouriteGenres.encode]); blank in older copies means none (no genre shelves).
         */
        val favouriteGenres: String = "",
        /**
         * Movies/Shows poster density and chrome ([com.tunedplayer.app.core.PosterLayout.encode]). Null in a copy from
         * before layout synced, which keeps this device's; blank means the default.
         */
        val posterLayout: String? = null,
    )

    @Serializable
    data class Favourite(
        val itemId: Long,
        val addedAt: Long,
        val position: Long,
    )

    @Serializable
    data class Later(
        val key: String,
        val itemId: Long? = null,
        val showKey: String? = null,
        val title: String,
        val image: String? = null,
        val addedAt: Long,
    )

    @Serializable
    data class OwnList(
        val id: Long,
        val name: String,
        val position: Long,
        val createdAt: Long,
        val items: List<OwnListItem> = emptyList(),
    )

    @Serializable
    data class OwnListItem(
        val itemId: Long,
        val addedAt: Long,
        val position: Long,
    )

    @Serializable
    data class Progress(
        val itemId: Long,
        val positionMs: Long,
        val durationMs: Long,
        val watchedAt: Long,
        /** Film or episode snapshot for Continue watching after a restore ([ContinueResume]); blank in older copies. */
        val resumeJson: String = "",
    )

    @Serializable
    data class Seen(
        val itemId: Long,
        val showKey: String,
    )

    private val dao: SyncDao get() = db.sync()

    /** Every profile and what it keeps, in a fixed order so the same state always gives the same bytes. */
    suspend fun profiles(): List<Profile> {
        val favourites = dao.favourites().groupBy { it.profileId }
        val later = dao.watchLater().groupBy { it.profileId }
        val history = dao.history().groupBy { it.profileId }
        val seen = dao.seenEpisodes().groupBy { it.profileId }
        val items = dao.listItems().groupBy { it.listId }
        val lists = dao.lists().groupBy { it.profileId }
        return dao.profiles().sortedBy { it.id }.map { p ->
            Profile(
                id = p.id,
                name = p.name,
                colour = p.colour,
                kids = p.kids,
                pinHash = p.pinHash,
                createdAt = p.createdAt,
                avatar = p.avatar,
                favourites = favourites[p.id].orEmpty().map { Favourite(it.itemId, it.addedAt, it.position) }.sortedBy { it.itemId },
                watchLater =
                    later[p.id]
                        .orEmpty()
                        .map { Later(it.key, it.itemId, it.showKey, it.title, it.image, it.addedAt) }
                        .sortedBy { it.key },
                lists =
                    lists[p.id].orEmpty().sortedBy { it.id }.map { l ->
                        OwnList(
                            l.id,
                            l.name,
                            l.position,
                            l.createdAt,
                            items[l.id].orEmpty().map { OwnListItem(it.itemId, it.addedAt, it.position) }.sortedBy { it.itemId },
                        )
                    },
                history = historyProgress(history[p.id].orEmpty()),
                seen = seen[p.id].orEmpty().map { Seen(it.itemId, it.showKey) }.sortedBy { it.itemId },
                // Always the encoded layout (defaults when never customized) so devices agree after a join.
                homeRows = HomeRows.encode(HomeRows.decode(homeRowStore.get(p.id))),
                homeCarousels = HomeCarousels.encode(HomeCarousels.decode(homeCarouselStore.get(p.id))),
                favouriteGenres = FavouriteGenres.encode(FavouriteGenres.decode(favouriteGenreStore.get(p.id))),
                posterLayout =
                    com.tunedplayer.app.core.PosterLayout.encode(
                        com.tunedplayer.app.core.PosterLayout
                            .decode(posterLayoutStore.get(p.id)),
                    ),
            )
        }
    }

    /**
     * Puts [profiles] in place of this device's profiles and everything they kept. The profile in use here stays in use
     * when the copy has it; otherwise the first one does. An empty list (a copy from before profiles synced) changes
     * nothing.
     */
    suspend fun replace(profiles: List<Profile>) {
        if (profiles.isEmpty()) return
        dao.replaceProfiles(
            SyncDao.Kept(
                profiles = profiles.map { ProfileEntity(it.id, it.name, it.colour, it.kids, it.pinHash, it.createdAt, it.avatar) },
                favourites = profiles.flatMap { p -> p.favourites.map { FavouriteEntity(it.itemId, it.addedAt, it.position, p.id) } },
                history =
                    profiles.flatMap { p ->
                        p.history.map { HistoryEntity(it.itemId, it.positionMs, it.durationMs, it.watchedAt, p.id, it.resumeJson) }
                    },
                watchLater =
                    profiles.flatMap { p ->
                        p.watchLater.map { WatchLaterEntity(it.key, it.itemId, it.showKey, it.title, it.image, it.addedAt, p.id) }
                    },
                seen = profiles.flatMap { p -> p.seen.map { SeenEpisodeEntity(it.itemId, it.showKey, p.id) } },
                lists = profiles.flatMap { p -> p.lists.map { ListEntity(it.id, it.name, it.position, it.createdAt, p.id) } },
                listItems =
                    profiles.flatMap { p ->
                        p.lists.flatMap { l -> l.items.map { ListItemEntity(l.id, it.itemId, it.addedAt, it.position) } }
                    },
            ),
        )
        homeRowStore.replaceAll(profiles.associate { it.id to it.homeRows })
        homeCarouselStore.replaceAll(profiles.associate { it.id to it.homeCarousels })
        favouriteGenreStore.replaceAll(profiles.associate { it.id to it.favouriteGenres })
        // A copy from before layout synced leaves this device's Compact / Comfortable choice alone.
        if (profiles.any { it.posterLayout != null }) {
            posterLayoutStore.replaceAll(profiles.associate { it.id to it.posterLayout.orEmpty() })
        }
        ContinueResume.seed(db)
    }

    private suspend fun historyProgress(rows: List<HistoryEntity>): List<Progress> = rows
        .map { row ->
            Progress(row.itemId, row.positionMs, row.durationMs, row.watchedAt, resumeJson = resumeFor(row))
        }.sortedBy { it.itemId }

    /** Snapshot already on the history row, or one taken from the catalogue while the film or episode is still here. */
    private suspend fun resumeFor(row: HistoryEntity): String {
        if (row.resumeJson.isNotBlank()) return row.resumeJson
        if (row.durationMs <= 0L) return ""
        val item = db.items().get(row.itemId) ?: db.deferred().byId(row.itemId)?.toItem() ?: return ""
        return ContinueResume.encode(item)
    }
}
