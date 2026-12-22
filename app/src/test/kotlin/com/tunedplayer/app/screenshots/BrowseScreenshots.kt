package com.tunedplayer.app.screenshots

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.Locks
import com.tunedplayer.app.core.PinnedGroups
import com.tunedplayer.app.core.PosterLayout
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.data.HomeCarouselStore
import com.tunedplayer.app.data.PhoneGuide
import com.tunedplayer.app.data.StartTab
import com.tunedplayer.app.data.SyncProgress
import com.tunedplayer.app.data.db.CurrentProfileEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.ui.DownloadsRoute
import com.tunedplayer.app.ui.EventsRoute
import com.tunedplayer.app.ui.GuideRoute
import com.tunedplayer.app.ui.HomeRoute
import com.tunedplayer.app.ui.MovieRoute
import com.tunedplayer.app.ui.ProfilesRoute
import com.tunedplayer.app.ui.SearchRoute
import com.tunedplayer.app.ui.ShowRoute
import com.tunedplayer.app.ui.browse.FirstDownload
import com.tunedplayer.app.ui.browse.FirstRun
import com.tunedplayer.app.ui.browse.HomeRail
import com.tunedplayer.app.ui.browse.ProfileQuickMenu
import com.tunedplayer.app.ui.browse.RefreshBar
import com.tunedplayer.app.ui.browse.UpdatingBar
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Home and its tabs, search, details, the guide, Live Events, Downloads and profiles. */
@RunWith(RobolectricTestRunner::class)
class BrowseScreenshots : Screenshots() {
    @Test fun liveTv() = shot("browse-live-tv", HomeRoute, wait = "Maple News 24")

    /** Phone default: swipeable now-and-next timeline (Melvin, 2026-12-12, UHF-inspired). */
    @Test
    fun liveTvTimeline() =
        shot("browse-live-tv-timeline", HomeRoute, wait = "Maple News 24", settings = DARK.copy(phoneGuide = PhoneGuide.TIMELINE))

    /** Channel list on a phone when Settings › Phone Live TV guide is Channel list. */
    @Test
    fun liveTvList() = shot("browse-live-tv-list", HomeRoute, wait = "Maple News 24", settings = DARK.copy(phoneGuide = PhoneGuide.LIST))

    /** Settings › Open on › Favourites: Live TV with the Favourites chip already on (wife-test land-on-my-TV). */
    @Test
    fun liveTvFavouritesOpen() = shot(
        "browse-live-tv-favourites-open",
        HomeRoute,
        wait = "Maple News 24",
        settings = DARK.copy(startTab = StartTab.FAVOURITES, phoneGuide = PhoneGuide.LIST),
    )

    /** A locked channel stays in the list with a padlock (docs/decisions/profiles.md). */
    @Test
    fun liveTvLocked() = shot(
        "browse-live-tv-locked",
        HomeRoute,
        wait = text(R.string.lock_locked),
        settings = DARK.copy(locks = setOf(Locks.channelKey(1L))),
    )

    /** A group pinned to the front of the chips, with its pin showing. */
    @Test
    fun liveTvPinned() = shot(
        "browse-live-tv-pinned",
        HomeRoute,
        wait = "Maple News 24",
        settings =
            DARK.copy(
                phoneGuide = PhoneGuide.LIST,
                pinnedGroups = PinnedGroups.toggle("", ContentKind.LIVE.code, "UK | News"),
            ),
        // The groups come after Favourites and Recent, off the right edge: scroll the chips to the pinned one.
        then = {
            val chips = hasScrollAction() and hasAnyDescendant(hasText(text(R.string.filter_favourites)))
            compose.waitUntil(15_000L) {
                runCatching { compose.onNode(chips).performScrollToNode(hasText("UK | News", substring = true)) }.isSuccess
            }
        },
    )

    /** A chosen group, with Pin to the front and Hide this group as chips of their own beside it. */
    @Test
    fun liveTvGroupChosen() = shot(
        "browse-live-tv-group-chosen",
        HomeRoute,
        wait = "Maple News 24",
        // Channel list: the phone timeline's programme strips are also horizontal scrollables and can dispose the
        // chips LazyRow mid-scroll (flake on CI after TIMELINE became the phone default).
        settings = DARK.copy(phoneGuide = PhoneGuide.LIST),
        then = {
            // Prefer the chips row that holds Favourites. Scroll by index: FlowRow group chips break
            // performScrollToNode for mid-row names (CI failure on this shot).
            val chips = hasScrollAction() and hasAnyDescendant(hasText(text(R.string.filter_favourites)))
            val group = hasText("CA | News", substring = true)
            compose.waitUntil(15_000L) {
                val node = compose.onAllNodes(chips).fetchSemanticsNodes().firstOrNull() ?: return@waitUntil false
                val count =
                    node.config.getOrNull(androidx.compose.ui.semantics.SemanticsProperties.CollectionInfo)?.columnCount
                        ?: return@waitUntil false
                // Events + Filters + All + Favourites + Recent + groups — wait until categories have loaded.
                if (count < 10) return@waitUntil false
                for (i in 0 until count) {
                    runCatching { compose.onNode(chips).performScrollToIndex(i) }
                    if (compose.onAllNodes(group).fetchSemanticsNodes().isNotEmpty()) return@waitUntil true
                }
                false
            }
            compose.onNode(group).performClick()
            compose.waitForIdle()
            // Pin/Hide sit in the same FlowRow as the chosen group; wait for them rather than scrolling again.
            compose.waitUntil(15_000L) {
                compose.onAllNodes(hasText(text(R.string.group_hide))).fetchSemanticsNodes().isNotEmpty()
            }
        },
    )

    /** Live TV's Filters sheet: Type, Quality, On now, Show only (guide, catch-up, watched) and the countries. */
    @Test
    fun liveTvFilters() = shot(
        "browse-live-tv-filters",
        HomeRoute,
        wait = "Maple News 24",
        then = { openFilters() },
        // The sheet is a window of its own, so the picture takes in every window.
        overlay = {},
    )

    /** The Filters panel on a TV: the whole screen, no drag handle, the remote on the first type. */
    @Test
    @Config(qualifiers = TV)
    fun liveTvFiltersTv() = shot(
        "browse-live-tv-filters-tv",
        HomeRoute,
        wait = "Maple News 24",
        then = { openFilters() },
        overlay = {},
    )

    /** Several filters chosen: the chip names the first two and how many more. */
    @Test
    fun liveTvFiltersChosen() = shot(
        "browse-live-tv-filters-chosen",
        HomeRoute,
        wait = "Maple News 24",
        then = {
            openFilters()
            for (chip in listOf(R.string.live_filter_uhd, R.string.live_filter_guide, R.string.live_filter_catch_up)) {
                compose.onNode(filterSheet()).performScrollToNode(hasText(text(chip)))
                compose.onNode(hasText(text(chip))).performClick()
            }
            compose.onNode(hasText(text(R.string.live_filters_done))).performClick()
        },
    )

    /** The sheet's list: the one that scrolls and holds its title. */
    private fun filterSheet() = hasScrollAction() and hasAnyDescendant(hasText(text(R.string.live_filters_title)))

    /** Opens the Filters sheet and waits for what it offers, which it reads as it opens. */
    private fun openFilters() {
        compose.onNode(hasText(text(R.string.live_filters))).performClick()
        compose.waitUntil(15_000L) { compose.onAllNodes(filterSheet()).fetchSemanticsNodes().isNotEmpty() }
        compose.waitUntil(15_000L) {
            runCatching { compose.onNode(filterSheet()).performScrollToNode(hasText(text(R.string.live_filter_uhd))) }.isSuccess
        }
        compose.onNode(filterSheet()).performScrollToNode(hasText(text(R.string.live_filters_type)))
    }

    @Test
    @Config(qualifiers = TV)
    fun liveTvOnTv() = shot("browse-live-tv-tv", HomeRoute, wait = "Maple News 24")

    /** Tuned's mark heads the rail in the upper left, on the light theme too (Melvin, 2026-11-21). */
    @Test
    @Config(qualifiers = TV)
    fun liveTvOnTvLight() = shot("browse-live-tv-tv-light", HomeRoute, wait = "Maple News 24", settings = LIGHT)

    /** The guide grid on Melvin's TV: the channel column is 260 dp wide, so long names show (Melvin, 2026-11-21). */
    @Test
    @Config(qualifiers = "w853dp-h480dp-land-television-xhdpi")
    fun guideGridOnTv() = shot("browse-guide-grid-tv", HomeRoute, wait = "Maple News 24", settings = DARK.copy(liveGrid = true))

    /** Melvin's TV (853 by 480 dp) with every rail item: the rail scrolls under the mark rather than cutting Settings off. */
    @Test
    @Config(qualifiers = "w853dp-h480dp-land-television-xhdpi")
    fun liveTvOnSmallTvWithProfiles() =
        shot("browse-live-tv-tv-small-profiles", HomeRoute, wait = "Maple News 24", settings = DARK.copy(profileCount = 2))

    @Test fun liveTvLight() = shot("browse-live-tv-light", HomeRoute, wait = "Maple News 24", settings = LIGHT)

    /**
     * For you with New for you in frame. Wait on the rail (always composed), then scroll — Featured can fill the
     * viewport so Popular / New for you are not in the semantics tree yet.
     */
    @Test
    fun forYou() = shot(
        "browse-for-you",
        HomeRoute,
        wait = text(R.string.tab_for_you),
        settings = DARK.copy(startTab = StartTab.HOME),
        then = {
            compose.onNodeWithTag("for_you").performScrollToNode(hasText(text(R.string.for_you_new)))
        },
    )

    /**
     * For you hero under-card: kind · genre · year · runtime and age badge from the device TMDB cache (SWIPTV-style).
     * Inspection mode (see [Screenshots.shot]) keeps the carousel from advancing while device-cache blurbs fill the
     * meta line. Wait on the rail first (Featured can hide Popular off-screen), then scroll Featured into frame.
     */
    @Test
    fun forYouHero() = shot(
        "browse-for-you-hero",
        HomeRoute,
        wait = text(R.string.tab_for_you),
        settings = DARK.copy(startTab = StartTab.HOME),
        then = {
            compose.onNodeWithTag("for_you").performScrollToNode(hasTestTag("for_you_hero"))
            compose.waitUntil(15_000L) {
                compose.onAllNodes(hasText("Show · Drama · 2024 · 45m", substring = true)).fetchSemanticsNodes().isNotEmpty()
            }
        },
    )

    /**
     * For you with Featured (hero) hidden — shelves start at the top (Home density, 2026-12-13). Wait for the tab
     * (the Play move banner can push Popular movies below the first frame). Shelves fill after the tab name, so
     * keep scrolling until Harbour Town is in the list, the same wait Live TV chips use.
     */
    @Test
    fun forYouHeroHidden() = shot(
        "browse-for-you-hero-hidden",
        HomeRoute,
        wait = text(R.string.tab_for_you),
        settings = DARK.copy(startTab = StartTab.HOME, showForYouHero = false),
        then = {
            compose.waitUntil(15_000L) {
                runCatching {
                    compose.onNodeWithTag("for_you").performScrollToNode(hasText("Harbour Town"))
                }.isSuccess
            }
        },
    )

    /** Quiet Customize at the bottom opens the shared Home rows editor (UHF-inspired, 2026-12-12). */
    @Test
    fun forYouCustomize() = shot(
        "browse-for-you-customize",
        HomeRoute,
        // Rail is always composed; Popular can sit below Featured and miss the 15s wait under load.
        wait = text(R.string.tab_for_you),
        settings = DARK.copy(startTab = StartTab.HOME),
        // LazyColumn only composes visible rows; scroll the list to the node rather than looking it up first.
        then = {
            compose.onNodeWithTag("for_you").performScrollToNode(hasText(text(R.string.for_you_customize)))
        },
    )

    /** For you with a Collection shelf (typed titles matched into the playlist) after QuietStart. */
    @Test
    fun forYouCustomHome() {
        runBlocking(Dispatchers.IO) {
            HomeCarouselStore(app).set(
                DARK.profileId,
                HomeCarousels.encode(
                    listOf(
                        HomeCarousels.Carousel(
                            id = "c1",
                            kind = HomeCarousels.Kind.COLLECTION,
                            title = "Weekend picks",
                            coverUrl = "https://example.com/weekend.gif",
                            collectionTitles = "Glass Harbour\nHarbour Town",
                        ),
                        HomeCarousels.Carousel(
                            id = "c2",
                            kind = HomeCarousels.Kind.LIVE_EVENTS,
                            title = "NHL tonight",
                            eventQuery = "NHL",
                        ),
                    ),
                ),
            )
            app.container.quietStart.openNow()
        }
        shot(
            "browse-for-you-custom-home",
            HomeRoute,
            // Collection shelves fill after QuietStart; wait for the shelf title, not a Room-first favourite.
            wait = "Weekend picks",
            settings = DARK.copy(startTab = StartTab.HOME),
            then = {
                compose.onNodeWithTag("for_you").performScrollToNode(hasText("Weekend picks"))
            },
        )
    }

    /** The same Home on a TV: scroll New for you into frame under the hero. */
    @Test
    @Config(qualifiers = TV)
    fun forYouOnTv() = shot(
        "browse-for-you-tv",
        HomeRoute,
        // Featured fills a 540 dp TV; wait on the rail, then scroll shelves into composition.
        wait = text(R.string.tab_for_you),
        settings = DARK.copy(startTab = StartTab.HOME),
        then = {
            compose.onNodeWithTag("for_you").performScrollToNode(hasText(text(R.string.for_you_new)))
        },
    )

    @Test fun movies() = shot("browse-movies", HomeRoute, wait = "Glass Harbour", settings = DARK.copy(startTab = StartTab.MOVIES))

    @Test
    @Config(qualifiers = TV)
    fun moviesOnTv() = shot("browse-movies-tv", HomeRoute, wait = "Northern Lights", settings = DARK.copy(startTab = StartTab.MOVIES))

    @Test fun shows() = shot("browse-shows", HomeRoute, wait = "Snowline", settings = DARK.copy(startTab = StartTab.SHOWS))

    @Test fun showsLight() = shot("browse-shows-light", HomeRoute, wait = "Snowline", settings = LIGHT.copy(startTab = StartTab.SHOWS))

    /** Shows › Favourites with a show favourited whole, from its page's heart or its poster's long press (2026-11-27). */
    @Test
    fun showsFavourites() = shot(
        "browse-shows-favourites",
        HomeRoute,
        wait = "Snowline",
        settings = DARK.copy(startTab = StartTab.SHOWS),
        then = {
            compose.onNode(hasText(text(R.string.filter_favourites)).and(isSelectable())).performClick()
            compose.waitUntil(15_000L) { compose.onAllNodes(hasText("Snowline")).fetchSemanticsNodes().isEmpty() }
            compose.waitUntil(15_000L) { compose.onAllNodes(hasText("Harbour Town")).fetchSemanticsNodes().isNotEmpty() }
        },
    )

    // On TV, the first show poster can sit below Continue Watching and Favourites. Wait for a loaded group badge,
    // which is visible across the top and is not duplicated in those rows.
    @Test
    @Config(qualifiers = TV)
    fun showsOnTv() = shot("browse-shows-tv", HomeRoute, wait = "Drama", settings = DARK.copy(startTab = StartTab.SHOWS))

    /**
     * Continue watching's Edit, open on Shows: each episode with a cross to remove it, and Clear all (Melvin, 2026-11-29:
     * "Is there a way to clear continue watching shows in tv shows and movies?").
     */
    @Test
    fun showsContinueEdit() = shot(
        "browse-shows-continue-edit",
        HomeRoute,
        wait = "Snowline",
        settings = DARK.copy(startTab = StartTab.SHOWS),
        then = { compose.onAllNodes(hasText(text(R.string.continue_edit))).onFirst().performClick() },
    )

    /** Clear all asks first, since the places can't come back. */
    @Test
    fun showsContinueClear() = shot(
        "browse-shows-continue-clear",
        HomeRoute,
        wait = "Snowline",
        settings = DARK.copy(startTab = StartTab.SHOWS),
        then = {
            compose.onAllNodes(hasText(text(R.string.continue_edit))).onFirst().performClick()
            compose.onAllNodes(hasText(text(R.string.continue_clear_all))).onFirst().performClick()
        },
    )

    /** The same on a TV, where there are no long-press menus: a full-screen panel, the remote on the first episode. */
    @Test
    @Config(qualifiers = TV)
    fun showsContinueEditOnTv() = shot(
        "browse-shows-continue-edit-tv",
        HomeRoute,
        wait = "Drama",
        settings = DARK.copy(startTab = StartTab.SHOWS),
        then = {
            // A TV's grid opens scrolled past the rows across its top, so Edit is brought back into the tree first.
            val edit = hasText(text(R.string.continue_edit))
            // The lazy lists (the grid, never the rail) take a scroll to their first row, where Continue watching sits.
            val lazyLists = SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollToIndex)
            compose.onAllNodes(lazyLists).fetchSemanticsNodes().indices.forEach { i ->
                runCatching { compose.onAllNodes(lazyLists)[i].performScrollToIndex(0) }
            }
            compose.waitUntil(15_000L) { compose.onAllNodes(edit).fetchSemanticsNodes().isNotEmpty() }
            compose.onAllNodes(edit).onFirst().performClick()
        },
    )

    /** Movies' sort, open: the order in use ticked (Melvin, 2026-11-20: "sort by newest first or sort by the rating"). */
    @Test
    fun moviesSortMenu() = shot(
        "browse-movies-sort",
        HomeRoute,
        wait = "Glass Harbour",
        settings = DARK.copy(startTab = StartTab.MOVIES),
        then = { compose.onNode(hasText(text(R.string.sort_chip))).performClick() },
    )

    /** Movies' layout menu: Comfortable / Compact and chrome toggles (2026-12-12, Chillio Layout feel). */
    @Test
    fun moviesLayoutMenu() = shot(
        "browse-movies-layout",
        HomeRoute,
        wait = "Glass Harbour",
        settings = DARK.copy(startTab = StartTab.MOVIES),
        then = { compose.onNode(hasText(text(R.string.layout_chip))).performClick() },
    )

    /** Movies in Compact density — more columns, one title line. */
    @Test
    fun moviesCompact() {
        runBlocking(Dispatchers.IO) {
            app.container.posterLayouts.set(
                DARK.profileId,
                PosterLayout.encode(PosterLayout.Choice(density = PosterLayout.Density.COMPACT)),
            )
        }
        shot(
            "browse-movies-compact",
            HomeRoute,
            wait = "Glass Harbour",
            settings = DARK.copy(startTab = StartTab.MOVIES),
        )
    }

    /** Movies' Genres sheet: every genre, several chosen at once (Melvin, 2026-12-12: "mix and match"). */
    @Test
    fun moviesGenres() = shot(
        "browse-movies-genres",
        HomeRoute,
        wait = "Glass Harbour",
        settings = DARK.copy(startTab = StartTab.MOVIES),
        then = {
            pickGenres(R.string.vod_genre_drama, R.string.vod_genre_comedy)
        },
        overlay = {},
    )

    /** Drama and Comedy chosen: only the films in both, the chip naming them. */
    @Test
    fun moviesGenresChosen() = shot(
        "browse-movies-genres-chosen",
        HomeRoute,
        wait = "Glass Harbour",
        settings = DARK.copy(startTab = StartTab.MOVIES),
        then = {
            pickGenres(R.string.vod_genre_drama, R.string.vod_genre_comedy)
            compose.onNode(hasText(text(R.string.vod_filters_done))).performClick()
            compose.waitUntil(15_000L) { compose.onAllNodes(hasText("Glass Harbour")).fetchSemanticsNodes().isEmpty() }
        },
    )

    /** The Genres sheet's list: the one that scrolls and holds its title. */
    private fun genreSheet() = hasScrollAction() and hasAnyDescendant(hasText(text(R.string.vod_filters_title)))

    /** Opens the Genres sheet and picks [genres] in it (a category chip behind can have the same name). */
    private fun pickGenres(vararg genres: Int) {
        compose.onNode(hasText(text(R.string.vod_filters))).performClick()
        compose.waitUntil(15_000L) { compose.onAllNodes(genreSheet()).fetchSemanticsNodes().isNotEmpty() }
        for (genre in genres) compose.onNode(hasText(text(genre)) and hasAnyAncestor(genreSheet())).performClick()
    }

    /** Movies sorted by rating, the chip naming the order. */
    @Test
    fun moviesTopRated() = shot(
        "browse-movies-top-rated",
        HomeRoute,
        wait = "Glass Harbour",
        settings = DARK.copy(startTab = StartTab.MOVIES, movieSort = TitleSort.Order.RATING),
    )

    /**
     * Shows newest first, apart from the Movies sort. Snowline is not on the first screen once Continue watching,
     * Favourites and the Play move banner sit above the grid, so wait for the Recently added chip and the newest show.
     */
    @Test
    fun showsRecentlyAdded() = shot(
        "browse-shows-recently-added",
        HomeRoute,
        wait = text(R.string.sort_added),
        settings = DARK.copy(startTab = StartTab.SHOWS, showSort = TitleSort.Order.ADDED),
        then = {
            compose.waitUntil(15_000L) {
                compose.onAllNodes(hasText("Signal & Noise")).fetchSemanticsNodes().isNotEmpty()
            }
        },
    )

    @Test
    @Config(qualifiers = TV)
    fun moviesSortMenuOnTv() = shot(
        "browse-movies-sort-tv",
        HomeRoute,
        // On a TV the grid starts below Continue watching, so its first film is the one on screen.
        wait = "Northern Lights",
        settings = DARK.copy(startTab = StartTab.MOVIES, movieSort = TitleSort.Order.YEAR),
        then = { compose.onNode(hasText(text(R.string.sort_year))).performClick() },
    )

    @Test
    @Config(qualifiers = TV)
    fun moviesLayoutMenuOnTv() = shot(
        "browse-movies-layout-tv",
        HomeRoute,
        wait = "Northern Lights",
        settings = DARK.copy(startTab = StartTab.MOVIES),
        then = { compose.onNode(hasText(text(R.string.layout_chip))).performClick() },
    )

    /** Films filed under "EN" still show with only Canada and the United States on (Melvin, 2026-11-20). */
    @Test
    fun moviesUsCanada() = shot(
        "browse-movies-us-canada",
        HomeRoute,
        wait = "Glass Harbour",
        settings =
            DARK.copy(startTab = StartTab.MOVIES, hiddenRegions = SampleData.allButUsCanada, seenRegions = SampleData.regions),
    )

    /** With more than one profile, the profile button sits beside the search box, as tall as it. */
    @Test
    fun showsWithProfiles() =
        shot("browse-shows-profiles", HomeRoute, wait = "Snowline", settings = DARK.copy(startTab = StartTab.SHOWS, profileCount = 2))

    /** Profile badge quick menu: Switch profile / playlist, Refresh, Settings, Incognito (docs/decisions/profiles.md). */
    @Test
    fun profileQuickMenu() = shot(
        "browse-profile-quick-menu",
        HomeRoute,
        wait = text(R.string.profile_incognito),
        settings = DARK.copy(profileCount = 2),
        overlay = {
            ProfileQuickMenu(
                kidsProfile = false,
                refreshing = false,
                onDismiss = {},
                onSwitchProfile = {},
                onSwitchPlaylist = {},
                onRefreshNow = {},
                onOpenSettings = {},
            )
        },
    )

    /** Kids profile: quick menu only offers Switch profile. */
    @Test
    fun profileQuickMenuKids() = shot(
        "browse-profile-quick-menu-kids",
        HomeRoute,
        wait = text(R.string.profile_switch),
        settings = DARK.copy(profileCount = 2, kidsProfile = true),
        overlay = {
            ProfileQuickMenu(
                kidsProfile = true,
                refreshing = false,
                onDismiss = {},
                onSwitchProfile = {},
                onSwitchPlaylist = {},
                onRefreshNow = {},
                onOpenSettings = {},
            )
        },
    )

    @Test
    @Config(qualifiers = TV)
    fun liveTvOnTvWithProfiles() =
        shot("browse-live-tv-tv-profiles", HomeRoute, wait = "Maple News 24", settings = DARK.copy(profileCount = 2))

    @Test
    @Config(qualifiers = TABLET)
    fun liveTvTablet() = shot("browse-live-tv-tablet", HomeRoute, wait = "Maple News 24")

    @Test fun show() = shot("browse-show", ShowRoute(Episodes.showKey("Harbour Town"), "Harbour Town"), wait = "Harbour Town")

    /** A TV show opens full screen with a cinematic hero, season tabs and an episode thumbnail grid. */
    @Test
    @Config(qualifiers = TV)
    fun showOnTv() = shot("browse-show-tv", ShowRoute(Episodes.showKey("Harbour Town"), "Harbour Town"), wait = "Season 1")

    @Test fun movie() = shot("browse-movie", MovieRoute(SampleData.MOVIE_IDS), wait = "Northern Lights")

    /** Catch-up channel guide: logo strip, day groups and a one-line synopsis (SWIPTV Replays polish). */
    @Test fun guide() = shot("browse-guide", GuideRoute(1), wait = text(R.string.catchup_channels))

    @Test fun guideLight() = shot("browse-guide-light", GuideRoute(1), wait = text(R.string.catchup_channels), settings = LIGHT)

    @Test fun search() = shot("browse-search", SearchRoute("hockey"), wait = "Riverton Hockey Hour")

    /** A provider-style film title, found by the words a person types. */
    @Test
    fun searchProviderTitle() {
        runBlocking(Dispatchers.IO) {
            val name = "EN - The Winter Clause 1 (1994)"
            app.container.db.items().insertAll(
                listOf(
                    ItemEntity(
                        id = PROVIDER_TITLE_ID,
                        kind = ContentKind.MOVIE.code,
                        name = name,
                        searchName = Search.indexText(name),
                        groupName = "Holiday",
                        region = "EN",
                        adult = false,
                        logo = null,
                        url = "http://example.invalid/winter",
                        tvgId = null,
                        showKey = null,
                        showName = null,
                        season = null,
                        episode = null,
                        sortOrder = 200,
                    ),
                ),
            )
        }
        shot("browse-search-provider-title", SearchRoute("The Winter Clause"), wait = "Holiday")
    }

    @Test fun searchLight() = shot("browse-search-light", SearchRoute("hockey"), wait = "Riverton Hockey Hour", settings = LIGHT)

    /** Whole-guide search: later programmes, with the day and time they start and their channel. */
    @Test fun searchGuide() = shot("browse-search-guide", SearchRoute("planet wild"), wait = text(R.string.search_in_guide))

    // On a TV the box's Clear and mic buttons sit beside it, where Right on the remote reaches them (2026-11-21).
    // A film query shows the movie source badge under the poster.
    @Test
    @Config(qualifiers = TV)
    fun searchOnTv() = shot("browse-search-tv", SearchRoute("northern lights"), wait = "Northern Lights")

    /** Idle TV Search: alphabet pad on the left, Popular posters filling the right (Melvin, 2026-12-15). */
    @Test
    @Config(qualifiers = TV)
    fun searchOnTvIdle() = shot(
        "browse-search-tv-idle",
        SearchRoute(""),
        // The Quiet Season's sample rating arrives with its poster, after the Popular heading.
        wait = "8.2",
    )

    @Test fun events() = shot("browse-events", EventsRoute, wait = text(R.string.events_title))

    /** Pay-per-view slots with no guide: the events come from their names, one with a time and one without. */
    @Test
    fun eventsFromChannelNames() {
        runBlocking(Dispatchers.IO) {
            // Two hours from now, on the hour, written the way providers write it ("PPV 1: UFC 312 9PM ET").
            val at = ZonedDateTime.now(ZoneId.of("America/Toronto")).plusHours(2)
            val time = at.format(DateTimeFormatter.ofPattern("h a", Locale.US)).replace(" ", "")
            val names =
                listOf(
                    "US| PPV 1: UFC 312 $time ET",
                    "US| PPV 2: UFC 312 $time ET",
                    "US| NHL 05: Leafs vs Canucks",
                    "US| PPV 3",
                    "US| NFL 01 -- No Event Streaming --",
                )
            app.container.db.items().insertAll(
                names.mapIndexed { i, name ->
                    ItemEntity(
                        id = EVENT_IDS + i,
                        kind = ContentKind.LIVE.code,
                        name = name,
                        searchName = Search.normalize(name),
                        groupName = "US | PPV",
                        region = "US",
                        adult = false,
                        logo = null,
                        url = "http://example.invalid/ppv$i",
                        tvgId = null,
                        showKey = null,
                        showName = null,
                        season = null,
                        episode = null,
                        sortOrder = 100 + i,
                    )
                },
            )
        }
        shot("browse-events-from-names", EventsRoute, wait = "UFC 312")
    }

    @Test fun downloads() = shot("browse-downloads", DownloadsRoute, wait = text(R.string.downloads))

    @Test fun downloadsLight() = shot("browse-downloads-light", DownloadsRoute, wait = text(R.string.downloads), settings = LIGHT)

    @Test
    fun emptyDownloadsWithRules() {
        runBlocking(Dispatchers.IO) {
            val downloads = app.container.db.downloads()
            downloads.all().first().forEach { downloads.delete(it.itemId) }
        }
        shot("browse-downloads-empty-rules", DownloadsRoute, wait = text(R.string.downloads_empty))
    }

    /** Series recording rules on Downloads (Melvin, 2026-12-05). */
    @Test fun seriesRules() = shot("browse-series-rules", DownloadsRoute, wait = text(R.string.series_rules))

    /** Downloads from the tablet rail on Home. Phones reach it from For you's search row; the phone bar no longer has it. */
    @Test
    @Config(qualifiers = TABLET)
    fun downloadsOnHome() = shot(
        "browse-downloads-home",
        HomeRoute,
        wait = "Maple News 24",
        then = { compose.onNode(hasText(text(R.string.downloads)) and isSelectable()).performClick() },
    )

    @Test fun profiles() = shot("browse-profiles", ProfilesRoute(atStart = true), wait = text(R.string.profiles_title))

    @Test
    fun profilesLight() =
        shot("browse-profiles-light", ProfilesRoute(atStart = true), wait = text(R.string.profiles_title), settings = LIGHT)

    /**
     * "Who's watching?" on a TV: the glow fills the screen to its edges, the profiles sit inside the overscan margin,
     * and the remote starts on the first one.
     */
    @Test
    @Config(qualifiers = TV)
    fun profilesOnTv() = shot("browse-profiles-tv", ProfilesRoute(atStart = true), wait = text(R.string.profiles_title))

    @Test
    @Config(qualifiers = TV)
    fun profilesOnTvLight() =
        shot("browse-profiles-tv-light", ProfilesRoute(atStart = true), wait = text(R.string.profiles_title), settings = LIGHT)

    /** "Who's watching?" opened from the TV's rail: the glow shows behind the title, with no bar over it (Melvin, 2026-11-21). */
    @Test
    @Config(qualifiers = TV)
    fun profilesFromHomeOnTv() = shot("browse-profiles-home-tv", ProfilesRoute(), wait = text(R.string.profiles_title))

    @Test
    @Config(qualifiers = TV)
    fun profilesFromHomeOnTvLight() =
        shot("browse-profiles-home-tv-light", ProfilesRoute(), wait = text(R.string.profiles_title), settings = LIGHT)

    /** Two named profiles, one for kids, opened from Home: the names must read clearly on the dark theme. */
    @Test
    fun profilesNamed() {
        runBlocking(Dispatchers.IO) {
            val profiles = app.container.db.profiles()
            val first =
                profiles.insert(ProfileEntity(name = "Alex", colour = 0, kids = false, pinHash = null, createdAt = 0, avatar = "fox"))
            profiles.insert(ProfileEntity(name = "Sam", colour = 1, kids = true, pinHash = null, createdAt = 0))
            profiles.setCurrent(CurrentProfileEntity(profileId = first))
        }
        shot("browse-profiles-named", ProfilesRoute(atStart = false), wait = "Sam")
    }

    /** The first download's numbered steps, part way through processing the channels. */
    @Test fun firstDownload() = part("browse-first-download", "Processing channels") { FirstDownloadSample() }

    /** On a TV the steps go beside the title, so the line under them isn't cut off at the bottom. */
    @Test
    @Config(qualifiers = TV)
    fun firstDownloadTv() = part("browse-first-download-tv", "Processing channels") { FirstRunSample() }

    /** The same on Melvin's TV, which is shorter than a standard 1080p one (FirstDownloadTvTest checks it fits). */
    @Test
    @Config(qualifiers = SMALL_TV)
    fun firstDownloadSmallTv() = part("browse-first-download-small-tv", "Processing channels") { FirstRunSample() }

    /** Still downloading, from a server that gives no size: what has arrived so far. */
    @Test
    fun firstDownloadNoSize() = part("browse-first-download-no-size", "so far") {
        Box(Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
            FirstDownload(SyncProgress(SyncProgress.Step.DownloadPlaylist, 23_700_000, steps = SAMPLE_STEPS))
        }
    }

    /** The line above the lists while a refresh the person started runs. */
    @Test
    fun refreshBar() = part("browse-refresh-bar", "Step 5 of 7") {
        Column {
            RefreshBar(SyncProgress(SyncProgress.Step.DownloadGuide, 6_200_000, 18_500_000, steps = SAMPLE_STEPS))
        }
    }

    /** Quiet cue while a scheduled background refresh runs (cache stays browseable). */
    @Test
    fun updatingBar() = part("browse-updating-bar", "Updating") {
        Column {
            UpdatingBar(SyncProgress(SyncProgress.Step.DownloadGuide, 6_200_000, 18_500_000, steps = SAMPLE_STEPS))
        }
    }
}

private val SAMPLE_STEPS = SyncProgress.plan(fromFile = false, xtream = true, portal = false, guide = true)

@Composable
private fun FirstDownloadSample() {
    Box(Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        FirstDownload(SyncProgress(SyncProgress.Step.ReadPlaylist, 21_600_000, 48_000_000, rows = 12_345, steps = SAMPLE_STEPS))
    }
}

/** The first run screen itself, as Home shows it, with the same sample progress. */
@Composable
private fun FirstRunSample() {
    Row(Modifier.fillMaxSize()) {
        HomeRail(selected = 0, onSelect = {}, onOpenDownloads = {}, onOpenSettings = {})
        Box(Modifier.weight(1f)) {
            FirstRun(
                refreshing = true,
                progress = SyncProgress(SyncProgress.Step.ReadPlaylist, 21_600_000, 48_000_000, rows = 12_345, steps = SAMPLE_STEPS),
                error = "",
                onRetry = {},
                onChangeLogin = {},
            )
        }
    }
}

/** Ids for the event channels [BrowseScreenshots.eventsFromChannelNames] adds, clear of the sample playlist's. */
private const val EVENT_IDS = 9_000L

/** Id for the provider-style film [BrowseScreenshots.searchProviderTitle] adds. */
private const val PROVIDER_TITLE_ID = 9_100L
