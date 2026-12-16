package com.tunedplayer.app.data.db

import com.tunedplayer.app.core.StandIns

// SQL pieces the DAOs share: the profile in use and the filters every list applies.

/**
 * Excludes stand-in show rows (unexpanded M3U, Xtream, Stalker, Plex, Jellyfin, Emby, and account-catalog stand-ins)
 * so only real playable episodes match. Keep in step with [StandIns.PREFIXES].
 */
internal const val NOT_STAND_IN =
    "AND url NOT LIKE '${StandIns.M3U_SHOW}%' " +
        "AND url NOT LIKE '${StandIns.XTREAM_SERIES}%' " +
        "AND url NOT LIKE '${StandIns.STALKER_SHOW}%' " +
        "AND url NOT LIKE '${StandIns.PLEX_SHOW}%' " +
        "AND url NOT LIKE '${StandIns.JELLYFIN_SHOW}%' " +
        "AND url NOT LIKE '${StandIns.EMBY_SHOW}%' " +
        "AND url NOT LIKE '${StandIns.TUNED_CATALOG}%'"

/** [NOT_STAND_IN] for queries that name the items row `i` or `e`. A collapsed show's stand-in is not a new episode. */
internal const val NOT_STAND_IN_I =
    "AND i.url NOT LIKE '${StandIns.M3U_SHOW}%' " +
        "AND i.url NOT LIKE '${StandIns.XTREAM_SERIES}%' " +
        "AND i.url NOT LIKE '${StandIns.STALKER_SHOW}%' " +
        "AND i.url NOT LIKE '${StandIns.PLEX_SHOW}%' " +
        "AND i.url NOT LIKE '${StandIns.JELLYFIN_SHOW}%' " +
        "AND i.url NOT LIKE '${StandIns.EMBY_SHOW}%' " +
        "AND i.url NOT LIKE '${StandIns.TUNED_CATALOG}%'"

internal const val NOT_STAND_IN_E =
    "AND e.url NOT LIKE '${StandIns.M3U_SHOW}%' " +
        "AND e.url NOT LIKE '${StandIns.XTREAM_SERIES}%' " +
        "AND e.url NOT LIKE '${StandIns.STALKER_SHOW}%' " +
        "AND e.url NOT LIKE '${StandIns.PLEX_SHOW}%' " +
        "AND e.url NOT LIKE '${StandIns.JELLYFIN_SHOW}%' " +
        "AND e.url NOT LIKE '${StandIns.EMBY_SHOW}%' " +
        "AND e.url NOT LIKE '${StandIns.TUNED_CATALOG}%'"

/** Extra quality copies ([library_copy_films] / [library_copy_shows]) stay off shelves that show one card per title. */
internal const val HIDDEN_FILM_COPY = "AND i.id NOT IN (SELECT itemId FROM library_copy_films WHERE hidden = 1)"

/** The profile in use; 1 (the first profile) when none is set, as in a fresh test database. */
internal const val ME = "COALESCE((SELECT profileId FROM current_profile), 1)"

/**
 * Kids profiles: only kids and family categories and channels ([com.tunedplayer.app.core.KidsContent], keep the two in
 * step in [ItemTags]), from the tag worked out when the stream was saved.
 */
internal const val KIDS_ONLY_I = "AND NOT ('kids' IN (:hidden) AND (i.tags & ${ItemTags.KIDS}) = 0)"

/** Hide 24/7 ([com.tunedplayer.app.core.RoundTheClock]) and empty event slots, from the tags ([ItemTags]). */
internal const val TAGGED_HIDDEN_I =
    "AND NOT ('247' IN (:hidden) AND (i.tags & ${ItemTags.ROUND_THE_CLOCK}) != 0) " +
        "AND NOT ('placeholder' IN (:hidden) AND (i.tags & ${ItemTags.PLACEHOLDER}) != 0)"

/**
 * A film or episode that still belongs in Continue watching. [i] is `items` or `deferred_episodes` (a collapsed
 * episode is gone from `items` until the show opens, but its history id is the same).
 */
internal const val CONTINUE_MATCH =
    """
    h.profileId = $ME AND i.kind = :kind AND i.kind != 0
        AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
        AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
        $TAGGED_HIDDEN_I
        AND (:adult OR i.adult = 0)
        $KIDS_ONLY_I
        AND h.durationMs > 0 AND h.positionMs > 30000 AND h.positionMs < h.durationMs * 95 / 100
    """

/** This history row is a movie or episode of [kind], including one held in `deferred_episodes`. */
internal const val HISTORY_KIND =
    """
    (
        EXISTS (SELECT 1 FROM items i WHERE i.id = history.itemId AND i.kind = :kind)
        OR EXISTS (SELECT 1 FROM deferred_episodes d WHERE d.id = history.itemId AND d.kind = :kind)
    )
    """

/** [KIDS_ONLY_I] for queries that don't name the table. */
internal const val KIDS_ONLY_TAGS = "AND NOT ('kids' IN (:hidden) AND (tags & ${ItemTags.KIDS}) = 0)"

/** [TAGGED_HIDDEN_I] for queries that don't name the table. */
internal const val TAGGED_HIDDEN =
    "AND NOT ('247' IN (:hidden) AND (tags & ${ItemTags.ROUND_THE_CLOCK}) != 0) " +
        "AND NOT ('placeholder' IN (:hidden) AND (tags & ${ItemTags.PLACEHOLDER}) != 0)"

/** Channels the person hid by hand ([HiddenChannelEntity]): integer primary-key check with zero bind parameters. */
internal const val HIDDEN_CHANNEL_I = "AND i.id NOT IN (SELECT itemId FROM hidden_channels)"

/** [HIDDEN_CHANNEL_I] for queries that don't name the table. */
internal const val HIDDEN_CHANNEL = "AND id NOT IN (SELECT itemId FROM hidden_channels)"

/**
 * Live Events: sports and pay-per-view channels by name or category, a quick first cut that
 * [com.tunedplayer.app.core.EventChannels] then decides on.
 */
internal const val SPORTY_I =
    "AND (" +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*sport*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*ppv*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*event*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*ufc*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*espn*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*dazn*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*tsn*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*bein*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*nfl*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*nba*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*nhl*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*mlb*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*f1*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*fight*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*boxing*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*wwe*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*golf*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*tennis*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*cricket*' OR " +
        "(lower(i.groupName) || ' ' || i.searchName) GLOB '*rugby*')"

/** [KIDS_ONLY_I] for the per-show table, which has groups but no channel names. */
internal const val KIDS_ONLY_S =
    "AND NOT ('kids' IN (:hidden) AND NOT (" +
        "lower(s.groupName) GLOB '*kid*' OR " +
        "lower(s.groupName) GLOB '*child*' OR " +
        "lower(s.groupName) GLOB '*cartoon*' OR " +
        "lower(s.groupName) GLOB '*family*' OR " +
        "lower(s.groupName) GLOB '*junior*' OR " +
        "lower(s.groupName) GLOB '*disney*' OR " +
        "lower(s.groupName) GLOB '*nick*' OR " +
        "lower(s.groupName) GLOB '*baby*' OR " +
        "lower(s.groupName) GLOB '*animation*' OR " +
        "lower(s.groupName) GLOB '*boomerang*'" +
        "))"

/** [KIDS_ONLY_S] for queries on the per-show table that don't name it. */
internal const val KIDS_ONLY_GROUPS =
    "AND NOT ('kids' IN (:hidden) AND NOT (" +
        "lower(groupName) GLOB '*kid*' OR " +
        "lower(groupName) GLOB '*child*' OR " +
        "lower(groupName) GLOB '*cartoon*' OR " +
        "lower(groupName) GLOB '*family*' OR " +
        "lower(groupName) GLOB '*junior*' OR " +
        "lower(groupName) GLOB '*disney*' OR " +
        "lower(groupName) GLOB '*nick*' OR " +
        "lower(groupName) GLOB '*baby*' OR " +
        "lower(groupName) GLOB '*animation*' OR " +
        "lower(groupName) GLOB '*boomerang*'" +
        "))"

/** Hide 24/7 ([com.tunedplayer.app.core.RoundTheClock]) for the per-show table, on the category and the show's name. */
internal const val ROUND_THE_CLOCK_S =
    "AND NOT ('247' IN (:hidden) " +
        "AND ((' ' || lower(s.groupName || ' ' || s.showName) || ' ') GLOB '*[^0-9]24[/ x-]7[^0-9]*' " +
        "OR (' ' || lower(s.groupName || ' ' || s.showName) || ' ') GLOB '*[^0-9]247[^0-9]*' " +
        "OR (' ' || lower(s.groupName || ' ' || s.showName) || ' ') GLOB '*[^0-9]24 / 7[^0-9]*'))"

/** [ROUND_THE_CLOCK_S] for queries on the per-show table that don't name it. */
internal const val ROUND_THE_CLOCK_GROUPS =
    "AND NOT ('247' IN (:hidden) " +
        "AND ((' ' || lower(groupName || ' ' || showName) || ' ') GLOB '*[^0-9]24[/ x-]7[^0-9]*' " +
        "OR (' ' || lower(groupName || ' ' || showName) || ' ') GLOB '*[^0-9]247[^0-9]*' " +
        "OR (' ' || lower(groupName || ' ' || showName) || ' ') GLOB '*[^0-9]24 / 7[^0-9]*'))"

/** What a Live TV row shows: the channel and what's on now. */
internal const val CHANNEL_COLUMNS =
    "i.id, i.name, i.logo, i.groupName, i.tvgId, i.number, p.title AS nowTitle, p.start AS nowStart, p.stop AS nowStop"

/**
 * What's on now: the latest programme started on the channel, found through the (channelId, start) index. One row per
 * channel by construction, so the lists need no GROUP BY, which made SQLite build and sort the whole list per page.
 */
internal const val NOW_JOIN =
    "LEFT JOIN programmes p ON p.rowId = (SELECT rowId FROM programmes WHERE channelId = i.tvgId AND start <= :now " +
        "AND stop > :now ORDER BY start DESC LIMIT 1)"

/**
 * A tab's categories with how many streams each shows, in the playlist's order, for the category chips. Every column
 * it reads is in the category index ([TunedDatabase.CATEGORY_INDEX]), so it never opens a row.
 */
const val GROUP_COUNTS =
    "SELECT groupName, COUNT(*) AS count FROM items " +
        "WHERE kind = :kind AND COALESCE(region, 'none') NOT IN (:hidden) AND ('g:' || kind || ':' || groupName) NOT IN (:hidden) " +
        "AND NOT ('scan:dead' IN (:hidden) AND id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
        "$HIDDEN_CHANNEL AND (:adult OR adult = 0) " +
        "$KIDS_ONLY_TAGS $TAGGED_HIDDEN " +
        "GROUP BY groupName ORDER BY MIN(sortOrder)"

/** Hidden countries, groups, dead channels, manually hidden channels and empty event slots stay out; the group chip and search narrow. */
internal const val CHANNEL_VISIBLE =
    "i.kind = 0 AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:0:' || i.groupName) NOT IN (:hidden) " +
        "AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
        "$HIDDEN_CHANNEL_I " +
        "$TAGGED_HIDDEN_I " +
        "AND (:adult OR i.adult = 0) $KIDS_ONLY_I"

internal const val CHANNEL_FILTER =
    "$CHANNEL_VISIBLE AND (:group IS NULL OR i.groupName = :group) " +
        "AND (:query = '' OR i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :match) OR i.tvgId IN (" +
        // An event search ("UFC") also finds the channels showing it now or within the hour.
        "SELECT channelId FROM programmes WHERE start > :now - 86400000 AND start < :now + 3600000 AND stop > :now " +
        "AND title LIKE '%' || :query || '%'))"

/**
 * Live TV's quick filters ([com.tunedplayer.app.ui.browse.LiveQuick]), on top of the chip chosen. `:topic` is a kind of channel's
 * full-text query ([com.tunedplayer.app.core.LiveTopic.fullText]) on channel names, or '' for any channel; the categories that
 * match it come in `:quick` as `g:<category>`, since a category has no full-text index. `:quick` also holds the country
 * tags to keep, or `any`, and `adult` for the Adult filter, which keeps only channels marked adult (and those show only
 * while unlocked, through `:adult`). A channel with no country found has none to match, so a country or language
 * leaves it out. `:quality` is a picture quality's full-text query ([com.tunedplayer.app.core.ChannelQuality.fullText])
 * or ''. `guide`, `catchup` and `watched` in `:quick` keep the channels with a guide from now on, those that keep
 * recordings, and those this profile has watched. `:genre` keeps the channels whose programme on now ([NOW_JOIN]'s
 * `p`) is of that kind ([com.tunedplayer.app.core.ProgrammeGenre.code]), or 0 for any.
 */
internal const val LIVE_QUICK_ROWS =
    "AND (:topic = '' OR ('g:' || i.groupName) IN (:quick) " +
        "OR i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :topic)) " +
        "AND ('any' IN (:quick) OR i.region IN (:quick)) " +
        "AND ('adult' NOT IN (:quick) OR i.adult = 1) " +
        "AND (:quality = '' OR i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :quality)) " +
        "AND ('guide' NOT IN (:quick) OR EXISTS (SELECT 1 FROM programmes WHERE channelId = i.tvgId AND stop > :now)) " +
        "AND ('catchup' NOT IN (:quick) OR i.id IN (SELECT itemId FROM catchup_items)) " +
        "AND ('watched' NOT IN (:quick) OR i.id IN (SELECT itemId FROM history WHERE profileId = $ME))"

/** [LIVE_QUICK_ROWS] and the kind of programme on now (`:genre`), which reads [NOW_JOIN]'s `p`. */
const val LIVE_QUICK = "$LIVE_QUICK_ROWS AND (:genre = 0 OR p.genre = :genre)"

/**
 * Movies/Shows language chip: keep rows whose [ItemEntity.region] is in `:langs`, or every language when `any` is in
 * `:langs` (same shape as [LIVE_QUICK_ROWS]'s country/language keys). Untagged rows (`region` NULL) match no language,
 * so a chosen language leaves them out. Uses the region index — never re-parses names.
 */
internal const val TITLE_LANG = "AND ('any' IN (:langs) OR i.region IN (:langs))"

/** [TITLE_LANG] for the per-show table ([ShowGroupEntity]). */
internal const val TITLE_LANG_S = "AND ('any' IN (:langs) OR s.region IN (:langs))"

/**
 * The genre filters ([com.tunedplayer.app.core.TitleGenre]): `:genreMask` is the genres chosen, 0 for none, and a title
 * is kept only when it is in every one of them (Melvin, 2026-12-12: mix and match). It reads the mask kept on each row
 * ([TitleGenresSql]), one bit test per row; a title TMDB hasn't answered for yet has none, so it waits until it has.
 */
internal const val GENRES_I = "AND (:genreMask = 0 OR (i.genreMask & :genreMask) = :genreMask)"

/** [GENRES_I] for the per-show table. */
internal const val GENRES_S = "AND (:genreMask = 0 OR (s.genreMask & :genreMask) = :genreMask)"

/**
 * Movies (or any one kind) with everything that narrows the tab: hidden countries and groups, the group chip,
 * Favourites, one of the person's own lists, the language chip and the search. Each sort adds its own ORDER BY
 * ([ItemDao.items]).
 */
internal const val TITLE_SEARCH = "i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :match)"
internal const val OPTIONAL_SEARCH = "(:query = '' OR $TITLE_SEARCH)"
internal const val TITLE_GROUP = "(:group IS NULL OR i.groupName = :group)"

internal const val TITLE_VISIBLE = """
        WHERE i.kind = :kind
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $TAGGED_HIDDEN_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
            $TITLE_LANG
            AND $TITLE_GROUP
            AND (:favouritesOnly = 0 OR i.id IN (SELECT itemId FROM favourites WHERE profileId = $ME))
            AND (:listId = 0 OR i.id IN (SELECT itemId FROM list_items WHERE listId = :listId))
            AND $OPTIONAL_SEARCH
            $GENRES_I
"""

internal const val TITLE_FILTER = "$TITLE_VISIBLE $LIBRARY_COPY_FILMS_HIDDEN"

/** One row per show, from its episodes, with how many the profile hasn't seen of a show it has started. */
internal const val SHOW_SUMMARY = """
        SELECT showKey, MIN(showName) AS showName, MAX(logo) AS logo, MIN(groupName) AS groupName, COUNT(*) AS episodes,
            SUM(CASE WHEN i.showKey IN (SELECT showKey FROM seen_episodes WHERE profileId = $ME)
                AND i.id NOT IN (SELECT itemId FROM seen_episodes WHERE profileId = $ME)
                $NOT_STAND_IN_I
                THEN 1 ELSE 0 END) AS newEpisodes
        FROM items i
"""

/**
 * [TITLE_FILTER] for [SHOW_SUMMARY]: the shows with an episode left in, one row each. Each sort adds its ORDER BY.
 * Favourites are the shows favourited whole (`:favouriteShows`, their keys from [com.tunedplayer.app.data.FavouriteShows])
 * and the shows with a favourite episode.
 */
internal const val SHOW_VISIBLE = """
        WHERE i.kind = 2 AND i.showKey IS NOT NULL
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $TAGGED_HIDDEN_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
            $TITLE_LANG
            AND $TITLE_GROUP
            AND (:favouritesOnly = 0 OR i.id IN (SELECT itemId FROM favourites WHERE profileId = $ME)
                OR i.showKey IN (:favouriteShows))
            AND $OPTIONAL_SEARCH
            AND (:genreMask = 0 OR i.showKey IN (
                SELECT g.showKey FROM show_groups g WHERE (g.genreMask & :genreMask) = :genreMask))
"""

internal const val SHOW_FILTER = "$SHOW_VISIBLE $LIBRARY_COPY_SHOW_ITEMS_HIDDEN GROUP BY showKey"

/** A show's newest change, year and rating from [ShowGroupEntity], for sorting [SHOW_FILTER]'s rows. */
internal const val SHOW_ADDED = "(SELECT MAX(g.added) FROM show_groups g WHERE g.showKey = i.showKey)"
internal const val SHOW_YEAR = "(SELECT MAX(g.year) FROM show_groups g WHERE g.showKey = i.showKey)"
internal const val SHOW_RATING = "(SELECT MAX(g.rating) FROM show_groups g WHERE g.showKey = i.showKey)"
