package com.tunedplayer.app.data.db

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Quality-copy siblings of a film in the active catalogue ([LibraryCopiesDb]): one card (`hidden = 0`), the rest hidden
 * from Movies browse (docs/decisions/playlist.md › Unified library).
 */
@Entity(tableName = "library_copy_films", indices = [Index(value = ["groupKey"])])
data class LibraryCopyFilmEntity(
    @PrimaryKey val itemId: Long,
    val groupKey: String,
    val picture: Int,
    val hidden: Boolean,
)

/** Quality-copy siblings of a show ([LibraryCopiesDb]); `hidden` shows leave the Shows tab. */
@Entity(tableName = "library_copy_shows", indices = [Index(value = ["groupKey"])])
data class LibraryCopyShowEntity(
    @PrimaryKey val showKey: String,
    val groupKey: String,
    val picture: Int,
    val hidden: Boolean,
)
