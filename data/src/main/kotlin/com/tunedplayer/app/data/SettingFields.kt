package com.tunedplayer.app.data

import androidx.datastore.preferences.core.MutablePreferences
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import com.tunedplayer.app.core.LanguagePriority

/**
 * One stored setting: its key, and how it reads from and writes to [AppSettings]. A new setting is one field in
 * [AppSettings] and one line in [SETTING_FIELDS], so two features adding settings never edit the same lines.
 */
class SettingField<S : Any, T>(
    val key: Preferences.Key<S>,
    private val get: AppSettings.() -> T,
    private val set: AppSettings.(T) -> AppSettings,
    private val toStored: (T) -> S,
    private val fromStored: (S) -> T?,
    /** Belongs to this phone (sync times, the open tab), so sync leaves it out. */
    val deviceOnly: Boolean = false,
) {
    /** A missing or unreadable value keeps what [s] has, which is the default. */
    fun read(
        p: Preferences,
        s: AppSettings,
    ): AppSettings = p[key]?.let(fromStored)?.let { s.set(it) } ?: s

    fun write(
        p: MutablePreferences,
        s: AppSettings,
    ) {
        p[key] = toStored(s.get())
    }

    fun notBackedUp() = SettingField(key, get, set, toStored, fromStored, deviceOnly = true)
}

private fun <T : Any> plain(
    key: Preferences.Key<T>,
    get: AppSettings.() -> T,
    set: AppSettings.(T) -> AppSettings,
) = SettingField(key, get, set, { it }, { it })

private fun bool(
    name: String,
    get: AppSettings.() -> Boolean,
    set: AppSettings.(Boolean) -> AppSettings,
) = plain(booleanPreferencesKey(name), get, set)

private fun int(
    name: String,
    get: AppSettings.() -> Int,
    set: AppSettings.(Int) -> AppSettings,
) = plain(intPreferencesKey(name), get, set)

private fun long(
    name: String,
    get: AppSettings.() -> Long,
    set: AppSettings.(Long) -> AppSettings,
) = plain(longPreferencesKey(name), get, set)

private fun float(
    name: String,
    get: AppSettings.() -> Float,
    set: AppSettings.(Float) -> AppSettings,
) = plain(floatPreferencesKey(name), get, set)

private fun string(
    name: String,
    get: AppSettings.() -> String,
    set: AppSettings.(String) -> AppSettings,
) = plain(stringPreferencesKey(name), get, set)

private fun stringSet(
    name: String,
    get: AppSettings.() -> Set<String>,
    set: AppSettings.(Set<String>) -> AppSettings,
) = plain(stringSetPreferencesKey(name), get, set)

/**
 * Ordered language priority list under a stable string key (`audio_language`, `cc_language`). A single old value
 * ("fr") reads as a one-item list; the wire type stays `{s:…}` for sync.
 */
private fun languageList(
    name: String,
    get: AppSettings.() -> List<String>,
    set: AppSettings.(List<String>) -> AppSettings,
) = SettingField(stringPreferencesKey(name), get, set, LanguagePriority::encode, LanguagePriority::decode)

/** Stored by name; a name this version doesn't know (from a newer one) reads as the default. */
private inline fun <reified E : Enum<E>> choice(
    name: String,
    noinline get: AppSettings.() -> E,
    noinline set: AppSettings.(E) -> AppSettings,
) = SettingField(stringPreferencesKey(name), get, set, { it.name }, { n -> enumValues<E>().firstOrNull { it.name == n } })

private fun AppSettings.cc(change: CaptionStyle.() -> CaptionStyle) = copy(captions = captions.change())

/**
 * Every stored setting, grouped by area. Add a new one inside its area rather than at the end, so features in
 * different areas don't touch the same lines. Key names are on people's phones and in synced copies: never rename one.
 * `showAdult` and `locksOpen` aren't here: they live in memory only (see [SettingsRepository]).
 */
val SETTING_FIELDS: List<SettingField<*, *>> =
    listOf(
        // Appearance
        choice("theme", { theme }) { copy(theme = it) },
        bool("dynamic_colour", { dynamicColour }) { copy(dynamicColour = it) },
        bool("pure_black", { pureBlack }) { copy(pureBlack = it) },
        choice("accent", { accent }) { copy(accent = it) },
        // Whether a device is weak is the device's own business, so this stays on it rather than syncing.
        choice("lighter_mode", { lighterMode }) { copy(lighterMode = it) }.notBackedUp(),
        // Speculative warm of the next browse screens; device-only so a weak TV can turn it off without syncing.
        bool("warm_next_screens", { warmNextScreens }) { copy(warmNextScreens = it) }.notBackedUp(),
        bool("vibrate_on_taps", { vibrateOnTaps }) { copy(vibrateOnTaps = it) },
        // TV overscan: backed up so a reinstall or another TV of the same account keeps the calibration.
        int("tv_offset_x", { tvOffsetX }) { copy(tvOffsetX = it) },
        int("tv_offset_y", { tvOffsetY }) { copy(tvOffsetY = it) },
        float("tv_zoom", { tvZoom }) { copy(tvZoom = it) },
        // Start and lists
        // Open on stays on this device (phone vs TV often want different tabs); a backup that still carries the old
        // synced value seeds once in SettingsRepository.restore (docs/decisions/home.md).
        choice("start_tab", { startTab }) { copy(startTab = it) }.notBackedUp(),
        int("last_tab", { lastTab }) { copy(lastTab = it) }.notBackedUp(),
        bool("show_guide_in_list", { showGuideInList }) { copy(showGuideInList = it) },
        bool("live_grid", { liveGrid }) { copy(liveGrid = it) },
        choice("phone_guide", { phoneGuide }) { copy(phoneGuide = it) },
        bool("channel_colours", { channelColours }) { copy(channelColours = it) },
        choice("movie_sort", { movieSort }) { copy(movieSort = it) },
        choice("show_sort", { showSort }) { copy(showSort = it) },
        bool("channel_numbers", { channelNumbers }) { copy(channelNumbers = it) },
        // Phone/tablet: double-tap a poster or channel to favourite / open the list picker (docs/decisions/lists.md).
        bool("double_tap_favourites", { doubleTapFavourites }) { copy(doubleTapFavourites = it) },
        bool("always_show_scrollbar", { alwaysShowScrollbar }) { copy(alwaysShowScrollbar = it) },
        bool("start_on_last_channel", { startOnLastChannel }) { copy(startOnLastChannel = it) },
        bool("pull_to_refresh", { pullToRefresh }) { copy(pullToRefresh = it) },
        string("pinned_groups", { pinnedGroups }) { copy(pinnedGroups = it) },
        string("ordered_groups", { orderedGroups }) { copy(orderedGroups = it) },
        bool("app_shortcuts", { appShortcuts }) { copy(appShortcuts = it) },
        bool("recent_searches", { recentSearches }) { copy(recentSearches = it) },
        bool("search_all_playlists", { searchAllPlaylists }) { copy(searchAllPlaylists = it) },
        // For you density: Featured hero and its auto-advance (docs/decisions/home.md › Home density). Synced.
        bool("show_for_you_hero", { showForYouHero }) { copy(showForYouHero = it) },
        bool("hero_auto_advance", { heroAutoAdvance }) { copy(heroAutoAdvance = it) },
        // What's hidden
        stringSet("hidden_regions", { hiddenRegions }) { copy(hiddenRegions = it) },
        stringSet("seen_regions", { seenRegions }) { copy(seenRegions = it) }.notBackedUp(),
        stringSet("hidden_groups", { hiddenGroups }) { copy(hiddenGroups = it) },
        stringSet("locks", { locks }) { copy(locks = it) },
        bool("hide_dead_channels", { hideDeadChannels }) { copy(hideDeadChannels = it) },
        bool("hide_failed_on_play", { hideFailedOnPlay }) { copy(hideFailedOnPlay = it) },
        bool("hide_placeholders", { hidePlaceholders }) { copy(hidePlaceholders = it) },
        bool("hide_247", { hide247 }) { copy(hide247 = it) },
        // Live events
        stringSet("followed_events", { followedEvents }) { copy(followedEvents = it) },
        // Refresh and guide
        int("playlist_refresh_hours", { playlistRefreshHours }) { copy(playlistRefreshHours = it) },
        int("guide_refresh_hours", { guideRefreshHours }) { copy(guideRefreshHours = it) },
        int("reminder_lead_minutes", { reminderLeadMinutes }) { copy(reminderLeadMinutes = it) },
        // Quiet notice when opened shows gain episodes after refresh (docs/decisions/home.md); on by default.
        bool("notify_new_episodes", { notifyNewEpisodes }) { copy(notifyNewEpisodes = it) },
        // Fingerprint of the last New for you set we told the person about; device-only so it does not sync.
        string("new_episodes_notified", { newEpisodesNotified }) { copy(newEpisodesNotified = it) }.notBackedUp(),
        int("guide_days", { guideDays }) { copy(guideDays = it) },
        int("guide_offset_minutes", { guideOffsetMinutes }) { copy(guideOffsetMinutes = it) },
        string("time_zone", { timeZone }) { copy(timeZone = it) },
        bool("unmetered_only", { unmeteredOnly }) { copy(unmeteredOnly = it) },
        // Bring-your-own VPN gate for streams; synced so every device of the account keeps the same choice.
        bool("require_vpn", { requireVpn }) { copy(requireVpn = it) },
        // Set by the website's "Refresh on my devices" and synced, so every device downloads its playlist again.
        long("refresh_requested_at", { refreshRequestedAt }) { copy(refreshRequestedAt = it) },
        bool("keep_playlist_copies", { keepPlaylistCopies }) { copy(keepPlaylistCopies = it) },
        // Lazy M3U episodes and import skip: device-only so a weak TV can keep them on without syncing a phone's choice.
        bool("load_episodes_on_open", { loadEpisodesOnOpen }) { copy(loadEpisodesOnOpen = it) }.notBackedUp(),
        bool("skip_hidden_at_import", { skipHiddenAtImport }) { copy(skipHiddenAtImport = it) }.notBackedUp(),
        long("last_playlist_sync", { lastPlaylistSync }) { copy(lastPlaylistSync = it) }.notBackedUp(),
        long("last_guide_sync", { lastGuideSync }) { copy(lastGuideSync = it) }.notBackedUp(),
        string("last_sync_error", { lastSyncError }) { copy(lastSyncError = it) }.notBackedUp(),
        string("server_timezone", { serverTimezone }) { copy(serverTimezone = it) }.notBackedUp(),
        // Player
        choice("buffer", { buffer }) { copy(buffer = it) },
        choice("live_buffer_pace", { liveBufferPace }) { copy(liveBufferPace = it) },
        languageList("audio_language", { audioLanguages }) { copy(audioLanguages = it) },
        bool("resume_playback", { resumePlayback }) { copy(resumePlayback = it) },
        bool("auto_play_next", { autoPlayNext }) { copy(autoPlayNext = it) },
        bool("backup_copies", { backupCopies }) { copy(backupCopies = it) },
        bool("match_frame_rate", { matchFrameRate }) { copy(matchFrameRate = it) },
        // Each device's speakers have their own lag, so the delay stays on the device rather than syncing.
        int("audio_delay_ms", { audioDelayMs }) { copy(audioDelayMs = it) }.notBackedUp(),
        int("channel_zap_delay_ms", { channelZapDelayMs }) { copy(channelZapDelayMs = it) },
        bool("channel_zap_haptic", { channelZapHaptic }) { copy(channelZapHaptic = it) },
        // Whether a TV's hardware handles it well is the TV's own business, so this stays on the device.
        bool("tunneled_playback", { tunneledPlayback }) { copy(tunneledPlayback = it) }.notBackedUp(),
        // Each TV's remote layout is its own; remaps stay on the device (docs/decisions/tv.md).
        string("remote_remap", { remoteRemap }) { copy(remoteRemap = it) }.notBackedUp(),
        int("live_rewind_minutes", { liveRewindMinutes }) { copy(liveRewindMinutes = it) },
        int("record_padding_minutes", { recordPaddingMinutes }) { copy(recordPaddingMinutes = it) },
        bool("picture_in_picture", { pictureInPicture }) { copy(pictureInPicture = it) },
        bool("mini_player", { miniPlayer }) { copy(miniPlayer = it) },
        bool("background_play", { backgroundPlay }) { copy(backgroundPlay = it) },
        bool("media_buttons", { mediaButtons }) { copy(mediaButtons = it) },
        bool("player_gestures", { playerGestures }) { copy(playerGestures = it) },
        bool("vod_scrub_preview", { vodScrubPreview }) { copy(vodScrubPreview = it) },
        bool("auto_reconnect", { autoReconnect }) { copy(autoReconnect = it) },
        bool("landscape_playback", { landscapePlayback }) { copy(landscapePlayback = it) },
        choice("video_fit", { videoFit }) { copy(videoFit = it) },
        int("controls_timeout_ms", { controlsTimeoutMs }) { copy(controlsTimeoutMs = it) },
        long("seek_back_ms", { seekBackMs }) { copy(seekBackMs = it) },
        long("seek_forward_ms", { seekForwardMs }) { copy(seekForwardMs = it) },
        long("skip_intro_ms", { skipIntroMs }) { copy(skipIntroMs = it) },
        long("skip_recap_ms", { skipRecapMs }) { copy(skipRecapMs = it) },
        long("skip_credits_ms", { skipCreditsMs }) { copy(skipCreditsMs = it) },
        // Auto-tune
        int("tune_timeout_ms", { tuneTimeoutMs }) { copy(tuneTimeoutMs = it) },
        int("tune_min_height", { tuneMinHeight }) { copy(tuneMinHeight = it) },
        // Captions
        bool("cc_enabled", { captions.enabled }) { cc { copy(enabled = it) } },
        languageList("cc_language", { captions.languages }) { cc { copy(languages = it) } },
        bool("cc_replay", { captions.replay }) { cc { copy(replay = it) } },
        float("cc_scale", { captions.textScale }) { cc { copy(textScale = it) } },
        int("cc_text", { captions.textColor }) { cc { copy(textColor = it) } },
        int("cc_background", { captions.backgroundColor }) { cc { copy(backgroundColor = it) } },
        float("cc_background_opacity", { captions.backgroundOpacity }) { cc { copy(backgroundOpacity = it) } },
        int("cc_window", { captions.windowColor }) { cc { copy(windowColor = it) } },
        choice("cc_edge", { captions.edge }) { cc { copy(edge = it) } },
        int("cc_edge_color", { captions.edgeColor }) { cc { copy(edgeColor = it) } },
        choice("cc_font", { captions.font }) { cc { copy(font = it) } },
        bool("cc_bold", { captions.bold }) { cc { copy(bold = it) } },
        bool("cc_override", { captions.overrideStreamStyle }) { cc { copy(overrideStreamStyle = it) } },
        float("cc_bottom", { captions.bottomPadding }) { cc { copy(bottomPadding = it) } },
        // Snapshot for the My style preset; picking a preset still only writes the cc_* style keys above.
        string("cc_my_style", { captionsMyStyle }) { copy(captionsMyStyle = it) },
        bool("auto_subtitles", { autoSubtitles }) { copy(autoSubtitles = it) },
        // Ratings, network and updates
        string("user_agent", { userAgent }) { copy(userAgent = it) },
        bool("check_updates", { checkUpdates }) { copy(checkUpdates = it) },
        // Whether this device sends usage stats is asked of each device (its region decides the default), so it stays on it.
        choice("usage_stats", { usageStats }) { copy(usageStats = it) }.notBackedUp(),
        // Automatic crash and error digests stay on the device (docs/decisions/diagnostics.md); not in the account backup.
        bool("auto_report", { autoReport }) { copy(autoReport = it) }.notBackedUp(),
        // Profiles: mirrored from the database, which sync doesn't carry
        bool("ask_profile_at_start", { askProfileAtStart }) { copy(askProfileAtStart = it) },
        long("profile_id", { profileId }) { copy(profileId = it) }.notBackedUp(),
        bool("kids_profile", { kidsProfile }) { copy(kidsProfile = it) }.notBackedUp(),
        int("profile_count", { profileCount }) { copy(profileCount = it) }.notBackedUp(),
        string("profiles_seen", { profilesSeen }) { copy(profilesSeen = it) }.notBackedUp(),
    )
