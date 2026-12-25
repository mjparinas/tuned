package com.tunedplayer.app.screenshots

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import coil3.Image
import coil3.asImage
import com.tunedplayer.app.core.CatchUp
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.ProgrammeGenre
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.data.FavouriteShows
import com.tunedplayer.app.data.db.CatchUpEntity
import com.tunedplayer.app.data.db.CatchUpItemEntity
import com.tunedplayer.app.data.db.CurrentProfileEntity
import com.tunedplayer.app.data.db.DownloadEntity
import com.tunedplayer.app.data.db.FavouriteEntity
import com.tunedplayer.app.data.db.GuideSearchIndex
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.MetadataEntity
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.data.db.Profiles
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.data.db.SeenEpisodeEntity
import com.tunedplayer.app.data.db.ShowGroups
import com.tunedplayer.app.data.db.TitleGenresSql
import com.tunedplayer.app.data.db.TitleRatingsSql
import com.tunedplayer.app.data.db.TunedDatabase

/**
 * A made-up playlist for screenshots: channels, films and shows with invented names and drawn artwork, never a real
 * provider, channel brand or film (docs/decisions/premium.md: store screenshots come from a made-up demo playlist).
 */
object SampleData {
    private const val HOUR = 3_600_000L
    private const val EPISODES = 8

    suspend fun seed(db: TunedDatabase) {
        db.clearAllTables()
        val now = System.currentTimeMillis()
        // Two profiles, so Home can show the profile button (screenshots set profileCount to 2 to show it).
        db.profiles().insert(ProfileEntity(Profiles.FIRST, "Alex", 0, kids = false, pinHash = null, createdAt = now, avatar = "fox"))
        db.profiles().insert(ProfileEntity(name = "Sam", colour = 1, kids = false, pinHash = null, createdAt = now, avatar = "panda"))
        db.profiles().setCurrent(CurrentProfileEntity(profileId = Profiles.FIRST))
        val items = mutableListOf<ItemEntity>()

        fun item(
            id: Long,
            kind: ContentKind,
            name: String,
            group: String,
            region: String?,
            logo: String?,
            tvgId: String? = null,
            show: String? = null,
            season: Int? = null,
            episode: Int? = null,
            number: Int = 0,
        ) = items.add(
            ItemEntity(
                id = id,
                kind = kind.code,
                name = name,
                searchName = Search.indexText(name),
                groupName = group,
                region = region,
                adult = false,
                logo = logo,
                url = "http://example.invalid/$id",
                tvgId = tvgId,
                showKey = show?.let(Episodes::showKey),
                showName = show,
                season = season,
                episode = episode,
                sortOrder = items.size,
                number = number,
                // Made-up years and ratings, so the Movies and Shows sorts have something to order by.
                year = if (kind == ContentKind.LIVE) null else 2000 + (id % 25).toInt(),
                rating = if (kind == ContentKind.LIVE) null else 5.0 + (id * 7 % 45) / 10.0,
                added = if (kind == ContentKind.LIVE) 0 else 1_700_000_000L + id * 3_600,
                sortTitle = if (kind == ContentKind.LIVE) "" else TitleSort.title(show ?: name),
            ),
        )

        channels.forEachIndexed { i, (name, group, region) ->
            item(i + 1L, ContentKind.LIVE, name, group, region, logo = logo(name), tvgId = "ch$i", number = i + 1)
        }
        movies.forEachIndexed { i, (name, group) -> item(MOVIE_IDS + i, ContentKind.MOVIE, name, group, "EN", poster(name)) }
        var id = SHOW_IDS
        shows.forEach { (show, group, seasons) ->
            for (s in 1..seasons) {
                for (e in 1..EPISODES) {
                    // Like many providers, each episode's picture is a wide still, not the show's cover.
                    item(id++, ContentKind.SERIES, "$show S0${s}E0$e", group, "EN", still(show), show = show, season = s, episode = e)
                }
            }
        }
        db.items().insertAll(items)
        ShowGroups.rebuild(db)

        val start = now - now % (HOUR / 2) - HOUR / 2
        db.programmes().insertAll(guideProgrammes(start))
        GuideSearchIndex.fillIfMissing(db)
        seedCatchUp(db)
        db.library().saveProgress(HistoryEntity(4, positionMs = 0, durationMs = 0, watchedAt = now - 3))
        db.library().addFavourite(FavouriteEntity(1, now))
        db.library().addFavourite(FavouriteEntity(4, now))
        // A show favourited whole (Melvin, 2026-11-27), so its page's heart is filled and Shows › Favourites lists it.
        db.library().addFavourite(FavouriteEntity(FavouriteShows.id(Episodes.showKey("Harbour Town")), now))
        db.library().saveProgress(HistoryEntity(SHOW_IDS, positionMs = 2_400_000, durationMs = 2_700_000, watchedAt = now))
        db.library().saveProgress(HistoryEntity(SHOW_IDS + 1, positionMs = 900_000, durationMs = 2_700_000, watchedAt = now - 1))
        db.library().saveProgress(HistoryEntity(MOVIE_IDS, positionMs = 1_800_000, durationMs = 6_600_000, watchedAt = now - 2))
        // Snowline finished: Shows posters show a watched check when every episode is done (2026-12-12).
        items.filter { it.showName == "Snowline" }.forEachIndexed { i, ep ->
            db.library().saveProgress(
                HistoryEntity(ep.id, positionMs = 2_700_000, durationMs = 2_700_000, watchedAt = now - 4 - i),
            )
        }
        // Harbour Town opened earlier: all but the last two episodes are seen, so For you shows New for you with "2 new".
        val harbour = items.filter { it.showName == "Harbour Town" }
        db.seenEpisodes().insert(
            harbour.dropLast(2).map { SeenEpisodeEntity(it.id, it.showKey!!, Profiles.FIRST) },
        )
        seedDownloads(db, items, now)
    }

    /** Near-term schedule for every channel, plus past days on catch-up channels for the day-grouped guide page. */
    private fun guideProgrammes(start: Long): List<ProgrammeEntity> {
        val day = 24 * HOUR
        val programmes =
            channels.indices
                .flatMap { i ->
                    schedule.indices.map { slot ->
                        val (title, description) = schedule[(slot + i) % schedule.size]
                        ProgrammeEntity(
                            channelId = "ch$i",
                            start = start + slot * HOUR,
                            stop = start + (slot + 1) * HOUR,
                            title = title,
                            description = description,
                            genre = scheduleGenres[(slot + i) % schedule.size]?.code ?: 0,
                        )
                    }
                }.toMutableList()
        listOf(0, 7).forEach { i ->
            (1..2).forEach { daysAgo ->
                schedule.indices.take(3).forEach { slot ->
                    val (title, description) = schedule[(slot + i + 2) % schedule.size]
                    val pastStart = start - daysAgo * day + slot * HOUR
                    programmes +=
                        ProgrammeEntity(
                            channelId = "ch$i",
                            start = pastStart,
                            stop = pastStart + HOUR,
                            title = title,
                            description = description,
                            genre = scheduleGenres[(slot + i + 2) % schedule.size]?.code ?: 0,
                        )
                }
            }
        }
        return programmes
    }

    /** Two channels keep recordings, so Live TV's Catch-up filter and the guide logo strip have something to show. */
    private suspend fun seedCatchUp(db: TunedDatabase) {
        db.catchUp().insertItems(listOf(CatchUpItemEntity(1), CatchUpItemEntity(8)))
        db.catchUp().insertAll(
            listOf(
                CatchUpEntity(CatchUp.key("http://example.invalid/1"), days = 7),
                CatchUpEntity(CatchUp.key("http://example.invalid/8"), days = 7),
            ),
        )
    }

    /**
     * A few saved episodes and a film for the Downloads page, plus one film mid-download so the poster progress ring and
     * pause control show up. Finished rows keep the Home badge clear of a huge count. Each show has its TMDB answer on
     * the device, as [com.tunedplayer.app.data.SavedArtwork] leaves it, so its poster is the show's main cover.
     */
    @Suppress("MagicNumber") // Made-up file sizes and TMDB ids.
    private suspend fun seedDownloads(
        db: TunedDatabase,
        items: List<ItemEntity>,
        now: Long,
    ) {
        val saved =
            items.filter { it.showName == "Harbour Town" && it.season in 1..2 && (it.episode ?: 0) <= 2 } +
                items.filter { it.showName == "Snowline" && it.episode == 1 } +
                items.first { it.id == MOVIE_IDS + 1 }
        saved.forEachIndexed { i, item ->
            val size = 650_000_000L + i * 40_000_000L
            db.downloads().upsert(
                DownloadEntity(item.id, item.name, item.url, "/offline/${item.id}.mp4", size, size, DownloadEntity.DONE, now - i),
            )
        }
        // Mid-download film: ring + pause over the poster, and a known percent for the status line.
        val downloading = items.first { it.id == MOVIE_IDS + 2 }
        db.downloads().upsert(
            DownloadEntity(
                downloading.id,
                downloading.name,
                downloading.url,
                "/offline/${downloading.id}.mp4",
                bytes = 800_000_000L,
                total = 2_100_000_000L,
                state = DownloadEntity.QUEUED,
                addedAt = now + 1,
            ),
        )
        seedShowMetadata(db, now)
        seedMovieMetadata(db, now)
        TitleRatingsSql.applyAll(db)
        TitleGenresSql.applyAll(db)
    }

    /** Every show but one has its TMDB poster. Kitchen Rules has none, so its card shows the provider's wide still. */
    @Suppress("MagicNumber") // Made-up TMDB ids and scores for screenshots.
    private suspend fun seedShowMetadata(
        db: TunedDatabase,
        now: Long,
    ) {
        val age = listOf("TV-14", "TV-PG", "TV-MA", "TV-Y7")
        shows.filter { it.first != NO_POSTER }.forEachIndexed { i, (show, genre, _) ->
            val featured = i == 0
            db.metadata().upsert(
                MetadataEntity(
                    cacheKey = "tv|$show",
                    found = true,
                    full = true,
                    tmdbId = 900L + i,
                    title = show,
                    year = "2024",
                    overview = SHOW_OVERVIEWS[show],
                    rating = 4.2 + (i % 5) * 0.3,
                    poster = poster(show),
                    // A drawn banner so the TV show's cinematic hero has a backdrop like a film.
                    backdrop = still(show),
                    // Seeds the For you hero meta line (kind · genre · year · runtime · age badge).
                    genres = genre,
                    runtime = if (featured) "45m" else null,
                    // Harbour Town's page shows Cast after the episodes; the other shows keep an empty row.
                    cast = if (featured) HARBOUR_CAST else "",
                    trailer = null,
                    fetchedAt = now,
                    // A drawn title logo over Harbour Town's hero, as TMDB's clearlogos are; the other shows keep text.
                    logo = if (featured) titleLogo(show) else null,
                    certification = age[i % age.size],
                    // Harbour Town shows the three score pills on its page; the others keep the TMDB star.
                    tomatoMeter = if (featured) 91 else null,
                    popcornMeter = if (featured) 96 else null,
                    imdbRating = if (featured) 7.5 else null,
                    imdbVotes = if (featured) 71_300 else null,
                    scoresFetchedAt = if (featured) now else null,
                ),
            )
        }
    }

    /** The films' TMDB ratings, as their posters' stars show them; the first film's page is full for age rating + scores. */
    @Suppress("MagicNumber") // Made-up TMDB ids and scores for screenshots.
    private suspend fun seedMovieMetadata(
        db: TunedDatabase,
        now: Long,
    ) {
        movies.forEachIndexed { i, (name, _) ->
            val featured = i == 0
            db.metadata().upsert(
                MetadataEntity(
                    cacheKey = "movie|$name",
                    found = true,
                    full = featured,
                    tmdbId = 500L + i,
                    title = name,
                    year = if (featured) "2023" else null,
                    overview = if (featured) "A quiet harbour town faces a winter that won't end." else null,
                    rating = if (i == movies.lastIndex) null else 4.1 + (i * 13 % 50) / 10.0,
                    poster = null,
                    backdrop = null,
                    genres = if (featured) "Drama" else "",
                    runtime = if (featured) "1h 48m" else null,
                    cast = "",
                    trailer = null,
                    fetchedAt = now,
                    // The first film's page draws its title logo in place of the name.
                    logo = if (featured) titleLogo(name) else null,
                    genreMask = TitleGenre.maskOf(MOVIE_GENRES[name].orEmpty()),
                    certification = if (featured) "PG-13" else null,
                    // First film also shows Tomatometer, Popcornmeter and IMDb on its details page.
                    tomatoMeter = if (featured) 91 else null,
                    popcornMeter = if (featured) 96 else null,
                    imdbRating = if (featured) 7.5 else null,
                    imdbVotes = if (featured) 71_300 else null,
                    scoresFetchedAt = if (featured) now else null,
                ),
            )
        }
    }

    const val MOVIE_IDS = 1_000L
    const val NO_POSTER = "Kitchen Rules"
    const val SHOW_IDS = 2_000L

    val channels =
        listOf(
            Triple("Maple News 24", "CA | News", "CA"),
            Triple("Northern One", "CA | General", "CA"),
            Triple("Lakeshore TV", "CA | General", "CA"),
            Triple("Rink Sports 1", "CA | Sports", "CA"),
            Triple("Rink Sports 2 4K", "CA | Sports", "CA"),
            Triple("Télé Fleuve", "QC | Général", "QC"),
            Triple("Thames One", "UK | General", "UK"),
            Triple("Harbour News HD", "UK | News", "UK"),
            Triple("Prairie Public", "US | General", "US"),
            Triple("Wild Planet", "US | Documentary", "US"),
            Triple("Rheinwelle", "DE | Allgemein", "DE"),
            Triple("Adria 1", "EXYU | Opšte", "EXYU"),
        )

    /** Every region in the sample playlist, as the app remembers having seen them. */
    val regions: Set<String> get() = channels.map { it.third }.toSet() + "EN"

    /** Settings › Countries with only Canada and the United States on. */
    val allButUsCanada: Set<String> get() = regions - setOf("US", "CA") + "none"

    val movies =
        listOf(
            "Northern Lights" to "Drama",
            "The Long Portage" to "Adventure",
            "Glass Harbour" to "Thriller",
            "Maple & Ash" to "Comedy",
            "Last Train to Moose Jaw" to "Drama",
            "Signal Fire" to "Thriller",
            "Tidewater" to "Adventure",
            "The Quiet Season" to "Drama",
            "Prairie Static" to "Sci-fi",
        )

    /** The films' TMDB genres, for the genre filters: Drama and Comedy together find two. */
    private val MOVIE_GENRES =
        mapOf(
            "Northern Lights" to setOf(TitleGenre.DRAMA, TitleGenre.ROMANCE),
            "The Long Portage" to setOf(TitleGenre.ADVENTURE, TitleGenre.DRAMA, TitleGenre.HISTORY),
            "Glass Harbour" to setOf(TitleGenre.THRILLER, TitleGenre.MYSTERY, TitleGenre.CRIME),
            "Maple & Ash" to setOf(TitleGenre.COMEDY, TitleGenre.ROMANCE, TitleGenre.DRAMA),
            "Last Train to Moose Jaw" to setOf(TitleGenre.DRAMA, TitleGenre.COMEDY),
            "Signal Fire" to setOf(TitleGenre.THRILLER, TitleGenre.ACTION),
            "Tidewater" to setOf(TitleGenre.ADVENTURE, TitleGenre.ACTION, TitleGenre.FAMILY),
            "The Quiet Season" to setOf(TitleGenre.DRAMA),
            "Prairie Static" to setOf(TitleGenre.SCI_FI, TitleGenre.MYSTERY, TitleGenre.THRILLER),
        )

    val shows =
        listOf(
            Triple("Harbour Town", "Drama", 3),
            Triple("The Night Desk", "Crime", 2),
            Triple("Snowline", "Thriller", 1),
            Triple("Backyard Science", "Kids", 2),
            Triple("Kitchen Rules", "Reality", 1),
            Triple("Signal & Noise", "Sci-fi", 2),
        )

    /** Short blurbs for the show details page and the TV cinematic hero. */
    private val SHOW_OVERVIEWS =
        mapOf(
            "Harbour Town" to "A coastal town where every ferry brings a new secret.",
            "The Night Desk" to "Night-shift reporters chasing stories the day shift missed.",
            "Snowline" to "A mountain rescue team working the coldest ridge in the province.",
            "Backyard Science" to "Kids invent, build and test in a suburban garage.",
            "Kitchen Rules" to "Home cooks trade kitchens and judge each other's weeknight dinners.",
            "Signal & Noise" to "Engineers race to decode a signal that should not exist.",
        )

    /** Made-up Harbour Town cast, tab-separated like TMDB rows kept on the device. */
    private const val HARBOUR_CAST =
        "Mara Ellison\tHarbour master\t\t11\nJon Pell\tThe ferry man\t\t12\nAda Quinn\tNight clerk\t\t13"

    val schedule =
        listOf(
            "The National Hour" to "The day's top stories from across the country and around the world.",
            "Morning Live" to "News, weather and traffic to start your day.",
            "Riverton Hockey Hour" to "Lakeside at Riverton, live from the Harbour Arena.",
            "Planet Wild" to "A season on the tundra with a family of Arctic foxes.",
            "Late Edition" to "Interviews and a look at tomorrow's headlines.",
            "Weekend Kitchen" to "Three dishes from one pantry, in under an hour.",
        )

    /** What kind each [schedule] slot is, for Live TV's On now filter. */
    private val scheduleGenres =
        listOf(ProgrammeGenre.NEWS, ProgrammeGenre.NEWS, ProgrammeGenre.SPORTS, ProgrammeGenre.DOCUMENTARY, ProgrammeGenre.NEWS, null)

    private fun logo(name: String) = "https://art.example.invalid/logo/${Search.normalize(name).replace(' ', '-')}.png"

    private fun poster(name: String) = "https://art.example.invalid/poster/${Search.normalize(name).replace(' ', '-')}.png"

    private fun still(name: String) = "https://art.example.invalid/still/${Search.normalize(name).replace(' ', '-')}.png"

    private fun titleLogo(name: String) = "https://art.example.invalid/title/${Search.normalize(name).replace(' ', '-')}.png"

    private val palette = listOf(0xFF6D4AFF, 0xFF1FB8A0, 0xFFE0546B, 0xFFF0A23B, 0xFF3B7BE0, 0xFF8A5A3C, 0xFF2E9E5B, 0xFFB04FD0)

    /** Drawn posters and logos, by the address the sample playlist gives them: a gradient with the title on it. */
    val art: Map<String, Image> by lazy {
        val posters = (movies.map { it.first } + shows.map { it.first }).mapIndexed { i, t -> poster(t) to tile(t, i, 300, 450, 34f) }
        // Wrapped to the middle third and drawn small, so a tall card cropping (and zooming) the wide still shows its words whole
        // and no bigger than a poster's (Continue watching).
        val stills = shows.mapIndexed { i, s -> still(s.first) to tile("${s.first} episode still", i + 4, 480, 270, 20f, wrapTo = 160f) }
        val logos = channels.mapIndexed { i, c -> logo(c.first) to tile(initials(c.first), i, 160, 160, 56f) }
        val titles = listOf(movies.first().first, shows.first().first).map { titleLogo(it) to wordmark(it) }
        (posters + stills + logos + titles).associate { (key, bitmap) -> key to bitmap.asImage() }
    }

    /** A title logo like TMDB's: the name in a heavy face on a transparent background, wider than tall. */
    @Suppress("MagicNumber") // Drawing sizes for made-up artwork.
    private fun wordmark(text: String): Bitmap {
        val w = 500
        val h = 140
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val paint =
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.WHITE
                textSize = 64f
                typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD_ITALIC)
                textAlign = Paint.Align.CENTER
                setShadowLayer(6f, 0f, 3f, Color.BLACK)
            }
        while (paint.measureText(text.uppercase()) > w * 0.94f) paint.textSize -= 2f
        Canvas(bitmap).drawText(text.uppercase(), w / 2f, h / 2f + paint.textSize / 3, paint)
        return bitmap
    }

    private fun initials(name: String) = name
        .split(' ', '-')
        .filter { it.isNotBlank() }
        .take(2)
        .joinToString("") { it.take(1) }

    @Suppress("MagicNumber") // Drawing sizes for made-up artwork.
    private fun tile(
        text: String,
        index: Int,
        w: Int,
        h: Int,
        size: Float,
        wrapTo: Float = w * 0.85f,
    ): Bitmap {
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val a = palette[index % palette.size].toInt()
        val b = palette[(index + 3) % palette.size].toInt()
        canvas.drawPaint(Paint().apply { shader = LinearGradient(0f, 0f, w.toFloat(), h.toFloat(), a, b, Shader.TileMode.CLAMP) })
        val paint =
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.WHITE
                textSize = size
                typeface = Typeface.DEFAULT_BOLD
                textAlign = Paint.Align.CENTER
            }
        val lines = wrap(text, paint, wrapTo)
        val top = h / 2f - (lines.size - 1) * size * 0.6f
        lines.forEachIndexed { i, line -> canvas.drawText(line, w / 2f, top + i * size * 1.2f + size / 3, paint) }
        return bitmap
    }

    private fun wrap(
        text: String,
        paint: Paint,
        width: Float,
    ): List<String> = text.split(' ').fold(mutableListOf()) { lines, word ->
        val last = lines.lastOrNull()
        if (last != null && paint.measureText("$last $word") <= width) lines[lines.size - 1] = "$last $word" else lines.add(word)
        lines
    }
}
