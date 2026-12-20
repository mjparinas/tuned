package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import androidx.datastore.preferences.core.MutablePreferences
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.tunedplayer.app.core.ChannelScan
import com.tunedplayer.app.core.KidsContent
import com.tunedplayer.app.core.Locks
import com.tunedplayer.app.core.PinHash
import com.tunedplayer.app.core.Placeholders
import com.tunedplayer.app.core.RegionLanguages
import com.tunedplayer.app.core.RoundTheClock
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.io.IOException

enum class ThemeMode { SYSTEM, LIGHT, DARK }

/** The colour of buttons, switches and highlights; violet is the brand colour (docs/decisions/branding.md). */
enum class Accent { VIOLET, BLUE, TEAL, GREEN, ORANGE, PINK, RED }

/** How the picture fills the screen: whole picture with bars, cropped to fill, or stretched. */
enum class VideoFit { FIT, ZOOM, STRETCH }

/**
 * Which browse tab opens with the app. [HOME] is For you. [FAVOURITES] is Live TV already on the Favourites chip
 * (phone timeline vs list still follows [PhoneGuide]). [LAST] reopens whichever tab was open. Start on the last
 * channel still wins when that setting is on.
 */
enum class StartTab { HOME, LIVE, FAVOURITES, MOVIES, SHOWS, LAST }

/**
 * How Live TV looks on a phone when the guide grid is off (Melvin, 2026-12-12): a swipeable now-and-next timeline,
 * or the denser channel list. Tablets and TVs ignore this and keep list/grid.
 */
enum class PhoneGuide { TIMELINE, LIST }

/** How much video to hold before and during playback: quick starts or fewer stalls. */
enum class BufferMode(
    val minMs: Int,
    val maxMs: Int,
    val startMs: Int,
) {
    FAST_START(5_000, 20_000, 800),
    BALANCED(15_000, 50_000, 1_500),
    SMOOTH(30_000, 120_000, 3_000),
}

/**
 * How Live TV starts against the buffer (Settings › Playback › Live start). [WAIT] holds until the buffer target
 * before the picture (the usual safer start). [SLOW_DOWN] starts as soon as a small amount is buffered, then plays
 * slightly under 1× until the reserve is healthy so channel changes feel fast without early stalls.
 */
enum class LiveBufferPace { WAIT, SLOW_DOWN }

/**
 * Anonymous usage stats (docs/decisions/admin.md): [AUTO] is on outside the EU, EEA, UK and Switzerland and off inside
 * them ([com.tunedplayer.app.core.UsageRules.onByDefault]); [ON] and [OFF] are the person's own choice.
 */
enum class UsageChoice { AUTO, ON, OFF }

/** Lighter mode for weak TV boxes: [AUTO] turns it on for a low-memory device or one that keeps freezing. */
enum class LighterMode { AUTO, ON, OFF }

enum class CaptionEdge { NONE, OUTLINE, DROP_SHADOW, RAISED, DEPRESSED }

enum class CaptionFont { DEFAULT, SANS, SERIF, MONO, CASUAL }

/** Caption look. Colours are ARGB. */
data class CaptionStyle(
    val enabled: Boolean = false,
    /**
     * Preferred caption languages in order (first match wins). Empty means any / stream default. Synced as
     * `cc_language` via [com.tunedplayer.app.core.LanguagePriority].
     */
    val languages: List<String> = emptyList(),
    val replay: Boolean = false,
    val textScale: Float = 1f,
    val textColor: Int = 0xFFFFFFFF.toInt(),
    val backgroundColor: Int = 0xFF000000.toInt(),
    val backgroundOpacity: Float = 0.6f,
    val windowColor: Int = 0x00000000,
    val edge: CaptionEdge = CaptionEdge.OUTLINE,
    val edgeColor: Int = 0xFF000000.toInt(),
    val font: CaptionFont = CaptionFont.DEFAULT,
    val bold: Boolean = false,
    /** Ignore the colours and fonts a stream brings, so captions always look like the settings. */
    val overrideStreamStyle: Boolean = true,
    /** Distance from the bottom of the video, as a fraction of its height. */
    val bottomPadding: Float = 0.08f,
)

data class AppSettings(
    val theme: ThemeMode = ThemeMode.SYSTEM,
    val dynamicColour: Boolean = false,
    val pureBlack: Boolean = false,
    val accent: Accent = Accent.VIOLET,
    val lighterMode: LighterMode = LighterMode.AUTO,
    /**
     * Warm the next browse screens while idle (Room first pages, Coil disk, bounded TMDB). Off turns the anticipation
     * off; indexes still apply (docs/decisions/speed.md › Speculative warm).
     */
    val warmNextScreens: Boolean = true,
    /** A light tick under the finger for a favourite, a long press, a reminder or a reorder (Settings › Appearance). Phones only. */
    val vibrateOnTaps: Boolean = true,
    /**
     * Android TV overscan calibration (Settings › Appearance › Calibrate screen). Shifts the safe area left or right
     * in dp; positive is right. Backed up with the Tuned account so a reinstall keeps it.
     */
    val tvOffsetX: Int = 0,
    /** Same for up and down; positive is down. */
    val tvOffsetY: Int = 0,
    /**
     * How large the safe area is against the default margins: 1 is the default, above 1 stretches toward the edges
     * (less padding), below 1 shrinks (more padding). Only used on a TV.
     */
    val tvZoom: Float = 1f,
    val startTab: StartTab = StartTab.HOME,
    /**
     * The browse tab last open, as an index into Home's tabs (0 For you, 1 Live TV, 2 Movies, 3 Shows). A value saved
     * before For you existed (0 Live, 1 Movies, 2 Shows) is moved up one on read until the next save
     * ([SettingsRepository]).
     */
    val lastTab: Int = 0,
    val hiddenRegions: Set<String> = emptySet(),
    /** Every country the playlist had at the last check, so a new one can follow the rest ([com.tunedplayer.app.core.NewRegions]). */
    val seenRegions: Set<String> = emptySet(),
    /** Hidden groups, as [com.tunedplayer.app.core.HiddenGroups] keys. */
    val hiddenGroups: Set<String> = emptySet(),
    /** Groups pinned to the front of their tab's chips, in pin order ([com.tunedplayer.app.core.PinnedGroups]). */
    val pinnedGroups: String = "",
    /**
     * Custom order of every category chip per tab ([com.tunedplayer.app.core.OrderedGroups]). Pinned groups still sit
     * first; this order applies to the rest. Free, like pin and hide.
     */
    val orderedGroups: String = "",
    /** The Search screen lists the last few searches to tap again, per profile (Settings › Channels and lists). */
    val recentSearches: Boolean = true,
    /**
     * Search everything also looks in other signed-in playlists' on-device copies ([PlaylistCache]), without loading
     * them into Room. Off by default so single-playlist search stays the clear default (docs/decisions/playlist.md).
     */
    val searchAllPlaylists: Boolean = false,
    /**
     * Featured hero at the top of For you. On by default; off starts For you at the shelves (Continue watching and so
     * on). Synced with the Tuned account like other Home choices, not device-local like poster density
     * (docs/decisions/home.md › Home density).
     */
    val showForYouHero: Boolean = true,
    /**
     * When For you shows Featured, advance its slides every few seconds. Tuned does not endless-scroll Home shelves;
     * this is the "Endless Home" mapping (docs/decisions/home.md › Home density). On by default.
     */
    val heroAutoAdvance: Boolean = true,
    /** Search, Live events and the last channel on the app icon's long-press menu. */
    val appShortcuts: Boolean = true,
    /** Teams, leagues and fighters followed on Live Events ("Canucks", "UFC"), as typed. */
    val followedEvents: Set<String> = emptySet(),
    val showAdult: Boolean = false,
    /** Channels and Live TV groups locked behind the parental PIN, as [com.tunedplayer.app.core.Locks] keys. */
    val locks: Set<String> = emptySet(),
    /** Whether the PIN has opened the locks since the app started; in memory only, like [showAdult]. */
    val locksOpen: Boolean = false,
    val playlistRefreshHours: Int = 12,
    val guideRefreshHours: Int = 6,
    /** How long before a programme starts its reminder goes off. */
    val reminderLeadMinutes: Int = 5,
    /**
     * Quiet system notice when a playlist refresh adds episodes to shows this profile has opened (For you › New for
     * you). On by default; Settings › Guide and refresh. Never opens a stream.
     */
    val notifyNewEpisodes: Boolean = true,
    /**
     * Fingerprint of the last New for you set that posted a notice ([com.tunedplayer.app.core.NewEpisodes.fingerprint]),
     * so the same counts are not re-notified. Device-only.
     */
    val newEpisodesNotified: String = "",
    val guideDays: Int = 3,
    /** Moves the whole guide, for one that runs early or late (Settings › Guide). */
    val guideOffsetMinutes: Int = 0,
    /** The zone guide and event times show in, as a zone id; blank follows the phone (Settings › Guide). */
    val timeZone: String = "",
    val unmeteredOnly: Boolean = false,
    /**
     * Only open a provider stream when Android reports an active VPN (Settings › Guide and refresh). Off by default;
     * saved files on the device still play. Bring-your-own VPN only — Tuned never embeds a VPN client
     * (docs/decisions/vpn.md).
     */
    val requireVpn: Boolean = false,
    /** When "Refresh on my devices" was last pressed on the website; a newer time downloads the playlist again. */
    val refreshRequestedAt: Long = 0,
    /** Keep the last few playlists' channels and guide when switching, so switching back is instant (Settings › Guide and refresh). */
    val keepPlaylistCopies: Boolean = true,
    /**
     * Keep M3U show episodes out of the main table until a show is opened (Settings › Guide and refresh). Smaller and
     * faster on big playlists; turn off or use Load all episodes to put every episode back in the database.
     */
    val loadEpisodesOnOpen: Boolean = true,
    /**
     * Remove what's hidden (countries/languages, groups, and 24/7 when that setting is on) from the database at once,
     * and leave them out of the next playlist refresh (Settings › What's hidden). Turn something back on and refresh
     * to load it.
     */
    val skipHiddenAtImport: Boolean = true,
    val buffer: BufferMode = BufferMode.BALANCED,
    /** Live TV only: wait for the buffer, or start sooner and slow down until healthy (Settings › Playback). */
    val liveBufferPace: LiveBufferPace = LiveBufferPace.WAIT,
    /**
     * Preferred audio languages in order (first match wins). Empty means any / stream default. Synced as
     * `audio_language` via [com.tunedplayer.app.core.LanguagePriority].
     */
    val audioLanguages: List<String> = emptyList(),
    val resumePlayback: Boolean = true,
    val autoPlayNext: Boolean = true,
    /** Pull down on a list to refresh the guide only (Melvin, 2026-11-17: off, so a scroll never starts a download). */
    val pullToRefresh: Boolean = false,
    /** Leave out live channels that failed in two channel scans (Settings › Channel health). */
    val hideDeadChannels: Boolean = true,
    /** Hide a channel at once when it won't play while the internet and the service work (Settings › Channel health). */
    val hideFailedOnPlay: Boolean = true,
    /** When a live channel dies, switch to another copy of it, such as "ESPN FHD" for "ESPN HD" (Settings › Player). */
    val backupCopies: Boolean = true,
    /** Switch the display to the video's frame rate where the screen offers it (Settings › Player). */
    val matchFrameRate: Boolean = true,
    /** Plays the sound this many milliseconds later (or earlier when negative) than the picture, for lip sync (Settings › Player). */
    val audioDelayMs: Int = 0,
    /**
     * Pause between closing one live stream and opening the next (Settings › Playback › Channel zapping delay). Off (0)
     * by default; set a short gap for providers that still count a hang-up for a moment (UHF-style).
     */
    val channelZapDelayMs: Int = 0,
    /**
     * A light tick on the phone when the live channel changes (Settings › Playback). On (subtle) by default; still
     * respects Appearance › Vibrate on taps and the system's touch feedback. Hidden on a TV.
     */
    val channelZapHaptic: Boolean = true,
    /** Android TV: the TV's own video hardware keeps picture and sound together (Settings › Player). Off by default. */
    val tunneledPlayback: Boolean = false,
    /**
     * Android TV / Fire: custom remote key map (Settings › Remote). Encoded by [com.tunedplayer.app.core.RemoteRemap];
     * device-local like sound delay, so each TV keeps its own buttons.
     */
    val remoteRemap: String = "",
    /** Minutes of a live channel kept on the device to pause and rewind; 0 turns it off (Settings › Player). */
    val liveRewindMinutes: Int = 30,
    /** Scheduled recordings start this many minutes early and end this many late, for guides that run off (Settings › Player). */
    val recordPaddingMinutes: Int = 2,
    /** Leave out empty event slots ("NO EVENT STREAMING"); see [Placeholders]. Melvin, 2026-11-17: hide them. */
    val hidePlaceholders: Boolean = true,
    /** Leave out round-the-clock "24/7" channels, films and shows; see [RoundTheClock]. Melvin, 2026-11-17 and 11-18. Off by default. */
    val hide247: Boolean = false,
    val pictureInPicture: Boolean = true,
    /** Back on a live channel keeps it playing in a small window while you browse (Settings › Player; Melvin, 2026-11-21). */
    val miniPlayer: Boolean = true,
    /** Leaving the app or locking the screen keeps the sound playing, with a media notification (Settings › Player). */
    val backgroundPlay: Boolean = true,
    /** Headphone, Bluetooth and remote media buttons and the Assistant control the player (Settings › Player). */
    val mediaButtons: Boolean = true,
    val playerGestures: Boolean = true,
    /**
     * Films and episodes: while scrubbing, show a thumbnail near the seek bar from the same Media3 player (never a
     * second stream). On by default — Media3 scrubbing mode is cheap on the one connection; off if unbuffered seeks
     * feel too heavy. Live TV never shows a scrub preview.
     */
    val vodScrubPreview: Boolean = true,
    val autoReconnect: Boolean = true,
    val landscapePlayback: Boolean = true,
    /** The player's aspect button; the last choice sticks. */
    val videoFit: VideoFit = VideoFit.FIT,
    val controlsTimeoutMs: Int = 3_000,
    /** Auto-tune moves on when a channel shows no picture within this long. */
    val tuneTimeoutMs: Int = 8_000,
    /** Auto-tune skips channels below this picture height (0 takes any picture). */
    val tuneMinHeight: Int = 0,
    val seekBackMs: Long = 10_000,
    val seekForwardMs: Long = 30_000,
    /** How far "Skip intro" jumps on a show it hasn't learned yet; 0 hides the button. */
    val skipIntroMs: Long = 85_000,
    /** How long before an episode's end "Skip credits" shows on a show it hasn't learned yet; 0 hides the button. */
    val skipCreditsMs: Long = 30_000,
    val userAgent: String = "",
    /** With captions on, a film or episode with no subtitles of its own fetches the best match by itself. */
    val autoSubtitles: Boolean = true,
    val showGuideInList: Boolean = true,
    /** Live TV as a grid guide (channels down the side, time across the top) instead of a list. */
    val liveGrid: Boolean = false,
    /**
     * On phones, Live TV without the grid: swipeable timeline (default) or the channel list
     * (docs/decisions/playlist.md › Touch-first phone guide).
     */
    val phoneGuide: PhoneGuide = PhoneGuide.TIMELINE,
    /**
     * Soft colours on Live TV rows and the guide from each channel's logo (or its name when there is none). On by
     * default so the list has a little more colour; Settings › Channels and lists turns it off (docs/decisions/branding.md).
     */
    val channelColours: Boolean = true,
    /** The order Movies are listed in, chosen on the tab (Melvin, 2026-11-20: "sort by newest first or ... rating"). */
    val movieSort: TitleSort.Order = TitleSort.Order.PROVIDER,
    /** The order Shows are listed in, chosen on the tab, apart from Movies'. */
    val showSort: TitleSort.Order = TitleSort.Order.PROVIDER,
    /** Numbers beside live channels, for typing one on the remote (Settings › Lists). */
    val channelNumbers: Boolean = true,
    /**
     * Double-tap a poster or channel row to add it through the list picker (or Favourites when there are no own lists).
     * Off by default so a second tap never favourites by accident (docs/decisions/lists.md). Phones and tablets only.
     */
    val doubleTapFavourites: Boolean = false,
    /** Keep the scroll bar on Live TV, Movies and Shows on screen, instead of only while the list moves (Settings › Lists). */
    val alwaysShowScrollbar: Boolean = false,
    /** Open straight into the last live channel at launch, as a cable box does (Settings › Start on the last channel). */
    val startOnLastChannel: Boolean = false,
    /** Look for a newer release on GitHub at start (copies from Play update through Play either way). */
    val checkUpdates: Boolean = true,
    /** Settings › Updates and advanced › Privacy › Send anonymous usage stats. */
    val usageStats: UsageChoice = UsageChoice.AUTO,
    /**
     * Settings › Updates and advanced › Privacy › Send crash and error reports automatically (Melvin, 2026-11-29).
     * On by default so testing surfaces failures in the admin's Reports without tapping Send to Tuned.
     */
    val autoReport: Boolean = true,
    val captions: CaptionStyle = CaptionStyle(),
    /**
     * Encoded look for Settings › Captions › My style ([CaptionPresets.encode]); blank when never saved. Applying My
     * style writes the ordinary `cc_*` fields, which sync; this snapshot is backed up so another device can offer it.
     */
    val captionsMyStyle: String = "",
    val lastPlaylistSync: Long = 0,
    val lastGuideSync: Long = 0,
    val lastSyncError: String = "",
    /** The Xtream server's time zone, read at each refresh; catch-up links are in its local time. */
    val serverTimezone: String = "",
    /** Show "Who's watching?" when the app opens, while there's more than one profile. */
    val askProfileAtStart: Boolean = true,
    /**
     * The profile in use, mirrored here from the database by [ProfileRepository] so the first frame knows it without
     * opening the database. A kids profile leaves out adult and grown-up categories.
     */
    val profileId: Long = 1,
    val kidsProfile: Boolean = false,
    val profileCount: Int = 1,
    /**
     * The profiles as "Who's watching?" last listed them ([ProfilesSeen]), so the picker draws with the first frame
     * instead of waiting for the database, which a cold start keeps busy (docs/decisions/speed.md › Quiet start).
     */
    val profilesSeen: String = "",
)

/**
 * The countries and tags hidden, with "EN" following the English-speaking countries ([RegionLanguages.effectiveHidden]):
 * keeping only Canada and the United States on still shows the films and shows providers file under "EN".
 */
fun AppSettings.hiddenCountries(): Set<String> = RegionLanguages.effectiveHidden(hiddenRegions, seenRegions)

/** Whether the live channel [id] in [group] is locked and the PIN hasn't opened it (always, on a kids profile). */
fun AppSettings.lockedNow(
    id: Long,
    group: String,
    live: Boolean = true,
): Boolean = locks.isNotEmpty() && Locks.blocks(Locks.isLocked(locks, id, group, live), locksOpen, kidsProfile)

/** Hidden countries, hidden groups and the channel filters together: the one list every query filters by. */
fun AppSettings.hiddenKeys(): List<String> {
    val filters =
        listOfNotNull(
            ChannelScan.HIDDEN_KEY.takeIf { hideDeadChannels },
            Placeholders.HIDDEN_KEY.takeIf { hidePlaceholders },
            RoundTheClock.HIDDEN_KEY.takeIf { hide247 },
            KidsContent.HIDDEN_KEY.takeIf { kidsProfile },
        )
    return (hiddenCountries() + hiddenGroups + filters).sorted()
}

/** A damaged settings file starts over from the defaults instead of crashing every launch. */
private val Context.dataStore by preferencesDataStore(
    name = "settings",
    corruptionHandler =
        ReplaceFileCorruptionHandler { error ->
            AppLog.e("Settings", "The settings file was damaged and has been reset", error)
            emptyPreferences()
        },
)

/** The stored settings; a file that can't be read reads as the defaults (and is logged) rather than crashing. */
private val Context.storedPreferences: Flow<Preferences>
    get() =
        dataStore.data.catch { error ->
            if (error !is IOException) throw error
            AppLog.e("Settings", "Couldn't read the settings", error)
            emit(emptyPreferences())
        }

/** Every setting in one DataStore. Screens read [settings] and write through [update]. */
class SettingsRepository(
    private val context: Context,
) {
    /**
     * Adult categories show only while unlocked with the parental PIN, and only until the app closes: the unlock lives
     * in memory, never on disk, so `showAdult` always starts false.
     */
    private val adultUnlocked = MutableStateFlow(false)

    /** Locked channels open the same way: the PIN opens them until the app closes or the profile switches. */
    private val locksUnlocked = MutableStateFlow(false)

    val settings: Flow<AppSettings> =
        combine(context.storedPreferences.map(::read), adultUnlocked, locksUnlocked) { s, adult, locks ->
            s.copy(showAdult = adult && !s.kidsProfile, locksOpen = locks && !s.kidsProfile)
        }.distinctUntilChanged()

    /** Whether a parental PIN has been set. */
    val hasAdultPin: Flow<Boolean> =
        context.storedPreferences
            .map { !it[K.adultPin].isNullOrEmpty() }
            .distinctUntilChanged()

    /**
     * Sets (or replaces) the PIN and unlocks. The caller has already checked the old PIN, if there was one. Setting it
     * to lock a channel passes [unlock] false, so adult categories don't appear with the first lock.
     */
    suspend fun setAdultPin(
        pin: String,
        unlock: Boolean = true,
    ) {
        val hash = withContext(Dispatchers.Default) { PinHash.create(pin) }
        context.dataStore.edit { it[K.adultPin] = hash }
        if (unlock) adultUnlocked.value = true
    }

    /** The PIN was typed for a locked channel: every lock is open until [lockAdult]. */
    fun unlockChannels() {
        locksUnlocked.value = true
    }

    /** Locks the locked channels again, leaving adult categories as they are. */
    fun lockChannels() {
        locksUnlocked.value = false
    }

    /** Unlocks adult categories when [pin] matches. A kids profile never unlocks them. */
    suspend fun unlockAdult(pin: String): Boolean {
        val ok = checkAdultPin(pin)
        if (ok) adultUnlocked.value = true
        return ok
    }

    /** Whether [pin] is the parental PIN, without unlocking anything. */
    suspend fun checkAdultPin(pin: String): Boolean {
        val stored = context.storedPreferences.first()[K.adultPin] ?: return false
        return withContext(Dispatchers.Default) { PinHash.verify(pin, stored) }
    }

    /** Ends every unlock: adult categories and locked channels both, as each belongs to whoever typed the PIN. */
    fun lockAdult() {
        adultUnlocked.value = false
        locksUnlocked.value = false
    }

    /** Signing out: every setting back to its default and the parental PIN gone, as on a fresh install. */
    suspend fun reset() {
        context.dataStore.edit { it.clear() }
        adultUnlocked.value = false
        locksUnlocked.value = false
    }

    /** Records the profile in use (see [AppSettings.profileId]); only [ProfileRepository] calls this. */
    suspend fun mirrorProfile(
        id: Long,
        kids: Boolean,
        count: Int,
        seen: String,
    ) = update { it.copy(profileId = id, kidsProfile = kids, profileCount = count, profilesSeen = seen) }

    /**
     * Every stored setting by its key, for sync. Sync times and the open tab are left out: they belong to this phone.
     * Reads the file directly, so sync fails loudly rather than saving the defaults.
     */
    suspend fun snapshot(): Map<String, Any> = context.dataStore.data
        .first()
        .asMap()
        .mapKeys { it.key.name }
        .filterKeys { it !in DEVICE_ONLY }

    /**
     * Puts back what [snapshot] saved; values of a type the app doesn't store are skipped. [since] is the [snapshot] the
     * values were worked out from (a backup joined with this device's copy): a setting that changed here after it, such
     * as a sort picked while the backup was being joined, keeps the newer choice rather than going back.
     */
    @Suppress("UNCHECKED_CAST") // a Set read back from a synced copy only ever holds the strings it was saved with
    suspend fun restore(
        values: Map<String, Any>,
        since: Map<String, Any>? = null,
    ) {
        context.dataStore.edit { prefs ->
            val now = prefs.asMap().mapKeys { it.key.name }
            // Open on used to sync; seed once from a backup that still carries it when this device has never chosen it.
            // [update] writes every field, so a prior save can leave start_tab as the HOME default without that being a
            // real choice — only [K.startTabSeeded] (set here, or when Open on actually changes in [update]) blocks seeding.
            if (prefs[K.startTabSeeded] != true) {
                val fromBackup = values["start_tab"] as? String
                if (fromBackup != null && StartTab.entries.any { it.name == fromBackup }) {
                    prefs[stringPreferencesKey("start_tab")] = fromBackup
                }
                prefs[K.startTabSeeded] = true
            }
            for ((name, value) in values.filterKeys { it !in DEVICE_ONLY }) {
                if (since != null && now[name] != since[name]) continue
                when (value) {
                    is Boolean -> prefs[booleanPreferencesKey(name)] = value
                    is Int -> prefs[intPreferencesKey(name)] = value
                    is Long -> prefs[longPreferencesKey(name)] = value
                    is Float -> prefs[floatPreferencesKey(name)] = value
                    is String -> prefs[stringPreferencesKey(name)] = value
                    is Set<*> -> prefs[stringSetPreferencesKey(name)] = value as Set<String>
                }
            }
        }
    }

    suspend fun update(change: (AppSettings) -> AppSettings) {
        context.dataStore.edit { prefs ->
            val before = read(prefs)
            val next = change(before)
            write(prefs, next)
            // Picking Open on on this device counts as a local choice; later backups must not overwrite it.
            if (before.startTab != next.startTab) prefs[K.startTabSeeded] = true
        }
    }

    private fun read(p: Preferences): AppSettings {
        val s = SETTING_FIELDS.fold(AppSettings()) { acc, field -> field.read(p, acc) }
        // For you took index 0. A last tab saved before that (and not yet rewritten) still counts Live as 0.
        if (p[K.forYouTabShift] == true) return s
        val stored = p[intPreferencesKey("last_tab")] ?: return s
        return s.copy(lastTab = (stored + 1).coerceIn(0, LAST_TAB))
    }

    private fun write(
        p: MutablePreferences,
        s: AppSettings,
    ) {
        SETTING_FIELDS.forEach { it.write(p, s) }
        // The shift above reads the original index each time until a save records that this version has applied it.
        p[K.forYouTabShift] = true
        p.remove(K.oldTmdbKey)
    }

    private object K {
        val adultPin = stringPreferencesKey("adult_pin")

        /** The per-device TMDB key from before it was built in; deleted on the next save, so it leaves synced copies too. */
        val oldTmdbKey = stringPreferencesKey("tmdb_key")

        /** Set once For you's tab index has been applied to [AppSettings.lastTab]. Not a synced setting. */
        val forYouTabShift = booleanPreferencesKey("for_you_tab_shifted")

        /** Set once Open on has been seeded from a legacy synced backup (or confirmed local). Not synced. */
        val startTabSeeded = booleanPreferencesKey("start_tab_device_seeded")
    }

    private companion object {
        /** Sync times, the open tab and the profile mirror belong to this phone; sync leaves them out. */
        val DEVICE_ONLY = SETTING_FIELDS.filter { it.deviceOnly }.map { it.key.name }.toSet()

        /** Home's last tab index: For you, Live TV, Movies, Shows. */
        const val LAST_TAB = 3
    }
}
