package com.tunedplayer.app.core

/**
 * Ratings, summaries and trailers from The Movie Database. The person brings their own key (Settings › Ratings): a
 * v3 API key goes in the link, a v4 read token in an Authorization header. Nothing here touches the network.
 */
object Tmdb {
    private const val API = "https://api.themoviedb.org/3"
    const val IMAGES = "https://image.tmdb.org/t/p/w500"
    const val BACKDROPS = "https://image.tmdb.org/t/p/w1280"
    const val PROFILES = "https://image.tmdb.org/t/p/w185"

    /** Episode screenshots: 300 pixels wide is sharp at a row thumbnail's size and a fraction of a full still. */
    const val STILLS = "https://image.tmdb.org/t/p/w300"

    /** Posters for a tile no wider than this: about half the bytes of [IMAGES] and sharp at a grid tile's size. */
    const val SMALL_POSTERS = "https://image.tmdb.org/t/p/w342"
    private const val SMALL_POSTER_PX = 342

    /**
     * A poster from [IMAGES] at the smaller size when it's drawn [widthPx] wide or less (a grid tile on a phone or a TV),
     * so the grid downloads and decodes less while it scrolls (Melvin, 2026-11-28); a bigger view keeps [IMAGES].
     * Anything else comes back as it was.
     */
    fun posterFor(
        url: String,
        widthPx: Int,
    ): String = if (widthPx in 1..SMALL_POSTER_PX && url.startsWith("$IMAGES/")) SMALL_POSTERS + url.substring(IMAGES.length) else url

    /** What to search for: the title without the provider's tags, and the year when the name has one. */
    data class Query(
        val title: String,
        val year: Int?,
    )

    data class Video(
        val site: String?,
        val type: String?,
        val key: String?,
        val official: Boolean = false,
    )

    private val languagePrefix = Regex("""^\s*(?:[\[(|]\s*[A-Za-z]{2,3}\s*[\])|]|[A-Za-z]{2,3}\s*[-:|])\s*""")
    private val yearInBrackets = Regex("""[(\[]\s*((?:19|20)\d{2})\s*[)\]]""")
    private val trailingYear = Regex("""[\s\-]((?:19|20)\d{2})\s*$""")
    private val bracketed = Regex("""[\[(][^\])]*[\])]""")
    private val qualityTags =
        Regex("""\b(?:4K|UHD|FHD|HD|SD|HEVC|H\.?26[45]|1080p|720p|2160p|MULTI|VOSTFR|SUBBED|DUBBED|HDR10?|DV)\b""", RegexOption.IGNORE_CASE)
    private val spaces = Regex("""\s{2,}""")

    fun query(name: String): Query {
        var text = languagePrefix.replace(name, "")
        val year =
            (yearInBrackets.find(text) ?: trailingYear.find(text))?.groupValues?.get(1)?.toIntOrNull()
        text = yearInBrackets.replace(text, " ")
        text = trailingYear.replace(text, " ")
        text = bracketed.replace(text, " ")
        text = qualityTags.replace(text, " ")
        val title = spaces.replace(text, " ").trim(' ', '-', '|', ':', '.')
        return Query(title.ifEmpty { name.trim() }, year)
    }

    /** True for a v4 read access token (a JWT), which goes in a header rather than the link. */
    fun isToken(key: String) = key.trim().startsWith("eyJ")

    fun search(
        query: Query,
        tv: Boolean,
        key: String,
    ): String {
        val year = query.year?.let { (if (tv) "&first_air_date_year=" else "&primary_release_year=") + it }.orEmpty()
        return "$API/search/${if (tv) "tv" else "movie"}?query=${enc(query.title)}$year&include_adult=false${apiKey(key)}"
    }

    fun videos(
        id: Long,
        tv: Boolean,
        key: String,
    ): String = "$API/${if (tv) "tv" else "movie"}/$id/videos?${apiKey(key).removePrefix("&")}"

    /**
     * Everything for the details page in one answer: genres, runtime, trailers, cast, the title logos and the age
     * rating (a film's `release_dates`, a show's `content_ratings`), in the device's [language] (a two-letter code),
     * English and language-neutral, so the logo and certification cost no extra request.
     */
    fun details(
        id: Long,
        tv: Boolean,
        key: String,
        language: String? = null,
    ): String {
        val lang = language?.lowercase()?.takeIf { it.length == 2 && it.all { c -> c in 'a'..'z' } && it != "en" }
        val images = listOfNotNull(lang, "en", "null").joinToString(",")
        val extras = if (tv) "videos,credits,images,content_ratings" else "videos,credits,images,release_dates"
        return "$API/${if (tv) "tv" else "movie"}/$id?append_to_response=$extras&include_image_language=$images${apiKey(key)}"
    }

    /**
     * One country's age rating from TMDB: a film's certification on a release date, or a show's content rating.
     * [type] is TMDB's movie release type (theatrical 3, digital 4, …); 0 for a TV rating.
     */
    data class AgeRating(
        val country: String,
        val rating: String,
        val type: Int = 0,
    )

    /**
     * The age rating to show on a film or show page: the device's [country] first (ISO 3166-1 alpha-2), then US, then
     * CA / GB / AU, then any non-empty one. For films, theatrical beats digital beats the rest in that country. Null
     * when TMDB listed none.
     */
    fun certification(
        ratings: List<AgeRating>,
        country: String?,
    ): String? {
        val usable =
            ratings.map { it.copy(rating = it.rating.trim(), country = it.country.trim()) }.filter {
                it.rating.isNotEmpty() &&
                    it.country.isNotEmpty()
            }
        if (usable.isEmpty()) return null
        val want = country?.trim()?.uppercase()?.takeIf { it.length == 2 && it.all { c -> c in 'A'..'Z' } }

        fun bestIn(cc: String): String? {
            val forCountry = usable.filter { it.country.equals(cc, ignoreCase = true) }
            if (forCountry.isEmpty()) return null
            return forCountry.minWith(compareBy({ releaseRank(it.type) }, { it.rating })).rating
        }
        return want?.let { bestIn(it) }
            ?: bestIn("US")
            ?: FALLBACK_COUNTRIES.firstNotNullOfOrNull { bestIn(it) }
            ?: usable.minWith(compareBy({ releaseRank(it.type) }, { it.rating })).rating
    }

    /** Theatrical first, then digital, then TV / other (and 0 for a show's content rating). */
    private fun releaseRank(type: Int): Int = when (type) {
        3 -> 0
        4 -> 1
        0 -> 2
        else -> 3
    }

    private val FALLBACK_COUNTRIES = listOf("CA", "GB", "AU")

    /** Title logos (clearlogos), drawn over the backdrop in place of the title: about 500 pixels wide is sharp at 110 dp tall. */
    const val LOGOS = "https://image.tmdb.org/t/p/w500"

    /** One of TMDB's title logos, as its `images.logos` lists them. [language] is null for a language-neutral one. */
    data class Logo(
        val path: String,
        val language: String?,
        val aspect: Double,
        val votes: Double = 0.0,
    )

    /** Logos narrower than this (taller than wide, a stacked mark) or wider than [WIDEST_LOGO] read badly over a backdrop. */
    private const val NARROWEST_LOGO = 1.0
    private const val WIDEST_LOGO = 10.0

    /**
     * The title logo to draw, as a full link, or null for none: the device's [language] first, then English, then a
     * language-neutral one; within each, a PNG of a sensible shape, best voted first. SVGs are skipped because not every
     * screen can draw them (Coil without its SVG decoder, Vega's image view), and a title in text is better than nothing.
     */
    fun logo(
        logos: List<Logo>,
        language: String?,
    ): String? {
        val lang = language?.lowercase()
        val usable = logos.filter { it.path.endsWith(".png", ignoreCase = true) && it.aspect > 0 }
        val tiers =
            listOf<(Logo) -> Boolean>(
                { lang != null && it.language?.lowercase() == lang },
                { it.language?.lowercase() == "en" },
                { it.language == null || it.language.isBlank() || it.language == "xx" },
            )
        for (tier in tiers) {
            val pick =
                usable
                    .filter(tier)
                    .sortedWith(compareByDescending<Logo> { it.aspect in NARROWEST_LOGO..WIDEST_LOGO }.thenByDescending { it.votes })
                    .firstOrNull()
            if (pick != null) return LOGOS + pick.path
        }
        return null
    }

    /** One season of a show: each episode's name, summary, runtime and screenshot. */
    fun season(
        id: Long,
        season: Int,
        key: String,
    ): String = "$API/tv/$id/season/$season" + apiKey(key).replaceFirst('&', '?')

    /** This week's trending films or shows (For you's Trending shelves), one page of twenty. */
    fun trending(
        tv: Boolean,
        key: String,
    ): String = "$API/trending/${if (tv) "tv" else "movie"}/week" + apiKey(key).replaceFirst('&', '?')

    /** Titles TMDB recommends from one film or show (For you's "Because you watched…"), one page of twenty. */
    fun recommendations(
        id: Long,
        tv: Boolean,
        key: String,
    ): String = "$API/${if (tv) "tv" else "movie"}/$id/recommendations" + apiKey(key).replaceFirst('&', '?')

    /**
     * TMDB Discover for a custom Home carousel: [sort] is a Discover `sort_by` value, [language] an ISO 639-1 original
     * language (blank = any), and [yearFrom]/[yearTo] bound the release / first-air year when set.
     */
    fun discover(
        tv: Boolean,
        key: String,
        sort: String = "popularity.desc",
        language: String = "",
        yearFrom: Int? = null,
        yearTo: Int? = null,
    ): String {
        val sortBy = sort.ifBlank { "popularity.desc" }
        val lang = language.lowercase().takeIf { it.length == 2 && it.all { c -> c in 'a'..'z' } }
        val from = yearFrom?.takeIf { it in 1900..2100 }
        val to = yearTo?.takeIf { it in 1900..2100 }
        val dateField = if (tv) "first_air_date" else "primary_release_date"
        val parts =
            buildList {
                add("sort_by=${enc(sortBy)}")
                add("include_adult=false")
                add("page=1")
                if (lang != null) add("with_original_language=$lang")
                if (from != null) add("$dateField.gte=$from-01-01")
                if (to != null) add("$dateField.lte=$to-12-31")
            }
        val query = parts.joinToString("&")
        val auth = apiKey(key)
        return if (auth.isEmpty()) {
            "$API/discover/${if (tv) "tv" else "movie"}?$query"
        } else {
            "$API/discover/${if (tv) "tv" else "movie"}?$query$auth"
        }
    }

    /** A person's page in one answer: name, photo, biography and every film and show they were in. */
    fun person(
        id: Long,
        key: String,
    ): String = "$API/person/$id?append_to_response=combined_credits${apiKey(key)}"

    /** Finds a person by name, for cast saved before their TMDB id was kept. */
    fun searchPerson(
        name: String,
        key: String,
    ): String = "$API/search/person?query=${enc(name.trim())}&include_adult=false${apiKey(key)}"

    /** "1h 52m", or "48m" under an hour; null when unknown. */
    fun runtime(minutes: Int?): String? {
        if (minutes == null || minutes <= 0) return null
        val h = minutes / 60
        val m = minutes % 60
        return if (h == 0) {
            "${m}m"
        } else if (m == 0) {
            "${h}h"
        } else {
            "${h}h ${m}m"
        }
    }

    /** The YouTube trailer to offer: an official trailer first, then any trailer, then a teaser. */
    fun trailer(videos: List<Video>): String? {
        val youtube = videos.filter { it.site.equals("YouTube", ignoreCase = true) && !it.key.isNullOrBlank() }
        val pick =
            youtube.firstOrNull { it.type == "Trailer" && it.official }
                ?: youtube.firstOrNull { it.type == "Trailer" }
                ?: youtube.firstOrNull { it.type == "Teaser" }
        return pick?.key
    }

    private fun apiKey(key: String) = if (isToken(key)) "" else "&api_key=${enc(key.trim())}"

    private fun enc(value: String) = Platform.formEncode(value)
}
