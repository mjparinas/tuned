package com.tunedplayer.app.data.db

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Episode rows held out of [ItemEntity] until a show is opened (lazy M3U episodes). No playlist indexes or FTS —
 * only [showKey] is indexed so open and collapse stay cheap. Same columns as needed to play and re-insert into items.
 */
@Entity(
    tableName = "deferred_episodes",
    indices = [Index(value = ["showKey"])],
)
data class DeferredEpisodeEntity(
    @PrimaryKey val id: Long,
    val kind: Int,
    val name: String,
    val searchName: String,
    val groupName: String,
    val region: String?,
    val adult: Boolean,
    val logo: String?,
    val url: String,
    val tvgId: String?,
    val showKey: String,
    val showName: String?,
    val season: Int?,
    val episode: Int?,
    val sortOrder: Int,
    val number: Int = 0,
    val added: Long = 0,
    val year: Int? = null,
    val rating: Double? = null,
    val sortTitle: String = "",
    val topRating: Double? = null,
    val tags: Int = 0,
) {
    fun toItem(): ItemEntity = ItemEntity(
        id = id,
        kind = kind,
        name = name,
        searchName = searchName,
        groupName = groupName,
        region = region,
        adult = adult,
        logo = logo,
        url = url,
        tvgId = tvgId,
        showKey = showKey,
        showName = showName,
        season = season,
        episode = episode,
        sortOrder = sortOrder,
        number = number,
        added = added,
        year = year,
        rating = rating,
        sortTitle = sortTitle,
        topRating = topRating,
        tags = tags,
    )

    companion object {
        fun from(item: ItemEntity): DeferredEpisodeEntity? {
            val key = item.showKey ?: return null
            return DeferredEpisodeEntity(
                id = item.id,
                kind = item.kind,
                name = item.name,
                searchName = item.searchName,
                groupName = item.groupName,
                region = item.region,
                adult = item.adult,
                logo = item.logo,
                url = item.url,
                tvgId = item.tvgId,
                showKey = key,
                showName = item.showName,
                season = item.season,
                episode = item.episode,
                sortOrder = item.sortOrder,
                number = item.number,
                added = item.added,
                year = item.year,
                rating = item.rating,
                sortTitle = item.sortTitle,
                topRating = item.topRating,
                tags = item.tags,
            )
        }
    }
}
