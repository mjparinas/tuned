package com.tunedplayer.app.screenshots

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.AccountSeats
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.Locks
import com.tunedplayer.app.core.ReleaseNotes
import com.tunedplayer.app.data.AppReset
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.CaptionStyle
import com.tunedplayer.app.data.HomeCarouselStore
import com.tunedplayer.app.data.LighterMode
import com.tunedplayer.app.data.db.EpisodeCollapse
import com.tunedplayer.app.premium.AccountOnlyOffer
import com.tunedplayer.app.premium.MoreDevicesOffer
import com.tunedplayer.app.premium.Offer
import com.tunedplayer.app.ui.CaptionSettingsRoute
import com.tunedplayer.app.ui.DeveloperLogRoute
import com.tunedplayer.app.ui.FavouriteGenresRoute
import com.tunedplayer.app.ui.HelpRoute
import com.tunedplayer.app.ui.HomeCarouselsRoute
import com.tunedplayer.app.ui.HomeRowsRoute
import com.tunedplayer.app.ui.RegionSettingsRoute
import com.tunedplayer.app.ui.SettingsPageRoute
import com.tunedplayer.app.ui.SettingsRoute
import com.tunedplayer.app.ui.TvScreenCalibrateRoute
import com.tunedplayer.app.ui.onboarding.QrModules
import com.tunedplayer.app.ui.settings.AccountSignIn
import com.tunedplayer.app.ui.settings.AccountSignInDialog
import com.tunedplayer.app.ui.settings.LogReport
import com.tunedplayer.app.ui.settings.ReportDialog
import com.tunedplayer.app.ui.settings.ReportRow
import com.tunedplayer.app.ui.settings.SettingRow
import com.tunedplayer.app.ui.settings.SettingsPage
import com.tunedplayer.app.ui.settings.SignOutDialog
import com.tunedplayer.app.ui.settings.SignOutDownloadsDialog
import com.tunedplayer.app.ui.settings.WhatsNew
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Settings, every one of its pages, and the screens they open. */
@RunWith(RobolectricTestRunner::class)
class SettingsScreenshots : Screenshots() {
    @Test fun settings() = shot("settings", SettingsRoute, wait = text(R.string.settings_playback))

    /** A tablet shows the pages and the page picked side by side. */
    @Test
    @Config(qualifiers = TABLET)
    fun settingsTablet() = shot("settings-tablet", SettingsRoute, wait = text(R.string.settings_playback))

    /** Settings on a TV with the theme left at the system default, which is dark there, and Tuned's mark top right. */
    @Test
    @Config(qualifiers = TV)
    fun settingsOnTv() = shot("settings-tv", SettingsRoute, wait = text(R.string.settings_playback), settings = AppSettings())

    /** The same with Light picked in Appearance: the mark still reads. */
    @Test
    @Config(qualifiers = TV)
    fun settingsOnTvLight() = shot("settings-tv-light", SettingsRoute, wait = text(R.string.settings_playback), settings = LIGHT)

    /** The cards and coloured badges in the light theme, where the badge colours are deepest. */
    @Test fun settingsLight() = shot("settings-light", SettingsRoute, wait = text(R.string.settings_playback), settings = LIGHT)

    /** Profiles and parental controls with channel locks set (docs/decisions/profiles.md). */
    @Test
    fun settingsChannelLocks() = shot(
        "settings-profiles-locks",
        SettingsPageRoute(SettingsPage.PROFILES.name),
        wait = text(R.string.settings_locks_clear),
        settings = DARK.copy(locks = setOf(Locks.channelKey(1L), Locks.groupKey("CA | News"))),
    )

    /** Lighter mode turned on, so its row says what it does. */
    @Test
    fun lighterMode() = shot(
        "settings-lighter-mode",
        SettingsPageRoute(SettingsPage.APPEARANCE.name),
        wait = text(R.string.settings_lighter),
        settings = DARK.copy(lighterMode = LighterMode.ON),
    )

    /** Warm next screens on Appearance (docs/decisions/speed.md › Speculative warm). */
    @Test
    fun warmNextScreens() = shot(
        "settings-warm-next",
        SettingsPageRoute(SettingsPage.APPEARANCE.name),
        wait = text(R.string.settings_warm_next),
        settings = DARK.copy(warmNextScreens = true),
        then = { compose.onNodeWithText(text(R.string.settings_warm_next)).performScrollTo() },
    )

    /** Calibrate screen on a TV: corner marks and the move / stretch sliders (Melvin, 2026-11-22). */
    @Test
    @Config(qualifiers = TV)
    fun tvCalibrate() = shot(
        "settings-tv-calibrate",
        TvScreenCalibrateRoute,
        wait = text(R.string.settings_tv_calibrate_hint),
    )

    /** Settings › Remote on a TV: double-press Play/Pause and live D-pad remaps (2026-12-13). */
    @Test
    @Config(qualifiers = TV)
    fun tvRemote() = shot(
        "settings-tv-remote",
        SettingsPageRoute(SettingsPage.REMOTE.name),
        wait = text(R.string.settings_remote_double_play),
    )

    /** Mini player on Back, beside Picture-in-picture in Settings › Player (Melvin, 2026-11-21). */
    @Test
    fun miniPlayer() = shot(
        "settings-mini-player",
        SettingsPageRoute(SettingsPage.PLAYBACK.name),
        wait = text(R.string.settings_resume),
        then = { compose.onNodeWithText(text(R.string.settings_mini_player)).performScrollTo() },
    )

    /** Sound delay ±50 ms stepper on Settings › Playback (UHF-style global audio delay, 2026-12-12). */
    @Test
    fun audioDelay() = shot(
        "settings-audio-delay",
        SettingsPageRoute(SettingsPage.PLAYBACK.name),
        wait = text(R.string.settings_resume),
        then = { compose.onNodeWithText(text(R.string.settings_audio_delay)).performScrollTo() },
    )

    /** Help, under Troubleshooting in Settings › Updates and advanced. */
    @Test
    fun help() = shot("settings-help", HelpRoute, wait = text(R.string.help_header_howto))

    /** A common-snag answer dialog on Help, with Open the guide. */
    @Test
    fun helpSnagDialog() = shot(
        "settings-help-snag",
        HelpRoute,
        wait = text(R.string.help_snag_not_working),
        then = {
            compose.onNodeWithText(text(R.string.help_snag_not_working)).performScrollTo().performClick()
            compose.waitUntil(15_000) {
                compose.onAllNodes(hasText(text(R.string.help_open_guide))).fetchSemanticsNodes().isNotEmpty()
            }
        },
    )

    /** Report a problem, under Troubleshooting in Settings › About. */
    @Test
    fun reportProblem() = shot(
        "settings-report-problem",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.settings_user_agent),
        then = { compose.onNodeWithText(text(R.string.report_title)).performScrollTo() },
    )

    /** The Report a problem dialog, nearly the phone's width, with Send to Tuned and Cancel (no Share instead). */
    @Test
    fun reportDialog() = shot(
        "settings-report-dialog",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.report_dialog_text),
        overlay = { ReportDialog(busy = false, failed = false, onDismiss = {}, onSend = { _, _ -> }, startWhat = REPORT_WHAT) },
    )

    /** While it sends: a spinner and a line saying the log and the device's details are going. */
    @Test
    fun reportDialogSending() = shot(
        "settings-report-dialog-sending",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.logs_report_sending),
        overlay = { ReportDialog(busy = true, failed = false, onDismiss = {}, onSend = { _, _ -> }, startWhat = REPORT_WHAT) },
    )

    /** After a failed send: what was typed stays, with Try again. */
    @Test
    fun reportDialogFailed() = shot(
        "settings-report-dialog-failed",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.logs_report_failed),
        overlay = { ReportDialog(busy = false, failed = true, onDismiss = {}, onSend = { _, _ -> }, startWhat = REPORT_WHAT) },
    )

    /** On a TV, Troubleshooting has only Logs: there's no keyboard to say what happened. */
    @Test
    @Config(qualifiers = TV)
    fun aboutOnTv() = shot(
        "settings-about-tv",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.settings_user_agent),
        then = { compose.onNodeWithText(text(R.string.logs_title)).performScrollTo() },
    )

    /** Logs, with Send to Tuned first: the log and this device's details with nothing to type. */
    @Test fun logs() = shot("settings-logs", DeveloperLogRoute, wait = text(R.string.logs_report_summary))

    /** Logs on a TV, where the remote starts on Send to Tuned. */
    @Test
    @Config(qualifiers = TV)
    fun logsOnTv() = shot("settings-logs-tv", DeveloperLogRoute, wait = text(R.string.logs_report_summary))

    /** Send to Tuned while it sends, and after a failed send, with Try again. */
    @Test
    fun logsReportStates() = part("settings-logs-report-states", text(R.string.logs_report_failed)) {
        Column {
            ReportRow(LogReport.SENDING) {}
            ReportRow(LogReport.SENT) {}
            ReportRow(LogReport.FAILED) {}
        }
    }

    /** Record a speed trace, under Troubleshooting after Logs (Melvin, 2026-11-28). */
    @Test
    fun speedTrace() = shot(
        "settings-speed-trace",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.settings_user_agent),
        then = { compose.onNodeWithText(text(R.string.settings_speed_trace)).performScrollTo() },
    )

    /** The usage stats switch, under Privacy in Settings › About. */
    @Test
    fun usageStats() = shot(
        "settings-usage-stats",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.settings_user_agent),
        then = { compose.onNodeWithText(text(R.string.settings_usage_stats)).performScrollTo() },
    )

    /** Automatic crash and error reports, under Privacy in Settings › About. */
    @Test
    fun autoReport() = shot(
        "settings-auto-report",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.settings_user_agent),
        then = { compose.onNodeWithText(text(R.string.settings_auto_report)).performScrollTo() },
    )

    @Test
    fun captions() = shot(
        "settings-captions",
        CaptionSettingsRoute,
        wait = text(R.string.captions_replay),
        settings = DARK.copy(captions = CaptionStyle(enabled = true)),
    )

    /** Captions on a TV: the preview beside the rows, the remote starting on Show captions. */
    @Test
    @Config(qualifiers = TV)
    fun captionsTv() = shot(
        "settings-captions-tv",
        CaptionSettingsRoute,
        wait = text(R.string.captions_replay),
        settings = DARK.copy(captions = CaptionStyle(enabled = true)),
    )

    @Test
    fun countries() = shot(
        "settings-countries",
        RegionSettingsRoute,
        wait = text(R.string.settings_countries),
        settings = DARK.copy(hiddenRegions = setOf("DE", "EXYU")),
    )

    /** Only Canada and the United States on: English shows which, and "EN" has no row of its own (it follows them). */
    @Test
    fun countriesUsCanada() = shot(
        "settings-countries-us-canada",
        RegionSettingsRoute,
        wait = text(R.string.settings_countries),
        settings = DARK.copy(hiddenRegions = SampleData.allButUsCanada, seenRegions = SampleData.regions),
    )

    /** Australia has no stored streams and can still be turned back on. */
    @Test
    fun countriesWithPurgedRegion() = shot(
        "settings-countries-purged-region",
        RegionSettingsRoute,
        wait = "(AU)",
        settings = DARK.copy(hiddenRegions = setOf("AU"), seenRegions = SampleData.regions + "AU"),
    )

    /** Settings › Home rows: show, hide and reorder browse carousels (docs/decisions/playlist.md). */
    @Test
    fun homeRows() = shot("settings-home-rows", HomeRowsRoute, wait = text(R.string.settings_show_for_you_hero))

    /** Settings › Favourite genres: per-profile picks for For you shelves (docs/decisions/home.md). */
    @Test
    fun favouriteGenres() = shot(
        "settings-favourite-genres",
        FavouriteGenresRoute,
        wait = text(R.string.settings_favourite_genres_hint),
    )

    /** Settings › Custom Home: Collections, Live events, Trakt / TMDB (docs/decisions/home.md). */
    @Test
    fun homeCarousels() {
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
        }
        shot("settings-home-carousels", HomeCarouselsRoute, wait = "Weekend picks")
    }

    /** Settings › Channels and lists › Search all playlists (docs/decisions/playlist.md). */
    @Test
    fun searchAllPlaylists() = shot(
        "settings-search-all-playlists",
        SettingsPageRoute(SettingsPage.CHANNELS.name),
        wait = text(R.string.settings_search_all_playlists),
        then = { compose.onNodeWithText(text(R.string.settings_search_all_playlists)).performScrollTo() },
    )

    @Test
    fun signOut() = shot(
        "settings-sign-out",
        SettingsPageRoute(SettingsPage.PLAYLISTS.name),
        wait = text(R.string.settings_sign_out_title),
        overlay = { SignOutDialog(onSignOut = {}, onCancel = {}) },
    )

    @Test
    fun signOutDownloads() = shot(
        "settings-sign-out-downloads",
        SettingsPageRoute(SettingsPage.PLAYLISTS.name),
        wait = text(R.string.settings_sign_out_delete),
        overlay = {
            SignOutDownloadsDialog(AppReset.Saved(count = 12, bytes = 8_400_000_000), onDelete = {}, onKeep = {}, onCancel = {})
        },
    )

    /** The sign-out dialog on a TV: no wider than 560 dp, in the centre. */
    @Test
    @Config(qualifiers = TV)
    fun signOutTv() = shot(
        "settings-sign-out-tv",
        SettingsPageRoute(SettingsPage.PLAYLISTS.name),
        wait = text(R.string.settings_sign_out_title),
        overlay = { SignOutDialog(onSignOut = {}, onCancel = {}) },
    )

    /** Signing in to the Tuned account: the code to enter on the website (docs/decisions/accounts.md). */
    @Test
    fun accountSignIn() = shot(
        "settings-account-sign-in",
        SettingsPageRoute(SettingsPage.PLAYLISTS.name),
        wait = text(R.string.tuned_account_waiting),
        overlay = { AccountSignInDialog(SIGN_IN_CODE, text(R.string.tuned_account_sign_in), onRetry = {}, onClose = {}) },
    )

    /** The same on a TV, with a QR code of the website's page for the code. */
    @Test
    @Config(qualifiers = TV)
    fun accountSignInTv() = shot(
        "settings-account-sign-in-tv",
        SettingsPageRoute(SettingsPage.PLAYLISTS.name),
        wait = text(R.string.tuned_account_waiting),
        overlay = { AccountSignInDialog(SIGN_IN_CODE, text(R.string.tuned_account_sign_in), onRetry = {}, onClose = {}) },
    )

    /** What's new on a phone: the bottom sheet from Settings › Tuned › Version. */
    @Test
    fun whatsNew() = shot(
        "settings-whats-new",
        SettingsRoute,
        wait = "filters chosen on each tab",
        overlay = { WhatsNew(SAMPLE_CHANGES, onDismiss = {}) },
    )

    /** What's new on a TV: the whole screen, no drag handle, the first change focused and Done always in view. */
    @Test
    @Config(qualifiers = TV)
    fun whatsNewTv() = shot(
        "settings-whats-new-tv",
        SettingsRoute,
        wait = "filters chosen on each tab",
        overlay = { WhatsNew(SAMPLE_CHANGES, onDismiss = {}) },
    )

    /** Settings › Guide and refresh: separate playlist and guide last-synced times (quiet refresh confidence). */
    @Test
    fun lastRefreshed() = shot(
        "settings-last-refreshed",
        SettingsPageRoute(SettingsPage.GUIDE.name),
        wait = text(R.string.settings_last_playlist_refreshed),
        settings =
            DARK.copy(
                lastPlaylistSync = System.currentTimeMillis() - 2 * 60 * 60 * 1000L,
                lastGuideSync = System.currentTimeMillis() - 90 * 60 * 1000L,
            ),
    )

    /** Load all episodes is available when a complete M3U show is waiting on the device. */
    @Test
    fun loadAllEpisodes() {
        runBlocking(Dispatchers.IO) { EpisodeCollapse.collapseShow(app.container.db, Episodes.showKey("Harbour Town")) }
        shot(
            "settings-load-all-episodes",
            SettingsPageRoute(SettingsPage.GUIDE.name),
            wait = text(R.string.settings_load_all_episodes),
            then = { compose.onNodeWithText(text(R.string.settings_load_all_episodes)).performScrollTo() },
        )
    }

    /** Settings › Guide and refresh › New episode notices and Notifications (icon-dot channels). */
    @Test
    fun notifications() = shot(
        "settings-notifications",
        SettingsPageRoute(SettingsPage.GUIDE.name),
        wait = text(R.string.settings_notify_new_episodes),
        then = { compose.onNodeWithText(text(R.string.settings_notifications)).performScrollTo() },
    )

    /** Settings › Guide and refresh › Network: VPN status, Open VPN settings, and require-VPN (docs/decisions/vpn.md). */
    @Test
    fun vpnNetwork() = shot(
        "settings-vpn-network",
        SettingsPageRoute(SettingsPage.GUIDE.name),
        wait = text(R.string.settings_require_vpn),
        // Scroll to the require-VPN row (section headers are drawn uppercase and miss onNodeWithText).
        then = { compose.onNodeWithText(text(R.string.settings_require_vpn)).performScrollTo() },
    )

    /** Tuned Premium › More devices on a signed-in account with lifetime Premium: one-time seats from Play. */
    @Test
    fun premiumMoreDevices() = shot(
        "premium-more-devices",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.premium_more_title),
        overlay = {
            Surface(Modifier.fillMaxSize()) {
                Column(Modifier.padding(24.dp)) {
                    MoreDevicesOffer(Offer(AccountSeats.SEAT_ONCE, "US$4.99", 0, yearly = false), most = 7, failed = false, onBuy = {})
                    MoreDevicesOffer(Offer(AccountSeats.SEAT_YEARLY, "US$1.99", 0, yearly = true), most = 1, failed = false, onBuy = {})
                }
            }
        },
    )

    /** Tuned Premium on Play: store prices, then sign in so website Premium can turn on. */
    @Test
    fun premiumAccountPlay() = shot(
        "premium-account-play",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.premium_account_play),
        overlay = {
            Surface(Modifier.fillMaxSize()) {
                Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(stringResource(R.string.premium_lead), style = MaterialTheme.typography.titleMedium)
                    AccountOnlyOffer(
                        checking = false,
                        note = null,
                        lead = R.string.premium_account_play,
                        account = {
                            SettingRow(
                                stringResource(R.string.tuned_account_sign_in),
                                stringResource(R.string.tuned_account_sign_in_summary),
                                onClick = {},
                            )
                        },
                        onCheck = {},
                    )
                }
            }
        },
    )

    /** Tuned Premium on Fire TV (docs/decisions/tv.md#fire-tv): no prices, only the Tuned account's sign-in. */
    @Test
    @Config(qualifiers = TV)
    fun premiumFireTv() = shot(
        "premium-fire-tv",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.premium_account_only),
        overlay = {
            Surface(Modifier.fillMaxSize()) {
                Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(stringResource(R.string.premium_lead), style = MaterialTheme.typography.titleMedium)
                    AccountOnlyOffer(
                        checking = false,
                        note = R.string.premium_account_none,
                        account = {
                            SettingRow(
                                stringResource(R.string.tuned_account_sign_in),
                                stringResource(R.string.tuned_account_sign_in_summary),
                                onClick = {},
                            )
                        },
                        onCheck = {},
                    )
                }
            }
        },
    )

    /** The user agent picklist, opened from Settings › About. */
    @Test
    fun userAgents() = shot(
        "settings-user-agents",
        SettingsPageRoute(SettingsPage.ABOUT.name),
        wait = text(R.string.settings_user_agent),
        then = { compose.onNodeWithText(text(R.string.settings_user_agent)).performScrollTo().performClick() },
    )
}

/** A release's notes, long enough that they scroll on a TV. */
private val SAMPLE_CHANGES =
    ReleaseNotes.parse(
        """
        * feat: keep the filters chosen on each tab, per profile (#268)
        * feat: show progress for installing updates and every refresh (#273)
        * feat: turn the phone into a remote while casting (#274)
        * perf: open Live TV faster from the cache (#270)
        * refactor: tidier More seats card (#280)
        * fix: Top rated lists films by their rating again (#279)
        * fix: the app no longer closes on Android 11 when searching (#276)
        * fix: the guide keeps its place after a refresh (#271)
        """.trimIndent(),
    )

private const val SIGN_IN_PAGE = "https://www.tunedplayer.com/account?tv=K7QF29MD"
private val SIGN_IN_CODE = AccountSignIn.State.Code("K7QF-29MD", SIGN_IN_PAGE, QrModules.of(SIGN_IN_PAGE))
private const val REPORT_WHAT = "The guide stopped loading after I switched playlists."

/** Every page of Settings, so a new page or row shows up without anyone adding a line. */
@RunWith(ParameterizedRobolectricTestRunner::class)
class SettingsPageScreenshots(
    private val page: SettingsPage,
) : Screenshots() {
    @Test fun page() = shot("settings-page-${page.name.lowercase()}", SettingsPageRoute(page.name), wait = text(page.title))

    companion object {
        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{0}")
        fun pages(): List<Array<Any>> = SettingsPage.entries.map { arrayOf(it) }
    }
}
