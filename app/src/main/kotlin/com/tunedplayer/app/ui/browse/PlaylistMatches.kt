package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.data.db.ItemDao
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ShowSummary

/** Match external title lists against the visible playlist for For you and TV Search. */
private const val LOOKUP = 8

internal suspend fun ItemDao.matchFilms(
    wanted: List<TitleMatch.Wanted>,
    hidden: List<String>,
    adult: Boolean,
    limit: Int,
): List<ItemEntity> = TitleMatch
    .pick(wanted, limit, { it.id }, { it.name }, { it.year }) { title ->
        val match = Search.match(title.title)
        if (match.isEmpty()) emptyList() else searchMovies(match, hidden, adult, LOOKUP)
    }

internal suspend fun ItemDao.matchSeries(
    wanted: List<TitleMatch.Wanted>,
    hidden: List<String>,
    adult: Boolean,
    limit: Int,
): List<ShowSummary> = TitleMatch
    .pick(
        wanted,
        limit,
        { it.showKey },
        { it.showName },
        { TitleMatch.year(it.showName, null) },
    ) { title ->
        val match = Search.match(title.title)
        if (match.isEmpty()) emptyList() else searchShows(match, hidden, adult, LOOKUP)
    }
