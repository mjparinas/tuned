// The app's state and what changes it, apart from the screens, so it's tested on Node. Opening shows the channels
// saved on the stick at once and refreshes after the first screen is up (AGENTS.md: nothing waits on the network);
// every refresh, sign-in and account check reports progress and how it ended. Movies and shows load after Live TV,
// in the background, so they never hold up the channels.
import { ACCOUNT_BASE, TunedAccount, type AccountState as SharedAccount } from "@tuned/shared/account";
import { Favourites, favouritesInOrder, favouritesKey, moveFavourite, showFavouriteId, showFavouriteIdHex } from "@tuned/shared/favourites";
import { RecentChannels, recentKey, type RecentWatch } from "@tuned/shared/recent";
import {
    isKids,
    lockFor,
    NO_PROFILES,
    PinThrottle,
    profilesFromBackup,
    verifyPin,
    type AccountProfiles,
    type Profile,
} from "@tuned/shared/profiles";
import { androidIdHex, hexToId, idToHex, xtreamShowLink } from "@tuned/shared/stableid";
import {
    changeBackup,
    historyFromBackup,
    listsFromBackup,
    NO_HISTORY,
    NO_LISTS,
    NO_SEEN,
    seenFromBackup,
    type AccountHistory,
    type AccountLists,
    type AccountSeen,
    type ListChange,
    type ListProblem,
    type UserList,
} from "@tuned/shared/lists";
import { dialNumber, findByNumber } from "@tuned/shared/channel-dial";
import { SeenEpisodes, seenKey, showKey, type SeenEpisode } from "@tuned/shared/seen";
import { isAdult, visible, type Hiding } from "@tuned/shared/filters";
import {
    browseFiltersKey,
    decodeSavedFilters,
    encodeSavedFilters,
    filterLiveQuick,
    groupLanguages,
    liveQuickEmpty,
    matchesTitleLanguage,
    programmeGenreOf,
    type LiveFilterItem,
    type LiveQuick,
    type SavedBrowseFilters,
    type TitleLanguage,
} from "@tuned/shared/live-filters";
import { hideGroup, isPinned, KIND, togglePin, unhideGroup, withoutHiddenGroups } from "@tuned/shared/pinned-groups";
import { moveUnpinned, orderWithPins } from "@tuned/shared/ordered-groups";
import {
    blocks,
    isChannelLocked,
    isGroupLocked,
    isLocked,
    isLockKey,
    LockSession,
    setChannelLock,
    setGroupLock,
    stepPast,
} from "@tuned/shared/locks";
import { hiddenRegionSet, hiddenRegionsFrom, regionCounts, regionKey } from "@tuned/shared/regions";
import {
    ChannelHealth,
    EVENTS_AHEAD_MS,
    eventsInNames,
    followsFromBackup,
    groupEvents,
    hasWords,
    healthKey,
    rankForTune,
    regionTag,
    sportyChannel,
    tuneWords,
    withNamed,
    type EventProgramme,
    type LiveEvent,
    type TuneCandidate,
} from "@tuned/shared/events";
import { BackupSearch, afterRetries, findCopies, reconnectDelayMs, retryLimit } from "@tuned/shared/failover";
import {
    catchUpLink,
    GUIDE_SEARCH_DAYS,
    GUIDE_SEARCH_LIMIT,
    keepFrom,
    MAX_CATCH_UP_DAYS,
    nowNext,
    replayable,
    searchGuideProgrammes,
    type GuideSearchProgramme,
} from "@tuned/shared/guide";
import {
    NO_FIXES,
    guideFixesFromBackup,
    isOffset,
    programmesForChannel,
    pushGuideFixChange,
    shiftProgrammes,
    type GuideFixChange,
    type GuideFixMap,
    type GuideFixProblem,
} from "@tuned/shared/guide-fixes";
import { ReminderClock, Reminders, remindersKey, type Reminder } from "@tuned/shared/reminders";
import type { RecordingMeta, ScheduledRecording } from "@tuned/shared/recording";
import { RecordingController } from "../recording";
import { ChannelHealthRunner, filterDeadChannels } from "../channelHealth";
import { XmltvReader } from "@tuned/shared/xmltv";
import type { Fetch, KeyValueStore } from "@tuned/shared/platform";
import { SleepTimer, type SleepState } from "@tuned/shared/sleep-timer";
import { cycleSpeed, hasNextEpisode, nearEpisodeEnd, nextInQueue, PLAYBACK_SPEEDS } from "@tuned/shared/episode-queue";
import {
    applyPendingImports,
    importWatchedHistory,
    localEpisode,
    localFilm,
    localShow,
    savePendingImports,
    type ImportMatch,
    type ImportProgress,
} from "@tuned/shared/history-import";
import {
    DEFAULT_SKIP_INTRO_MS,
    getLearnedIntro,
    intro,
    isSkipIntroMs,
    Lesson,
    loadIntros,
    replaceIntros,
    setLearnedIntro,
    showButton,
    type Intro,
} from "@tuned/shared/intro";
import {
    creditsLength,
    DEFAULT_SKIP_CREDITS_MS,
    getLearnedCredits,
    isSkipCreditsMs,
    learnCredits,
    setLearnedCredits,
    showCreditsButton,
} from "@tuned/shared/credits";
import {
    AFTER_INTRO_MS,
    DEFAULT_SKIP_RECAP_MS,
    getLearnedRecap,
    introEndMs,
    isSkipRecapMs,
    recap,
    RecapLesson,
    setLearnedRecap,
    showRecapButton,
} from "@tuned/shared/recap";
import { ChannelTrail, LastChannels, resolveStartChannel, startsOnLastChannel } from "@tuned/shared/last-channel";
import { accountSnapshotKey, dropRemovedElsewhere } from "@tuned/shared/continue-edit";
import { progressKey, WatchProgress, type Watched } from "@tuned/shared/progress";
import { isSortOrder, nextSort, sortItems, type SortOrder } from "@tuned/shared/sort";
import { search as searchItems, searchAll, searchText } from "@tuned/shared/search";
import { Simkl, simklFromBackup, simklProgress, simklScrobbleFromBackup, type ScrobbleMedia, type SignInCode } from "@tuned/shared/simkl";
import { Trakt, traktFromBackup, traktScrobbleFromBackup } from "@tuned/shared/trakt";
import { MetadataCache } from "@tuned/shared/metadata-cache";
import { creditKey, findCreditInPlaylist, Tmdb, type Credit, type Details, type EpisodeInfo, type PersonPage } from "@tuned/shared/tmdb";
import { OpenSubtitlesClient, SubtitleFailed, subtitlesFromBackup, type Result, type Search } from "@tuned/shared/opensubtitles";
import type { Http } from "../core/http";
import { addSecret, clearSecrets, launchSafely, log } from "../core/log";
import type { Category, Channel, Episode, GuideProgramme, Library, Lineup, Login, Playable, Programme, Title } from "../core/models";
import { OneStream, type StreamPlayer } from "../core/oneStream";
import { playlistOpenPlan } from "@tuned/shared/playlist-switch";
import {
    firstOfEachTitle,
    hiddenSiblingIds,
    localFilmSources,
    mergeFilmSources,
    otherPlaylistFilmSources,
    withoutHiddenCopies,
    type LibrarySource,
} from "@tuned/shared/library-copies";
import { isMediaLink, loadMediaGuide, resolveMediaUrl } from "@tuned/shared/mediaserver";
import { asFetch } from "../core/mediaFetch";
import { downloadLibrary, downloadLineup, failureText, isStale, mediaEpisodes } from "../core/playlist";
import { removePlaylistFile, storePlaylistFile } from "../core/playlist-files";
import { eta, type StepProgress } from "../core/progress";
import { FIRST_PLAYLIST, PREFIX, storage, type SavedPlaylist, type Storage, type Store } from "../core/storage";
import { gunzip, gzipBytes, nobleCrypto, noblePbkdf2 } from "../platform/crypto";
import { getPeriodicTasks } from "../platform/periodicTasks";
import { t } from "../ui/strings";
import { shareIdForLogin } from "@tuned/shared/account-channels";
import { parseKeepingIds } from "@tuned/shared/lists";
import { syncCopyOf } from "@tuned/shared/backup-sync";
import {
    changedCaptionKeys,
    changedSettingKeys,
    isHomeTab,
    isStartTab,
    openingTab,
    startTabFromBackup,
    tvSettingsFromBackup,
    type HomeTab,
    type StartTab,
} from "@tuned/shared/settings-sync";
import {
    FOR_YOU_SHELF,
    heroFor,
    networkShelves,
    newForYouShows,
    NO_NETWORK_SHELVES,
    popularTitles,
    wantsNetwork,
    type HeroPick,
    type NetworkShelves,
} from "@tuned/shared/for-you";
import { genreMaskFromMeta, genreMaskOf, matchesTitleGenres, type TitleGenre } from "@tuned/shared/title-genre";
import { DEFAULT_PLAYER_PREFS, playerPrefs, resumeFrom, type PlayerPrefs } from "@tuned/shared/player-prefs";
import { DEFAULT_SMALL_SETTINGS, smallSettings, type SmallSettings } from "@tuned/shared/small-settings";
import { DEFAULT_TV_CALIBRATION, isAccent, normalizeCalibration, type Accent } from "@tuned/shared/tv-calibrate";
import {
    applyTvCaptions,
    applyTvSettings,
    fillLineupFromAccount,
    forgetBackupSync,
    lineupFromChannelText,
    shareCatalogFromLibrary,
    shareLiveFromLineup,
    syncAccountBackup,
} from "./backup";
import { cancelOsRefreshSchedule, syncOsRefreshSchedule } from "../work/osSchedule";
import { startForegroundRefresh } from "../work/foregroundRefresh";
import { headlessStore } from "../work/headlessStore";
import {
    DEFAULT_PLAYLIST_REFRESH_HOURS,
    isDue,
    isRefreshHours,
    nextRefreshHours,
    REFRESH_HOURS,
    type RefreshHours,
} from "../work/refreshPolicy";
import { backupLogins, playlistName, sameLogin } from "./logins";
import type { CaptionPrefs } from "@tuned/shared/captions";
import { PlaybackTrackMemory, TRACK_TYPE_AUDIO, TRACK_TYPE_TEXT, type OfferedTrack } from "@tuned/shared/playbackTracks";
import {
    DEFAULT_CAPTION_PREFS,
    loadCaptionPrefs,
    rememberTrack,
    ReplayCaptions,
    restoreTracks,
    saveCaptionPrefs,
    trackScope,
} from "./captions";
import { cuesFromSrt, limitResults, onDemand, searchInput, type ExternalSubs } from "./subtitles";
import { epgTableUrl, parseEpgTable, parseEpisodes, parseShortEpg, seriesInfoUrl, shortEpgUrl } from "../core/xtream";
import { GuideIndex, guideKey, type IndexProgramme } from "../core/guideIndex";
import { StalkerLinks } from "@tuned/shared/stalker-portal";
import { isLink as isStalkerLink } from "@tuned/shared/stalker";
import { sha256 } from "@noble/hashes/sha2";

/** How long the next-episode countdown runs before the next episode starts. */
export const UP_NEXT_MS = 8000;

export { nextRefreshHours, REFRESH_HOURS };
export type { RefreshHours };

/** The Tuned account as the screens show it; null when the stick isn't signed in. */
export interface AccountState {
    email: string;
    /** What the server last said; kept so an outage never locks a paying person out. */
    premium: boolean;
    /** "full" alone locks Premium while the account has it (docs/decisions/accounts.md). */
    seat: "active" | "full" | "none" | "unknown";
    checkedAt: number;
}

const accountView = (s: SharedAccount): AccountState | null =>
    s.signedIn ? { email: s.email, premium: s.premium, seat: s.seat ?? "unknown", checkedAt: s.checkedAt } : null;

/** @tuned/shared's store over the stick's, under the same "tuned:" prefix, so signing out clears it with the rest. */
const sharedStore = (store: Store): KeyValueStore => ({
    get: (key) => store.get(PREFIX + key),
    set: (key, value) => store.set(PREFIX + key, value),
    remove: (key) => store.remove([PREFIX + key]),
});

export type Route =
    | "boot"
    | "signin"
    | "manual"
    | "loading"
    | "forYou"
    | "live"
    | "events"
    | "movies"
    | "shows"
    | "search"
    | "title"
    | "person"
    | "trailer"
    | "player"
    | "settings"
    | "health"
    | "log"
    | "account"
    | "favourite-order"
    | "order-groups"
    | "regions"
    | "guide-fix"
    | "calibrate"
    | "whats-new"
    | "profiles";

/** Where a credit is in the playlist, to open it from the actor's page. */
export type InPlaylist = { kind: "movie" | "show"; title: Title };

/** The category that holds what the person starred, first after All in Live TV, Movies and Shows. */
export const FAVOURITES = "__favourites";

/** Live TV's Recent channels chip (channels watched lately), after Favourites and your lists as on Android. */
export const RECENT = "__recent";

/** The first playlist's id, which favourites and Continue watching were kept under before there could be several. */
const FIRST = FIRST_PLAYLIST;

/** The category of movies and shows started and not finished, first in Movies and Shows when there are any. */
export const CONTINUE = "__continue";

/** Settings › Content, and each tab's sort, kept on the stick. */
export interface Prefs extends Hiding, PlayerPrefs {
    sortMovies: SortOrder;
    sortShows: SortOrder;
    /** Live TV as a guide grid instead of the list; the list stays the default, as on Android. */
    liveGrid: boolean;
    /** Settings › Auto-tune: how long a channel gets to show a picture before the next is tried, in seconds. */
    tuneWaitS: number;
    /** Settings › When a channel fails: retry a dropped live stream (on by default, as on Android). */
    autoReconnect: boolean;
    /** Settings › When a channel fails: try another copy of the channel (on by default, as on Android). */
    backupCopies: boolean;
    /** Settings › Channel numbers: show playlist numbers on Live TV rows; on by default, as on Android. */
    channelNumbers: boolean;
    /** Fresh launch opens the player on the last live channel (tv.md); off by default, as on Android. */
    startOnLastChannel: boolean;
    /** Settings › Open on (Android `start_tab`, device-local): For you unless changed (home.md). */
    startTab: StartTab;
    /** The Home tab last open, for Open on › Where I left off; kept on the stick only, as Android's `last_tab`. */
    lastTab: HomeTab;
    /** Preferred language for OpenSubtitles search (blank = English). Caption styling is another thread. */
    captionLanguage: string;
    /** A film or episode with no stream captions gets the best OpenSubtitles match by itself. */
    autoSubtitles: boolean;
    /**
     * Settings › Refresh every: hours between playlist refreshes (0 = off). Matches Android's
     * playlistRefreshHours; also drives Vega Task Manager when OS 2.0 is available.
     */
    playlistRefreshHours: RefreshHours;
    /** Settings › Skip intro button length in ms (0 = Off). */
    skipIntroMs: number;
    /** Settings › Skip recap button length in ms (0 = Off). */
    skipRecapMs: number;
    /** Settings › Skip credits button length in ms (0 = Off). */
    skipCreditsMs: number;
    /** Settings › Play next episode automatically. */
    autoPlayNext: boolean;
    /** Pinned category chips (`g:<kind>:<group>` keys, one per line), synced with the account. */
    pinnedGroups: string;
    /** Custom category order (`g:<kind>:<group>` keys, one per line), synced with the account. */
    orderedGroups: string;
    /** Hidden category chips (`g:<kind>:<group>` keys), synced with the account. */
    hiddenGroups: string[];
    /** Channels (`c:<Android id>`) and Live TV groups (`g:0:<group>`) locked behind the parental PIN, synced as `locks`. */
    locks: string[];
    /** Settings › Countries and languages: tags turned off (`none` for no country), synced as `hidden_regions`. */
    hiddenRegions: string[];
    /** Settings › Appearance › Accent colour (Android `Accent` name). */
    accent: Accent;
    /** Settings › Appearance › Pure black, for OLED. */
    pureBlack: boolean;
    /** Settings › Appearance › Calibrate screen: horizontal shift in dp (device-local). */
    tvOffsetX: number;
    /** Settings › Appearance › Calibrate screen: vertical shift in dp (device-local). */
    tvOffsetY: number;
    /** Settings › Appearance › Calibrate screen: stretch/shrink against the default margins (device-local). */
    tvZoom: number;
    /** Settings › Channel health › Hide channels that keep failing. */
    hideDeadChannels: boolean;
    /** Settings › Channel health › Hide channels that won't play. */
    hideFailedOnPlay: boolean;
    /** Settings › Channel health › Hide empty event channels. */
    hidePlaceholders: boolean;
    /** Settings › Guide › Guide time offset (Android `guide_offset_minutes`). */
    guideOffsetMinutes: number;
    /** Scheduled recordings start this many minutes early and end this many late (Android `record_padding_minutes`). */
    recordPaddingMin: SmallSettings["recordPaddingMin"];
    /** Minutes before a programme its reminder comes; 0 is at the start (Android `reminder_lead_minutes`). */
    reminderLeadMin: SmallSettings["reminderLeadMin"];
    /** Days of guide kept ahead, and how far the grid scrolls (Android `guide_days`). */
    guideDays: SmallSettings["guideDays"];
}

/** Settings › Auto-tune's choices, as on Android (5 to 20 seconds, 8 by default). */
export const TUNE_WAITS = [5, 8, 12, 20] as const;

export const DEFAULT_PREFS: Prefs = {
    hideAdult: true,
    hide247: false,
    sortMovies: "provider",
    sortShows: "provider",
    liveGrid: false,
    tuneWaitS: 8,
    autoReconnect: true,
    backupCopies: true,
    channelNumbers: true,
    startOnLastChannel: false,
    startTab: "HOME",
    lastTab: "forYou",
    captionLanguage: "",
    autoSubtitles: true,
    playlistRefreshHours: DEFAULT_PLAYLIST_REFRESH_HOURS,
    skipIntroMs: DEFAULT_SKIP_INTRO_MS,
    skipRecapMs: DEFAULT_SKIP_RECAP_MS,
    skipCreditsMs: DEFAULT_SKIP_CREDITS_MS,
    autoPlayNext: true,
    pinnedGroups: "",
    orderedGroups: "",
    hiddenGroups: [],
    locks: [],
    hiddenRegions: [],
    accent: "VIOLET",
    pureBlack: false,
    tvOffsetX: DEFAULT_TV_CALIBRATION.offsetX,
    tvOffsetY: DEFAULT_TV_CALIBRATION.offsetY,
    tvZoom: DEFAULT_TV_CALIBRATION.zoom,
    hideDeadChannels: true,
    hideFailedOnPlay: true,
    hidePlaceholders: true,
    guideOffsetMinutes: 0,
    ...DEFAULT_PLAYER_PREFS,
    recordPaddingMin: DEFAULT_SMALL_SETTINGS.recordPaddingMin,
    reminderLeadMin: DEFAULT_SMALL_SETTINGS.reminderLeadMin,
    guideDays: DEFAULT_SMALL_SETTINGS.guideDays,
};

/** Caption languages Settings › Subtitles cycles through. */
export const CAPTION_LANGUAGES = [
    "",
    "en",
    "fr",
    "es",
    "de",
    "it",
    "pt",
    "ar",
    "hi",
    "zh",
    "ja",
    "ko",
    "tl",
    "ru",
    "tr",
    "pl",
    "nl",
] as const;

/** At most this many sports channels' guides are read for Live events, so a huge playlist doesn't take all night. */
export const MAX_EVENT_ROWS = 300;

/** Auto-tune working through the channels that may show an event, one at a time (docs/decisions/auto-tune.md). */
export interface Tune {
    title: string;
    /** The channels to try, best first. */
    ids: string[];
    /** The one playing or being tried. */
    at: number;
    /** It has shown a picture. */
    found: boolean;
    /** Every channel was tried and none played. */
    failed: boolean;
}

const PREFS_KEY = "settings";
/** Set once Open on has been seeded from a legacy synced backup (or confirmed local). */
const START_TAB_SEEDED_KEY = "start_tab_device_seeded";
const GUIDE_FIXES_KEY = "guide.fixes";
/** The account's profiles and the one last used, and the teams followed, as last read from its backup. */
const PROFILES_KEY = "profiles";
const PROFILE_KEY = "profile.current";
const FOLLOWS_KEY = "events.follows";
/** The account's own lists and its renamed channels, as last read (the Samsung app's key). */
const LISTS_KEY = "lists.account";
const HISTORY_KEY = "history.account";
/** How often an unfinished film or episode is pushed to the account while it plays. */
/** Mid-watch push: 45 s (was 2 min) so pause-on-phone / resume-on-TV feels instant (accounts.md 2026-12-12). */
const PROGRESS_SYNC_EVERY_MS = 45_000;
/** A list's category in Live TV and Movies: this and the list's Android id. */
export const LIST = "__list:";

/** One search result: a channel, a guide programme, a movie or a show. */
export type Found =
    | { kind: "live"; channel: Channel }
    | { kind: "guide"; title: string; start: number; stop: number; channel: Channel }
    | { kind: "movie" | "show"; title: Title };

export interface Busy {
    busy: boolean;
    progress?: StepProgress | null;
    /** How it ended, in words, until the next try. */
    result?: { ok: boolean; text: string } | null;
}

export interface State {
    route: Route;
    login: Login | null;
    lineup: Lineup | null;
    /** The first download, shown full screen. */
    loading: { progress: StepProgress | null; error: string | null };
    /** A refresh while the channels show. */
    refresh: Busy;
    account: AccountState | null;
    accountCheck: Busy;
    /** Settings › Back up now: spinner while it runs, then how it ended. */
    backup: Busy;
    /** Sharing SharedChannels / SharedCatalog with the Tuned account: progress, then how it ended. */
    share: Busy;
    category: string | null;
    /** Live TV's quick filters for this profile (device-only; Adult is never kept). */
    liveQuick: LiveQuick;
    channelId: string | null;
    guide: Record<string, Programme[]>;
    /** Movies and shows; null until read from the stick or downloaded. */
    library: Library | null;
    /** Downloading movies and shows, in its own steps. */
    libraryLoad: Busy;
    movieCategory: string | null;
    showCategory: string | null;
    /** Movies/Shows language chip for this profile (device-only; same tags as Live's language place). */
    movieLanguage: TitleLanguage | null;
    showLanguage: TitleLanguage | null;
    /** Movies/Shows genre filters for this profile (device-only; [title-genre]). */
    movieGenres: TitleGenre[];
    showGenres: TitleGenre[];
    /** TMDB genre masks per title id (0 = miss); filled while genres are chosen. */
    genreMasks: Record<string, number>;
    /** Genre fill progress while a Genres chip is active, or null. */
    genreProgress: { done: number; total: number } | null;
    /** The movie or show whose page is open. */
    title: Title | null;
    /** The cast member whose filmography is open. */
    person: { id: number; name: string } | null;
    personPage: PersonPage | null;
    personLoad: { busy: boolean; failed: boolean };
    /** Credits found in the playlist, keyed by creditKey. */
    personPlayable: Record<string, InPlaylist>;
    /** Xtream shows' episodes, read when a show is opened and kept for the session. */
    episodes: Record<string, Episode[]>;
    episodesLoad: { id: string | null; busy: boolean; failed: boolean };
    /** The movie or episode playing; null for live TV. */
    vod: Playable | null;
    /** VOD playback rate (1 = Normal); ignored for live. */
    vodSpeed: number;
    sleepTimer: SleepState;
    sleepWarning: boolean;
    /**
     * An episode ended with auto-play on: the next one's name and when it starts, counted down on screen with Play now
     * and Cancel (docs/decisions/vega.md#next-episode-countdown).
     */
    upNext: { title: string; startsAt: number } | null;
    /** Where each movie and episode was left, in seconds. */
    positions: Record<string, number>;
    /** The newest unfinished movie or episode per title, newest first (Continue Watching). */
    watching: readonly Watched[];
    /** Local ids counted as watched (92% or marked), for poster and episode checks. */
    watchedIds: ReadonlySet<string>;
    /** Seen episodes for new-episode badges, for the playlist and profile in use. */
    seen: readonly SeenEpisode[];
    /** Episode ids that were new when a show was opened this session (New badges on the page). */
    freshEpisodes: ReadonlySet<string>;
    prefs: Prefs;
    /** Per-channel guide fixes from the Tuned account (`copy.guideFixes`). */
    guideFixes: GuideFixMap;
    /** Settings › Captions and the audio language, kept on the stick (docs/decisions/vega.md#captions). */
    captions: CaptionPrefs;
    /** The ids starred, channels, movies and shows alike (insertion order is Favourites order). */
    favourites: ReadonlySet<string>;
    /** Live channels watched lately, newest first, for the Recent chip. */
    recent: readonly RecentWatch[];
    /** What a star just did, said for a few seconds ("Added to Favourites"). */
    notice: { on: boolean; name: string; text?: string } | null;
    /** Quiet Play source picker for a film (playlist.md › Unified library); null when closed. */
    playSources: readonly LibrarySource[] | null;
    /** Resume offset while the source picker is open. */
    playFromMs: number;
    /** Playlist label while switching before play from another on-device copy. */
    switchingPlaylist: string | null;
    /** TMDB's details per title id; null when TMDB has no match. */
    details: Record<string, Details | null>;
    detailsLoad: { id: string | null; busy: boolean; failed: boolean };
    /** YouTube video id while the trailer WebView is open; null otherwise. */
    trailer: string | null;
    /** TMDB's episode names per "tmdbId:season". */
    seasons: Record<string, EpisodeInfo[]>;
    query: string;
    /** The grid guide per channel id, read as rows come on screen (Xtream) or from the link's guide. */
    grid: Record<string, GuideProgramme[]>;
    /** Search's "In the guide" matches from the on-device sharded index (all channels, 7 days). */
    guideHits: Extract<Found, { kind: "guide" }>[];
    /** Search's "In the guide": open Live TV's grid on this channel and programme start. */
    guideFocus: { channelId: string; start: number } | null;
    /** A link's guide downloading, with its progress, and how it ended. */
    gridLoad: Busy;
    /** Filling the on-device guide search index, with progress. */
    searchGuideLoad: Busy;
    /** Programmes to be told about, this playlist's. */
    reminders: readonly Reminder[];
    /** Programmes set to record, this playlist's. */
    scheduledRecordings: readonly ScheduledRecording[];
    /** Finished (and in-progress) recordings on this stick. */
    recordings: readonly RecordingMeta[];
    recordingBusy: { kind: "instant" | "scheduled"; title: string } | null;
    /** A reminder whose programme just started, shown over any screen with Watch. */
    due: Reminder | null;
    /** Today's games, fights and pay-per-views, live first. */
    events: LiveEvent[];
    /** For you's Trakt watchlist and TMDB trending shelves, matched into the playlist after QuietStart (home.md). */
    forYouNet: NetworkShelves<Title>;
    /** Reading sports channels' guides for them, with progress, and how it ended. */
    eventsLoad: Busy;
    /** Teams, leagues and fighters followed on the phone or the website, from the account's backup. */
    follows: string[];
    tune: Tune | null;
    /** Reconnecting or trying a backup copy, shown with the spinner until a picture arrives. */
    playerNote: string | null;
    /** Every playlist on the stick, by name; the open one is `playlistId`. */
    playlists: { id: string; name: string }[];
    playlistId: string;
    /** Adding another playlist from Settings: the sign-in screens offer Back to Settings. */
    adding: boolean;
    /** "Who's watching?": the account's profiles, as the phone and the website made them; none when signed out. */
    profiles: AccountProfiles;
    /** The profile in use; null with fewer than two profiles, or before one is picked. */
    profileId: string | null;
    /** Each profile's own lists, and channels renamed or given a logo on the phone or website. */
    lists: AccountLists;
    /** "Add to list" open for a channel or a movie. */
    listFor: { id: string; name: string } | null;
    /** A change to the account saving (what for: a list's id, "new", "favourite"), and why the last one didn't stick. */
    listSave: { busy: string | null; problem: ListProblem | null };
    /** Continue watching › Edit or Clear all saving to the account, and why the last one didn't stick. */
    continueSave: { busy: boolean; problem: ListProblem | null };
    /** Trakt and Simkl in Settings: signed in or not, the code being shown, and how the last step ended. */
    trackers: Record<Tracker, TrackerView>;
    /** OpenSubtitles SRT drawn over the picture for the film or episode playing. */
    externalSubs: ExternalSubs | null;
    /** OpenSubtitles username from the phone's backup, when signed in there. */
    opensubtitlesUser: string | null;
    /** The parental PIN has opened every channel lock, until the app closes or the profile switches (`LockSession`). */
    locksOpen: boolean;
    /** The parental PIN asked before a locked channel opens (`open`) or a lock changes, over whatever is on screen. */
    lockAsk: { open: boolean } | null;
}

/** For you's hero and shelves, in Android's order (docs/decisions/home.md). */
export interface ForYouShelves extends NetworkShelves<Title> {
    hero: HeroPick<Title>[];
    continuing: Title[];
    /** Shows with new episodes after a refresh. */
    newForYou: Title[];
    events: LiveEvent[];
    channels: Channel[];
    favouriteMovies: Title[];
    favouriteShows: Title[];
    popularMovies: Title[];
    popularShows: Title[];
}

/** What a channel's row shows: nothing, a padlock, or an open padlock while the PIN has opened the locks. */
export type LockMark = "none" | "locked" | "open";

export interface Services {
    store: Store;
    http: Http;
    /** The account and relay calls (`fetch` on the stick). */
    fetch: Fetch;
    random: (n: number) => Uint8Array;
    player: StreamPlayer;
    deviceName: string;
    site?: string;
    /** Waits until the first screen has been drawn before background work starts (QuietStart on Android). */
    quietStart?: () => Promise<void>;
    /** The app's TMDB key, built in at build time (platform/keys.ts); empty turns details off. */
    tmdbKey?: string;
    /** MDBList key for Tomatometer / Popcornmeter / IMDb; empty leaves those badges off. */
    mdblistKey?: string;
    /** Simkl's and Trakt's app ids (SIMKL_CLIENT_ID, TRAKT_CLIENT_ID), built in the same way; empty hides that one. */
    simklId?: string;
    traktId?: string;
    /** OPENSUBTITLES_API_KEY; empty hides subtitle search. */
    opensubtitlesKey?: string;
    /** The TV's language for TMDB ("fr-CA"). */
    language?: string;
}

/** The services that keep what's watched, as on Android: each signs in with a code and scrobbles on its own. */
export type Tracker = "trakt" | "simkl";
export const TRACKERS: readonly Tracker[] = ["trakt", "simkl"];

export interface TrackerView {
    signedIn: boolean;
    user: string | null;
    /** Settings' Scrobble what you watch. */
    scrobble: boolean;
    /** Connecting or disconnecting. */
    busy: boolean;
    /** The code to type at simkl.com/pin or trakt.tv/activate while connecting. */
    code: SignInCode | null;
    problem: "offline" | "expired" | "denied" | null;
    /** Settings › Import watched history, or null when idle. */
    import: ImportProgress | null;
}

export const NO_TRACKER: TrackerView = {
    signedIn: false,
    user: null,
    scrobble: true,
    busy: false,
    code: null,
    problem: null,
    import: null,
};
export const NO_TRACKERS: Record<Tracker, TrackerView> = { trakt: NO_TRACKER, simkl: NO_TRACKER };

export class AppModel {
    state: State = {
        route: "boot",
        login: null,
        lineup: null,
        loading: { progress: null, error: null },
        refresh: { busy: false },
        account: null,
        accountCheck: { busy: false },
        backup: { busy: false },
        share: { busy: false },
        category: null,
        liveQuick: {},
        channelId: null,
        guide: {},
        library: null,
        libraryLoad: { busy: false },
        movieCategory: null,
        showCategory: null,
        movieLanguage: null,
        showLanguage: null,
        movieGenres: [],
        showGenres: [],
        genreMasks: {},
        genreProgress: null,
        title: null,
        person: null,
        personPage: null,
        personLoad: { busy: false, failed: false },
        personPlayable: {},
        episodes: {},
        episodesLoad: { id: null, busy: false, failed: false },
        vod: null,
        vodSpeed: 1,
        sleepTimer: null,
        sleepWarning: false,
        upNext: null,
        positions: {},
        watching: [],
        watchedIds: new Set(),
        seen: [],
        freshEpisodes: new Set(),
        prefs: DEFAULT_PREFS,
        guideFixes: NO_FIXES,
        captions: DEFAULT_CAPTION_PREFS,
        favourites: new Set(),
        recent: [],
        notice: null,
        playSources: null,
        playFromMs: 0,
        switchingPlaylist: null,
        details: {},
        detailsLoad: { id: null, busy: false, failed: false },
        trailer: null,
        seasons: {},
        query: "",
        playlists: [],
        playlistId: FIRST,
        adding: false,
        grid: {},
        guideHits: [],
        guideFocus: null,
        gridLoad: { busy: false },
        searchGuideLoad: { busy: false },
        reminders: [],
        scheduledRecordings: [],
        recordings: [],
        recordingBusy: null,
        due: null,
        events: [],
        forYouNet: NO_NETWORK_SHELVES,
        eventsLoad: { busy: false },
        follows: [],
        tune: null,
        playerNote: null,
        profiles: NO_PROFILES,
        profileId: null,
        lists: NO_LISTS,
        listFor: null,
        listSave: { busy: null, problem: null },
        continueSave: { busy: false, problem: null },
        trackers: NO_TRACKERS,
        externalSubs: null,
        opensubtitlesUser: null,
        locksOpen: false,
        lockAsk: null,
    };
    /** One guard for every PIN on the stick, so switching between a profile's and the parental PIN doesn't reset it. */
    readonly pins = new PinThrottle();
    /** Whether the parental PIN has opened the channel locks; in memory only, so the stick starts locked. */
    readonly lockSession = new LockSession();
    /** What runs once the parental PIN asked for in `lockAsk` is right. */
    private lockThen: (() => Promise<void>) | null = null;
    private readonly trackers: Record<Tracker, Simkl | Trakt>;
    /** Each Connect counts up, so going back stops its polling. */
    private trackerRun: Record<Tracker, number> = { trakt: 0, simkl: 0 };
    /** What Trakt and Simkl were told is playing, until it stops. */
    private scrobbling: ScrobbleMedia | null = null;
    /** Whether "Who's watching?" has been answered since the app opened; it asks at each start, as on Android. */
    private picked = false;
    /** A layer over the screen (the PIN pad) that Back closes first; it says whether it took the key. */
    onBack: (() => boolean) | null = null;
    readonly saved: Storage;
    favourites!: Favourites;
    recent!: RecentChannels;
    readonly tmdb: Tmdb;
    readonly opensubtitles: OpenSubtitlesClient;
    /** Items already auto-searched this session. */
    private subtitleTried = new Set<string>();
    progress!: WatchProgress;
    seenEpisodes!: SeenEpisodes;
    reminders!: Reminders;
    recording!: RecordingController;
    health!: ChannelHealth;
    /** Settings › Channel health scan (dead channels), separate from auto-tune's ChannelHealth. */
    channelScan: ChannelHealthRunner;
    private tuneTimer: ReturnType<typeof setTimeout> | null = null;
    /** Bumped on each channel auto-tune tries, so a late answer about an earlier one is ignored. */
    private tuneTry = 0;
    private liveRetries = 0;
    private pictured = false;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private backups: BackupSearch | null = null;
    /** Bumped when a reconnect wait is cancelled by a channel change. */
    private reconnectGen = 0;
    /** Waits for the next reminder, its lead before it starts, then shows it over whatever is on screen (`@tuned/shared/reminders`). */
    private readonly reminderClock = new ReminderClock({
        box: () => this.reminders ?? null,
        lead: () => this.state.prefs.reminderLeadMin * 60_000,
        onDue: (due) => this.set({ due }),
        onError: (e) => log.warn("AppModel", "reminders", e),
    });
    /** Channels whose guide is being read, so a row scrolled past twice is asked for once. */
    private gridAsked = new Set<string>();
    /** Channels whose short EPG was asked for the Live TV list, same spirit as [gridAsked]. */
    private listAsked = new Set<string>();
    private linkGuideRead = false;
    /** Every playlist with its login; only the open one's channels and movies are kept. */
    private saved_playlists: SavedPlaylist[] = [];
    /** Bumped on each switch, so a download for the playlist left behind never lands on the next one. */
    private generation = 0;
    private readonly shared: KeyValueStore;
    private noticeTimer: ReturnType<typeof setTimeout> | null = null;
    /** Where Back from a movie's or show's page goes: the grid it was picked from, or Search. */
    private titleFrom: Route = "movies";
    /** Whether the saved movies and shows have been read yet (after the first screen, so Live TV comes first). */
    private libraryRead = false;
    /** Settings keys changed since the last backup run took its snapshot (skip restoring those). */
    private settingsChanged = new Set<string>();
    /** Stops the in-process refresh poll started after the first screen. */
    private stopForegroundRefresh: (() => void) | null = null;
    /** Skip-intro learning for the episode playing (Android's IntroSkip.Lesson). */
    private introLesson = new Lesson();
    private learnedIntro: Intro | null = null;
    /** Skip-recap learning for the episode playing (Android's RecapSkip.Lesson). */
    private recapLesson = new RecapLesson();
    private learnedRecap: Intro | null = null;
    /** How long this show's credits run, learned from going to the next episode by hand. */
    private learnedCredits: number | null = null;
    private skippingIntro = false;
    private skippingRecap = false;
    /** Android/core showKey for the episode playing (backup map key). */
    private introShowKey: string | null = null;
    readonly account: TunedAccount;
    readonly stream: OneStream;
    /** Audio and caption choices per profile and show, on the stick only; signing out clears them with the rest. */
    readonly trackMemory: PlaybackTrackMemory;
    readonly replay = new ReplayCaptions(() => this.services.player.tracks);
    private readonly stalker: StalkerLinks;
    /** Last live channel per playlist and profile; migrates Vega's old global `tuned:lastChannel`. */
    readonly lastChannels: LastChannels;
    /** In-session flip-back trail; distinct from lastChannels (start-on-last across launches). */
    readonly trail = new ChannelTrail();
    /** One auto-start attempt per app open, like Android's fresh ACTION_MAIN launch. */
    private didAutoStart = false;
    /** On-device sharded programme-title index for whole-guide Search (all channels, 7 days). */
    private guideIndex!: GuideIndex;
    private guideIndexPlaylist: string | null = null;
    private guideSearchSeq = 0;
    private searchGuideGeneration: number | null = null;
    private listeners = new Set<() => void>();

    constructor(readonly services: Services) {
        this.saved = storage(services.store);
        this.account = new TunedAccount({
            fetch: services.fetch,
            store: sharedStore(services.store),
            crypto: nobleCrypto(services.random),
            gunzip,
            device: { kind: "tv", build: "vega", name: services.deviceName },
            base: services.site ?? ACCOUNT_BASE,
            log: (tag, message) => log.info(tag, message),
        });
        this.stream = new OneStream(services.player);
        this.stalker = new StalkerLinks(
            services.fetch,
            () => {
                const login = this.state.login;
                return login?.kind === "stalker" ? { portal: login.portal, mac: login.mac } : null;
            },
            async (data) => sha256(data).buffer as ArrayBuffer,
        );
        const shared = sharedStore(services.store);
        this.lastChannels = new LastChannels(shared, { legacyKey: "lastChannel" });
        const metaCache = new MetadataCache({
            fetch: services.fetch,
            token: () => this.account.token(),
            base: services.site ?? ACCOUNT_BASE,
            log: (message) => log.info("MetaCache", message),
        });
        this.tmdb = new Tmdb(
            services.fetch,
            shared,
            services.tmdbKey ?? "",
            Date.now,
            services.language ?? "en-CA",
            services.mdblistKey ?? "",
            metaCache,
        );
        this.opensubtitles = new OpenSubtitlesClient({
            fetch: services.fetch,
            store: shared,
            apiKey: services.opensubtitlesKey ?? "",
            version: "vega",
            log: (tag, message) => log.info(tag, message),
        });
        this.shared = shared;
        this.trackMemory = new PlaybackTrackMemory(shared);
        this.channelScan = new ChannelHealthRunner(shared, services.fetch, {
            login: () => this.state.login,
            channels: () => this.state.lineup?.channels ?? [],
            categoryName: (id) => this.state.lineup?.categories.find((c) => c.id === id)?.name ?? "",
            playing: () => !!(this.state.channelId || this.state.vod) && this.state.route === "player",
            hidePlaceholders: () => this.state.prefs.hidePlaceholders !== false,
            hideDead: () => this.state.prefs.hideDeadChannels !== false,
            hideFailedOnPlay: () => this.state.prefs.hideFailedOnPlay !== false,
            resolveStalker: (url) => this.stalker.resolve(url),
        });
        const say = (tag: string, message: string) => log.info(tag, message);
        this.trackers = {
            trakt: new Trakt({ fetch: services.fetch, store: shared, clientId: services.traktId ?? "", log: say }),
            simkl: new Simkl({ fetch: services.fetch, store: shared, clientId: services.simklId ?? "", appVersion: "vega", log: say }),
        };
        this.guideSearchSeq++;
        this.guideIndexPlaylist = null;
        this.keepFor(FIRST);
        this.lockSession.subscribe(() => this.set({ locksOpen: this.lockSession.open }));
    }

    /**
     * Favourites and Continue watching are each playlist's own, under the Samsung app's keys for the same id, and with
     * profiles each profile's own; the account's first profile keeps the ones the stick had before profiles.
     */
    private keepFor(id: string): void {
        this.favourites = new Favourites(this.shared, this.profileKey(favouritesKey(id)));
        this.favourites.onChange(() => this.showFavourites());
        this.recent = new RecentChannels(this.shared, this.profileKey(recentKey(id)));
        this.recent.onChange((recent) => this.set({ recent }));
        this.progressStoreKey = this.profileKey(progressKey(id));
        this.progress = new WatchProgress(this.shared, this.progressStoreKey);
        this.progress.onChange((list) =>
            this.set({
                // Resume spots only; finished watched marks stay in progress but leave positions (Play from the start).
                positions: Object.fromEntries(
                    list.flatMap((w) => {
                        const at = this.progress.position(w.id);
                        return at > 0 ? [[w.id, at] as const] : [];
                    }),
                ),
                watching: this.progress.continueWatching(),
                watchedIds: this.progress.watchedIds(),
            }),
        );
        this.progressRead = null;
        this.seenEpisodes = new SeenEpisodes(this.shared, this.profileKey(seenKey(id)));
        this.seenEpisodes.onChange((seen) => this.set({ seen }));
        this.seenRead = null;
        this.reminders = new Reminders(this.shared, remindersKey(id));
        this.reminders.onChange((reminders) => this.set({ reminders }));
        if (this.guideIndexPlaylist !== id) {
            this.guideIndex = new GuideIndex(this.services.store, id);
            this.guideIndexPlaylist = id;
        }
        this.recording = new RecordingController({
            store: this.shared,
            playlistId: () => this.state.playlistId,
            premium: () => hasPremium(this.state.account),
            watching: () => !!(this.state.channelId || this.state.vod),
            stopPlayback: () => this.stopPlaying(),
            paddingMinutes: () => this.state.prefs.recordPaddingMin,
            onChange: () =>
                this.set({
                    scheduledRecordings: this.recording.scheduled,
                    recordings: this.recording.list,
                    recordingBusy: this.recording.busy,
                    notice: recordingNotice(this.recording.message),
                }),
        });
        void this.recording.bind(id);
        this.health = new ChannelHealth(this.shared, healthKey(id));
    }

    private profileKey(key: string): string {
        const id = this.state.profileId;
        return id && id !== this.state.profiles.profiles[0]?.id ? `${key}.${id}` : key;
    }

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    };

    getState = () => this.state;

    private set(patch: Partial<State>): void {
        const from = this.state.route;
        this.state = { ...this.state, ...patch };
        if (patch.route && patch.route !== from) this.landedOn(patch.route, from);
        for (const l of this.listeners) {
            try {
                l();
            } catch (error) {
                log.error("AppModel", "listener", error);
            }
        }
    }

    /** Opens the per-channel guide fix screen for [channel]. */
    openGuideFix(channel: Channel): void {
        this.set({ channelId: channel.id, route: "guide-fix" });
    }

    go(route: Route): void {
        this.set({ route });
    }

    /** Opening the app: the saved channels at once, then a refresh once the screen is up if they're old. */
    async boot(): Promise<void> {
        await this.adoptHeadlessCache();
        const [login, account] = await Promise.all([
            this.saved.loadLogin().catch(() => null),
            this.account.state().then(accountView, () => null),
        ]);
        rememberSecrets(login);
        if (account) await this.readProfiles();
        this.keepFor(this.state.playlistId);
        await this.readPlaylists(login);
        const playlistId = this.state.playlistId;
        const lineup = await this.saved.loadLineup(playlistId).catch(() => null);
        await Promise.all([this.loadKept(), this.loadPrefs(), this.readTrackers()]);
        if (!login) return this.set({ route: "signin", account });
        if (!lineup) {
            this.set({ login, account, route: "loading" });
            return this.firstDownload();
        }
        this.set({ login, lineup, account });
        await this.loadBrowseFilters();
        const last = await this.lastChannels.load(this.state.playlistId, this.state.profileId).catch(() => null);
        const start = resolveStartChannel(last, this.shownChannels()) ?? lineup.channels[0] ?? null;
        this.set({ channelId: start?.id ?? null, route: this.home() });
        launchSafely("boot.autostart", () => this.maybeStartLastChannel());
        launchSafely("boot.background", async () => {
            await this.services.quietStart?.();
            await this.readSavedLibrary();
            if (account) {
                await this.refreshProfiles();
                await this.runBackupSync();
            }
            const hours = this.state.prefs.playlistRefreshHours;
            if (isDue(lineup.savedAt, hours)) await this.refreshNow();
            else if (!this.state.library || isDue(this.state.library.savedAt, hours)) await this.refreshLibrary();
            if (account) await this.checkAccount();
            this.startPeriodicRefresh();
            if (this.services.quietStart) await this.loadSearchGuide();
        });
    }

    /**
     * Settings › Start on the last channel: once Who's watching is answered, open the player on the last visible
     * live channel (or the first when none is stored). One attempt per app open.
     */
    async maybeStartLastChannel(): Promise<boolean> {
        if (this.didAutoStart) return false;
        const waiting = this.state.profiles.profiles.length > 1 && !this.picked;
        if (!startsOnLastChannel({ startOnLastChannel: this.state.prefs.startOnLastChannel, waitingForProfile: waiting })) {
            return false;
        }
        // A locked channel never starts by itself: it waits for someone to pick it and type the PIN.
        const channels = this.visibleChannels().filter((c) => !this.refused(c));
        if (!channels.length) return false;
        this.didAutoStart = true;
        const saved = await this.lastChannels.load(this.state.playlistId, this.state.profileId).catch(() => null);
        const channel = resolveStartChannel(saved, channels);
        if (!channel) return false;
        await this.play(channel);
        return true;
    }

    /**
     * If Task Manager refreshed the cache while the UI was closed, take that newer copy into
     * AsyncStorage before the first screen reads it.
     */
    private async adoptHeadlessCache(): Promise<void> {
        const api = getPeriodicTasks();
        if (!api) return;
        try {
            const remote = storage(headlessStore(api));
            const [headlessLineup, localLineup] = await Promise.all([remote.loadLineup(), this.saved.loadLineup()]);
            if (headlessLineup && (!localLineup || headlessLineup.savedAt > localLineup.savedAt)) {
                await this.saved.saveLineup(headlessLineup);
            }
            const [headlessLibrary, localLibrary] = await Promise.all([remote.loadLibrary(), this.saved.loadLibrary()]);
            if (headlessLibrary && (!localLibrary || headlessLibrary.savedAt > localLibrary.savedAt)) {
                await this.saved.saveLibrary(headlessLibrary);
            }
        } catch (error) {
            log.warn("AppModel", "adopt headless cache", error);
        }
    }

    /** Foreground poll + OS Task Manager schedule (Amazon's supported background path on OS 2.0). */
    startPeriodicRefresh(): void {
        this.stopPeriodicRefresh();
        if (!this.state.login) return;
        this.stopForegroundRefresh = startForegroundRefresh({
            lineupSavedAt: () => this.state.lineup?.savedAt ?? null,
            playlistRefreshHours: () => this.state.prefs.playlistRefreshHours,
            refreshBusy: () => this.state.refresh.busy,
            refreshNow: () => this.refreshNow(),
        });
        launchSafely("refresh.schedule", () => syncOsRefreshSchedule(this.state.prefs.playlistRefreshHours));
    }

    stopPeriodicRefresh(): void {
        this.stopForegroundRefresh?.();
        this.stopForegroundRefresh = null;
    }

    /** Amazon media requirement: true while a VideoPlayer (or trailer WebView) may hold the decoder. */
    holdingMedia(): boolean {
        return this.state.route === "player" || this.state.route === "trailer";
    }

    /** Release the decoder and keep resume context (detail page / Live TV). */
    async releaseMediaForBackground(): Promise<void> {
        if (this.state.route === "trailer") {
            this.closeTrailer();
            return;
        }
        if (this.state.route === "player") await this.stopPlaying();
    }

    /** Favourites, Recent, Continue watching, seen episodes, reminders and channel health for the playlist and profile in use. */
    private loadKept(): Promise<unknown> {
        return Promise.all([
            this.favourites.load().catch(() => undefined),
            this.recent
                .load()
                .then(() => this.syncRecentFromAccount())
                .catch(() => undefined),
            this.readProgress(),
            this.readSeen(),
            this.readReminders(),
            this.health.load(),
            this.channelScan.boot(),
        ]);
    }

    /** Where opening the app lands: "Who's watching?" while there are profiles to pick from, else Settings › Open on. */
    private home(): Route {
        return this.state.profiles.profiles.length > 1 && !this.picked ? "profiles" : this.homeRoute();
    }

    /** Settings › Open on as a screen: For you unless changed, Where I left off the last of the four (home.md). */
    homeRoute(): Route {
        return openingTab(this.state.prefs.startTab, this.state.prefs.lastTab);
    }

    /**
     * Where Back from a browse screen goes: For you, or the tab Settings › Open on names when it is Live TV, Movies or
     * Shows. Null on that screen itself, where Back leaves the app as Amazon expects.
     */
    backRoute(): Route | null {
        const start = this.state.prefs.startTab;
        const home: Route =
            start === "LIVE" || start === "FAVOURITES" || start === "MOVIES" || start === "SHOWS" ? openingTab(start, "forYou") : "forYou";
        return this.state.route === home ? null : home;
    }

    // ---- For you (docs/decisions/home.md) ----

    private settledOnce: Promise<void> | null = null;
    /** Where stopping a channel returns: For you when a shelf started it, else Live TV. */
    private playerFrom: Route = "live";
    private forYouAsked = -1;

    /** QuietStart once per app open: For you's network and saved movies wait until the first screen is up. */
    private settled(): Promise<void> {
        this.settledOnce ??= (this.services.quietStart?.() ?? Promise.resolve()).catch(() => undefined);
        return this.settledOnce;
    }

    /** A Home tab opened: kept for Where I left off; For you, Movies and Shows read what they need from the stick. */
    private landedOn(route: Route, from: Route): void {
        if (route === "player") this.playerFrom = from === "forYou" ? "forYou" : "live";
        if (isHomeTab(route) && this.state.prefs.lastTab !== route) {
            const prefs = { ...this.state.prefs, lastTab: route };
            this.state = { ...this.state, prefs };
            this.shared.set(PREFS_KEY, JSON.stringify(prefs)).catch((e) => log.warn("AppModel", "save last tab", e));
        }
        if (route === "forYou") launchSafely("forYou", () => this.enterForYou());
        else if ((route === "movies" || route === "shows") && !this.state.library) {
            launchSafely("browse.library", () => this.readSavedLibrary());
        }
    }

    /** For you: events from what the stick has at once; saved movies and shows, then Trakt and TMDB, once settled. */
    private async enterForYou(): Promise<void> {
        this.buildEvents();
        await this.settled();
        await this.readSavedLibrary();
        if (this.state.route !== "forYou") return;
        this.heroDetails();
        if (this.forYouAsked === this.generation) return;
        this.forYouAsked = this.generation;
        const generation = this.generation;
        const network = { trakt: this.trackers.trakt as Trakt, tmdb: this.tmdb };
        if (!(await wantsNetwork(network))) return;
        const shelves = this.forYouShelves();
        const got = await networkShelves(
            network,
            {
                movies: this.shownTitles("movies"),
                shows: this.shownTitles("shows"),
                id: (x) => x.id,
                name: (x) => x.name,
                year: (x) => x.year,
            },
            {
                watching: shelves.continuing,
                favouriteMovies: shelves.favouriteMovies,
                favouriteShows: shelves.favouriteShows,
                isShow: (x) => x.kind === "show",
                knownId: async (x) => {
                    const cached = this.state.details[x.id];
                    if (cached?.tmdbId) return cached.tmdbId;
                    return this.tmdb.knownId(x.kind, x.name, x.year);
                },
            },
        );
        if (generation === this.generation) this.set({ forYouNet: got });
        this.heroDetails();
    }

    /** The hero's wide pictures and summaries from TMDB (the stick's cache first), without the title page's spinner. */
    private heroDetails(): void {
        if (!this.tmdb.enabled) return;
        for (const { item } of this.forYouShelves().hero) {
            if (item.id in this.state.details) continue;
            launchSafely("forYou.details", async () => {
                const details = await this.tmdb.details(item.kind, item.name, item.year).catch(() => null);
                if (!(item.id in this.state.details)) this.set({ details: { ...this.state.details, [item.id]: details } });
            });
        }
    }

    /** For you's hero and shelves, from what the stick has (Continue watching, favourites, events, popular). */
    forYouShelves(now = Date.now()): ForYouShelves {
        const movies = this.shownTitles("movies");
        const shows = this.shownTitles("shows");
        const byId = new Map<string, Title>([...movies, ...shows].map((x) => [x.id, x]));
        const seen = new Set<string>();
        const continuing = this.state.watching
            .flatMap((w) => byId.get(w.titleId) ?? [])
            .filter((x) => !seen.has(x.id) && !!seen.add(x.id))
            .slice(0, FOR_YOU_SHELF);
        const favs = [...this.state.favourites];
        const inFavs = (list: Title[]) => favouritesInOrder(list, favs).slice(0, FOR_YOU_SHELF);
        const rating = (x: Title) => this.state.details[x.id]?.rating ?? x.rating;
        const favouriteMovies = inFavs(movies);
        const favouriteShows = inFavs(shows);
        const popularMovies = popularTitles(movies, rating);
        const popularShows = popularTitles(shows, rating);
        const newForYou = newForYouShows(
            shows,
            (title) => {
                const deferred = this.state.library?.deferredEpisodes?.[title.id];
                if (deferred?.length) return deferred.map((e) => e.id);
                return (title.episodes ?? this.state.episodes[title.id] ?? []).map((e) => e.id);
            },
            (title) => showKey(title.name),
            this.state.seen,
        );
        return {
            hero: heroFor(
                { watching: continuing, favouriteMovies, favouriteShows, popularMovies, popularShows },
                (x) => x.id,
                (x) => !!x.poster,
            ),
            continuing,
            newForYou,
            events: this.state.events.filter((e) => e.stop > now).slice(0, FOR_YOU_SHELF),
            channels: favouritesInOrder(this.shownChannels(), favs).slice(0, FOR_YOU_SHELF),
            favouriteMovies,
            favouriteShows,
            popularMovies,
            popularShows,
            ...this.state.forYouNet,
        };
    }

    /** The playlists kept on the stick; a stick from before there could be several has just its one login. */
    private async readPlaylists(login: Login | null): Promise<void> {
        const [list, id] = await Promise.all([this.saved.loadPlaylists().catch(() => []), this.saved.loadPlaylistId().catch(() => null)]);
        this.saved_playlists = list.length ? list : login ? [{ id: FIRST, login }] : [];
        for (const p of this.saved_playlists) rememberSecrets(p.login);
        const open = id && this.saved_playlists.some((p) => p.id === id) ? id : (this.saved_playlists[0]?.id ?? FIRST);
        if (open !== this.state.playlistId) this.keepFor(open);
        this.showPlaylists(open);
    }

    private showPlaylists(playlistId: string): void {
        this.set({ playlists: this.saved_playlists.map((p) => ({ id: p.id, name: playlistName(p.login) })), playlistId });
    }

    /**
     * A login from the phone, the form or the account's backup: one already on the stick opens, a new one is added and
     * opens (with any others sent alongside added too), then its first download. The first ever is "current".
     */
    /** A local M3U already validated: copy into stick storage, then open it like any other login. */
    async usePlaylistFile(text: string, guideUrl = "", name = ""): Promise<void> {
        const storageId = await storePlaylistFile(this.services.store, text);
        await this.useLogin({
            kind: "file",
            storageId,
            guideUrl: guideUrl.trim() || undefined,
            name: name.trim() || undefined,
        });
    }

    async useLogin(login: Login, others: Login[] = []): Promise<void> {
        rememberSecrets(login);
        for (const o of others) rememberSecrets(o);
        const add = (l: Login): string => {
            const found = this.saved_playlists.find((p) => sameLogin(p.login, l));
            if (found) {
                found.login = l;
                return found.id;
            }
            const taken = new Set(this.saved_playlists.map((p) => p.id));
            let id = taken.has(FIRST) ? `p${Date.now().toString(36)}` : FIRST;
            for (let n = 2; taken.has(id); n++) id = `p${Date.now().toString(36)}${n}`;
            this.saved_playlists.push({ id, login: l });
            return id;
        };
        const id = add(login);
        // More than one playlist is Premium (premium.md); without it, only the one picked is kept.
        if (hasPremium(this.state.account)) for (const o of others) add(o);
        await this.saved.savePlaylists(this.saved_playlists);
        await this.open(id, login);
    }

    /** Settings › Playlists: another one on the stick. A saved catalogue opens at once; otherwise it downloads. */
    async switchPlaylist(id: string): Promise<void> {
        const target = this.saved_playlists.find((p) => p.id === id);
        if (!target || (id === this.state.playlistId && this.state.lineup)) return;
        await this.open(id, target.login);
    }

    private async open(id: string, login: Login): Promise<void> {
        const switching = id !== this.state.playlistId;
        await this.stream.stop();
        if (switching) {
            this.generation++;
            this.trail.clear();
            this.keepFor(id);
            this.libraryRead = false;
        }
        await this.saved.saveLogin(login);
        await this.saved.savePlaylistId(id);
        this.showPlaylists(id);
        await this.loadKept();
        this.gridAsked.clear();
        this.listAsked.clear();
        this.linkGuideRead = false;
        this.endTune();
        const [lineup, library] = await Promise.all([
            this.saved.loadLineup(id).catch(() => null),
            this.saved.loadLibrary(id).catch(() => null),
        ]);
        const last = await this.lastChannels.load(id, this.state.profileId).catch(() => null);
        const plan = playlistOpenPlan(!!lineup);
        await this.saved.touchCatalogue(id).catch((e) => log.warn("AppModel", "touch catalogue", e));
        const cleared = {
            grid: {},
            guideHits: [] as Extract<Found, { kind: "guide" }>[],
            guideFocus: null,
            gridLoad: { busy: false as const },
            searchGuideLoad: { busy: false as const },
            events: [],
            eventsLoad: { busy: false as const },
            due: null,
            login,
            episodes: {},
            guide: {},
            category: null,
            movieCategory: null,
            showCategory: null,
            movieLanguage: null,
            showLanguage: null,
            movieGenres: [],
            showGenres: [],
            genreMasks: {},
            genreProgress: null,
            title: null,
            vod: null,
            query: "",
            libraryLoad: { busy: false as const },
            adding: false,
        };
        if (plan.mode === "instant" && lineup) {
            this.libraryRead = !!library;
            const channelId = last && lineup.channels.some((c) => c.id === last) ? last : (lineup.channels[0]?.id ?? null);
            this.set({
                ...cleared,
                lineup,
                library,
                channelId,
                refresh: { busy: false },
                route: this.home(),
            });
            launchSafely("switch.refresh", async () => {
                await this.refreshNow();
                if (!this.state.library || isStale(this.state.library)) await this.refreshLibrary();
                this.warmGuideSearch();
            });
            return;
        }
        this.set({
            ...cleared,
            lineup: null,
            library: null,
            channelId: null,
            refresh: { busy: false },
            route: "loading",
        });
        await this.firstDownload();
    }

    /** Settings › Playlists › Add a playlist: the phone or the form, with Back to Settings. */
    startAdding(): void {
        this.set({ adding: true, route: "signin" });
    }

    cancelAdding(): void {
        this.set({ adding: false, route: this.state.login ? (this.state.lineup ? "settings" : "loading") : "signin" });
    }

    /** Takes a playlist off the stick (never the open one), with its favourites, Continue watching and catalogue. */
    async removePlaylist(id: string): Promise<void> {
        const gone = this.saved_playlists.find((p) => p.id === id);
        if (id === this.state.playlistId || !gone) return;
        this.saved_playlists = this.saved_playlists.filter((p) => p.id !== id);
        await this.saved.savePlaylists(this.saved_playlists);
        if (gone.login.kind === "file") {
            await removePlaylistFile(this.services.store, gone.login.storageId).catch((e) =>
                log.warn("AppModel", "remove playlist file", e),
            );
        }
        await Promise.all([
            this.shared.remove(favouritesKey(id)),
            this.shared.remove(progressKey(id)),
            this.shared.remove(accountSnapshotKey(progressKey(id))),
            this.saved.forgetCatalogue(id),
        ]).catch((e) => log.warn("AppModel", "remove playlist", e));
        this.showPlaylists(this.state.playlistId);
    }

    async firstDownload(): Promise<void> {
        const login = this.state.login;
        if (!login) return this.go("signin");
        const generation = this.generation;
        this.set({ loading: { progress: null, error: null } });
        try {
            const { library, ...lineup } = await downloadLineup(
                this.services.http,
                login,
                (progress) => {
                    if (generation === this.generation) this.set({ loading: { progress, error: null } });
                },
                Date.now,
                this.importHiding(),
                this.services.store,
            );
            if (generation !== this.generation) return;
            await this.saved.saveLineup(lineup, this.state.playlistId);
            if (library) await this.keepLibrary(library);
            this.libraryRead = true;
            this.set({
                lineup,
                route: this.home(),
                category: null,
                channelId: lineup.channels[0]?.id ?? null,
                loading: { progress: null, error: null },
            });
            this.warmGuideSearch();
            launchSafely("first.favourites", () => this.seedFavourites());
            if (login.kind === "xtream" || login.kind === "stalker" || login.kind === "media")
                launchSafely("first.library", () => this.refreshLibrary());
            if (this.state.account) launchSafely("first.backup", () => this.runBackupSync());
        } catch (error) {
            log.warn("AppModel", "first download", error);
            if (generation !== this.generation) return;
            // Prefer the account's shared catalogue when the provider fails (playlist.md › AccountChannels).
            if (this.state.account && (await this.fillFromAccountCatalogue(login, generation))) return;
            this.set({ loading: { progress: null, error: failureText(error) } });
        }
    }

    /**
     * Fills Live TV from the Tuned account's shared channel copy when the provider download failed. Shows progress,
     * then Live TV with a note; never opens a stream.
     */
    private async fillFromAccountCatalogue(login: Login, generation: number): Promise<boolean> {
        this.set({ loading: { progress: null, error: null } });
        try {
            const filled = await fillLineupFromAccount({
                account: this.account,
                fetch: this.services.fetch,
                crypto: nobleCrypto(this.services.random),
                gunzip,
                login,
                site: this.site,
                log: (tag, message) => log.info(tag, message),
            });
            // Direct account.channelList path when the shared helper needs the share id for this login.
            const viaAccount =
                filled ??
                (await (async () => {
                    if (login.kind === "file" || login.kind === "stalker" || login.kind === "media") return null;
                    const id = await shareIdForLogin(
                        nobleCrypto(this.services.random),
                        login.kind === "xtream"
                            ? { kind: "xtream", server: login.server, username: login.username, password: login.password }
                            : { kind: "link", url: login.playlistUrl },
                    );
                    const text = await this.account.channelList(id);
                    return text ? lineupFromChannelText(text, login) : null;
                })());
            if (generation !== this.generation || !viaAccount) return false;
            const { lineup, guide } = viaAccount;
            await this.saved.saveLineup(lineup);
            this.set({
                lineup,
                grid: guide,
                route: this.home(),
                category: null,
                channelId: lineup.channels[0]?.id ?? null,
                loading: { progress: null, error: null },
            });
            this.say({ on: true, name: "", text: t.fromAccountCopy });
            this.warmGuideSearch();
            launchSafely("first.favourites", () => this.seedFavourites());
            // Still try the real provider shortly after, as Android does.
            launchSafely("account.fill.retry", async () => {
                await new Promise((r) => setTimeout(r, 15_000));
                if (this.generation === generation) await this.refreshNow();
            });
            return true;
        } catch (error) {
            log.warn("AppModel", "account channels", error);
            return false;
        }
    }

    /** Settings › Refresh channels now, and the background refresh: progress while it runs, then how it ended. */
    async refreshNow(): Promise<void> {
        const login = this.state.login;
        if (!login || this.state.refresh.busy) return;
        const generation = this.generation;
        this.set({ refresh: { busy: true, progress: null, result: null } });
        try {
            const { library, ...lineup } = await downloadLineup(
                this.services.http,
                login,
                (progress) => {
                    if (generation === this.generation) this.set({ refresh: { busy: true, progress } });
                },
                Date.now,
                this.importHiding(),
                this.services.store,
            );
            if (generation !== this.generation) {
                this.set({ refresh: { busy: false } });
                return;
            }
            await this.saved.saveLineup(lineup, this.state.playlistId);
            if (library) await this.keepLibrary(library);
            this.set({ lineup });
            if (login.kind === "xtream" || login.kind === "stalker" || login.kind === "media") await this.refreshLibrary();
            if (this.state.account) {
                this.set({
                    refresh: { busy: true, progress: { step: 1, steps: 1, label: t.sharing }, result: null },
                    share: { busy: true, result: null },
                });
                // Live TV and Movies/Shows both go up after refresh, as Android SyncWorker does.
                const shared = await this.shareChannelsNow(false);
                const catalog = shared === "failed" ? "failed" : await this.shareCatalogNow(false);
                if (shared === "failed" || catalog === "failed") {
                    this.set({
                        refresh: { busy: false, result: { ok: false, text: t.shareFailed } },
                        share: { busy: false, result: { ok: false, text: t.shareFailed } },
                    });
                    return;
                }
                launchSafely("refresh.backup", () => this.runBackupSync());
            }
            if (generation !== this.generation) {
                this.set({ refresh: { busy: false } });
                return;
            }
            this.set({ refresh: { busy: false, result: { ok: true, text: t.refreshed } } });
        } catch (error) {
            log.warn("AppModel", "refresh", error);
            if (generation !== this.generation) {
                this.set({ refresh: { busy: false } });
                return;
            }
            this.set({ refresh: { busy: false, result: { ok: false, text: failureText(error) } } });
            return;
        }
    }

    /** Adult and 24/7 as Settings has them now. A kids profile still hides adult on screen without dropping those rows. */
    private importHiding(): Hiding {
        return { hideAdult: this.state.prefs.hideAdult, hide247: this.state.prefs.hide247 };
    }

    private async keepLibrary(library: Library): Promise<void> {
        const deferred = library.deferredEpisodes;
        const browse: Library = {
            movieCategories: library.movieCategories,
            showCategories: library.showCategories,
            movies: library.movies,
            shows: library.shows.map((show) => (show.episodes ? { ...show, episodes: undefined } : show)),
            savedAt: library.savedAt,
        };
        await this.saved.saveLibrary(browse, this.state.playlistId);
        if (deferred) await this.saved.saveDeferred(deferred, this.state.playlistId);
        this.set({
            library: browse,
            ...(deferred ? { episodes: {} } : {}),
            libraryLoad: { busy: false, result: { ok: true, text: t.refreshedLibrary } },
        });
        await this.seedFavourites();
        await this.syncProgressFromAccount();
    }

    private async readSavedLibrary(): Promise<void> {
        if (this.libraryRead) return;
        this.libraryRead = true;
        const library = await this.saved.loadLibrary(this.state.playlistId).catch(() => null);
        this.set({ library: this.state.library ?? library });
        await this.seedFavourites();
        await this.syncProgressFromAccount();
    }

    private progressRead: Promise<void> | null = null;
    private seenRead: Promise<void> | null = null;

    /** Where movies and episodes were left, read once (small, so it comes with the first screen). */
    private readProgress(): Promise<void> {
        this.progressRead ??= (async () => {
            const old = await this.saved.loadPositions().catch(() => ({}));
            await this.progress.load();
            if (this.profileKey("") !== "") return;
            // Positions kept before Continue Watching knew each one's title: a movie's id is its own title.
            await this.progress.adopt(old, (id) => (id.startsWith("m") ? id : null)).catch((e) => log.warn("AppModel", "adopt", e));
        })();
        return this.progressRead;
    }

    /** Seen episodes for new-episode badges, read once with Continue watching. */
    private readSeen(): Promise<void> {
        this.seenRead ??= (async () => {
            await this.seenEpisodes.load();
            await this.syncSeenFromAccount();
        })();
        return this.seenRead;
    }

    private async loadPrefs(): Promise<void> {
        try {
            const raw = await this.shared.get(PREFS_KEY);
            const saved = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
            const { recordPaddingMin, reminderLeadMin, guideDays } = smallSettings(saved);
            this.set({
                prefs: {
                    hideAdult: typeof saved.hideAdult === "boolean" ? saved.hideAdult : DEFAULT_PREFS.hideAdult,
                    hide247: typeof saved.hide247 === "boolean" ? saved.hide247 : DEFAULT_PREFS.hide247,
                    sortMovies: isSortOrder(saved.sortMovies) ? saved.sortMovies : DEFAULT_PREFS.sortMovies,
                    sortShows: isSortOrder(saved.sortShows) ? saved.sortShows : DEFAULT_PREFS.sortShows,
                    liveGrid: typeof saved.liveGrid === "boolean" ? saved.liveGrid : DEFAULT_PREFS.liveGrid,
                    tuneWaitS: TUNE_WAITS.includes(saved.tuneWaitS as never) ? (saved.tuneWaitS as number) : DEFAULT_PREFS.tuneWaitS,
                    autoReconnect: saved.autoReconnect !== false,
                    backupCopies: saved.backupCopies !== false,
                    channelNumbers: typeof saved.channelNumbers === "boolean" ? saved.channelNumbers : DEFAULT_PREFS.channelNumbers,
                    startOnLastChannel:
                        typeof saved.startOnLastChannel === "boolean" ? saved.startOnLastChannel : DEFAULT_PREFS.startOnLastChannel,
                    startTab: isStartTab(saved.startTab) ? saved.startTab : DEFAULT_PREFS.startTab,
                    lastTab: isHomeTab(saved.lastTab) ? saved.lastTab : DEFAULT_PREFS.lastTab,
                    captionLanguage: typeof saved.captionLanguage === "string" ? saved.captionLanguage : DEFAULT_PREFS.captionLanguage,
                    autoSubtitles: saved.autoSubtitles !== false,
                    playlistRefreshHours: isRefreshHours(saved.playlistRefreshHours)
                        ? saved.playlistRefreshHours
                        : DEFAULT_PREFS.playlistRefreshHours,
                    skipIntroMs: isSkipIntroMs(saved.skipIntroMs) ? saved.skipIntroMs : DEFAULT_PREFS.skipIntroMs,
                    skipRecapMs: isSkipRecapMs(saved.skipRecapMs) ? saved.skipRecapMs : DEFAULT_PREFS.skipRecapMs,
                    skipCreditsMs: isSkipCreditsMs(saved.skipCreditsMs) ? saved.skipCreditsMs : DEFAULT_PREFS.skipCreditsMs,
                    autoPlayNext: saved.autoPlayNext !== false,
                    pinnedGroups: typeof saved.pinnedGroups === "string" ? saved.pinnedGroups : DEFAULT_PREFS.pinnedGroups,
                    orderedGroups: typeof saved.orderedGroups === "string" ? saved.orderedGroups : DEFAULT_PREFS.orderedGroups,
                    hiddenGroups: Array.isArray(saved.hiddenGroups)
                        ? saved.hiddenGroups.filter((k): k is string => typeof k === "string" && k.startsWith("g:"))
                        : DEFAULT_PREFS.hiddenGroups,
                    locks: Array.isArray(saved.locks)
                        ? saved.locks.filter((k): k is string => typeof k === "string" && isLockKey(k))
                        : DEFAULT_PREFS.locks,
                    hiddenRegions: hiddenRegionsFrom(saved.hiddenRegions),
                    guideOffsetMinutes: isOffset(saved.guideOffsetMinutes) ? saved.guideOffsetMinutes : DEFAULT_PREFS.guideOffsetMinutes,
                    accent: isAccent(saved.accent) ? saved.accent : DEFAULT_PREFS.accent,
                    pureBlack: saved.pureBlack === true,
                    ...(() => {
                        const cal = normalizeCalibration({
                            offsetX: typeof saved.tvOffsetX === "number" ? saved.tvOffsetX : DEFAULT_PREFS.tvOffsetX,
                            offsetY: typeof saved.tvOffsetY === "number" ? saved.tvOffsetY : DEFAULT_PREFS.tvOffsetY,
                            zoom: typeof saved.tvZoom === "number" ? saved.tvZoom : DEFAULT_PREFS.tvZoom,
                        });
                        return { tvOffsetX: cal.offsetX, tvOffsetY: cal.offsetY, tvZoom: cal.zoom };
                    })(),
                    hideDeadChannels: saved.hideDeadChannels !== false,
                    hideFailedOnPlay: saved.hideFailedOnPlay !== false,
                    hidePlaceholders: saved.hidePlaceholders !== false,
                    ...playerPrefs(saved),
                    recordPaddingMin,
                    reminderLeadMin,
                    guideDays,
                },
            });
        } catch (error) {
            log.warn("AppModel", "settings", error);
        }
        const captions = await loadCaptionPrefs(this.shared).catch((e) => void log.warn("AppModel", "captions", e));
        this.set({ captions: captions ?? DEFAULT_CAPTION_PREFS });
        try {
            const rawFixes = await this.shared.get(GUIDE_FIXES_KEY);
            const kept = rawFixes ? (JSON.parse(rawFixes) as GuideFixMap) : null;
            if (kept && typeof kept === "object") this.set({ guideFixes: kept });
        } catch (error) {
            log.warn("AppModel", "guide fixes", error);
        }
        await this.readOpensubtitlesUser();
    }

    // ---- Captions, remembered tracks and replay with captions (docs/decisions/vega.md#captions) ----

    /** Settings › Captions: on screen at once, then kept. */
    async setCaptions(captions: CaptionPrefs): Promise<void> {
        const before = this.state.captions;
        const language = captions.captions.language;
        const prefs = language === before.captions.language ? this.state.prefs : { ...this.state.prefs, captionLanguage: language };
        const savePrefs = prefs !== this.state.prefs;
        this.set({ captions, prefs });
        for (const key of changedCaptionKeys(captions, before)) this.settingsChanged.add(key);
        if (!captions.captions.replay) this.replay.cancel();
        await Promise.all([
            saveCaptionPrefs(this.shared, captions).catch((e) => log.warn("AppModel", "save captions", e)),
            savePrefs
                ? this.shared.set(PREFS_KEY, JSON.stringify(prefs)).catch((e) => log.warn("AppModel", "save settings", e))
                : undefined,
        ]);
    }

    private trackScope() {
        return trackScope(this.state.profileId, this.state.playlistId, this.state.vod);
    }

    /**
     * An audio or caption track the person picked in the player: kept for the show's next episodes. Null is Auto for
     * audio and Off for captions. A pick ends a replay with captions.
     */
    async rememberTrack(kind: "audio" | "text", chosen: OfferedTrack | null): Promise<void> {
        if (kind === "text") this.replay.cancel();
        await rememberTrack(this.trackMemory, this.trackScope(), kind === "audio" ? TRACK_TYPE_AUDIO : TRACK_TYPE_TEXT, chosen).catch((e) =>
            log.warn("AppModel", "remember track", e),
        );
    }

    /** Once the stream lists its tracks: the show's remembered ones, else Settings' languages. */
    async restoreTracks(): Promise<void> {
        const tracks = this.services.player.tracks;
        if (!tracks) return;
        await restoreTracks(this.trackMemory, this.trackScope(), tracks, this.state.captions).catch((e) =>
            log.warn("AppModel", "restore tracks", e),
        );
    }

    /** Skip back in a movie or episode, from `at` seconds: captions for the replay when Settings asks for them. */
    skipBackCaptions(at: number, length: number): boolean {
        const vod = this.state.vod;
        if (!vod) return false;
        const captions = this.state.captions.captions;
        return this.replay.skipBack({
            allowed: captions.replay,
            itemId: vod.id,
            positionMs: Math.round(at * 1000),
            seekable: length > 0,
            language: captions.language,
        });
    }

    /** A few times a second while a movie or episode plays: a replay ends once it's back where it started. */
    tickCaptions(at: number): void {
        const vod = this.state.vod;
        this.replay.tick({
            allowed: !!vod && this.state.captions.captions.replay,
            itemId: vod?.id ?? "",
            positionMs: Math.round(at * 1000),
        });
    }

    /** Settings › Content and the tabs' Sort: on screen at once, then kept. */
    async setPrefs(patch: Partial<Prefs>): Promise<void> {
        const before = this.state.prefs;
        let prefs = { ...before, ...patch };
        if ("tvOffsetX" in patch || "tvOffsetY" in patch || "tvZoom" in patch) {
            const cal = normalizeCalibration({ offsetX: prefs.tvOffsetX, offsetY: prefs.tvOffsetY, zoom: prefs.tvZoom });
            prefs = { ...prefs, tvOffsetX: cal.offsetX, tvOffsetY: cal.offsetY, tvZoom: cal.zoom };
        }
        if ("accent" in patch && !isAccent(prefs.accent)) prefs = { ...prefs, accent: "VIOLET" };
        const category = (kind: "movies" | "shows") => (kind === "movies" ? this.state.movieCategory : this.state.showCategory);
        const captions = this.state.captions;
        const nextCaptions =
            patch.captionLanguage === undefined
                ? captions
                : { ...captions, captions: { ...captions.captions, language: patch.captionLanguage } };
        this.set({ prefs, captions: nextCaptions });
        // Track Android backup keys so a sync that started before this tap doesn't put the old value back.
        for (const key of changedSettingKeys(patch as Record<string, unknown>)) this.settingsChanged.add(key);
        if (prefs.guideOffsetMinutes !== before.guideOffsetMinutes) {
            this.set({ grid: this.withGuideFixes(this.state.grid) });
        }
        // Overscan stays on this stick (each TV crops differently); not tracked for backup join.
        // A category that just got hidden can't stay picked.
        if (this.state.category && !this.shownCategories("live").some((c) => c.id === this.state.category)) this.set({ category: null });
        for (const kind of ["movies", "shows"] as const) {
            const id = category(kind);
            if (id && id !== FAVOURITES && id !== CONTINUE && !this.shownCategories(kind).some((c) => c.id === id)) {
                this.pickBrowseCategory(kind, null);
            }
        }
        await Promise.all([
            this.shared.set(PREFS_KEY, JSON.stringify(prefs)).catch((e) => log.warn("AppModel", "save settings", e)),
            nextCaptions !== captions
                ? saveCaptionPrefs(this.shared, nextCaptions).catch((e) => log.warn("AppModel", "save captions", e))
                : undefined,
        ]);
        if ("hideDeadChannels" in patch) void this.channelScan.refreshDead().then(() => this.set({}));
        // An M3U import left hidden rows out. Turning a filter off refreshes so they can load.
        const reveal = (before.hideAdult && !prefs.hideAdult) || (before.hide247 && !prefs.hide247);
        const kind = this.state.login?.kind;
        if (reveal && (kind === "link" || kind === "file")) void this.refreshNow();
        // Backup sync runs on open, Check again and Back up now — not on every prefs tap (Android batches it).
        if (before.playlistRefreshHours !== prefs.playlistRefreshHours) {
            this.startPeriodicRefresh();
        }
        if (before.reminderLeadMin !== prefs.reminderLeadMin && this.reminders) {
            this.reminderClock.restart();
        }
    }

    /** Settings › Refresh every: step through Android's hour choices (including Off). */
    async cycleRefreshHours(): Promise<void> {
        await this.setPrefs({ playlistRefreshHours: nextRefreshHours(this.state.prefs.playlistRefreshHours) });
    }

    /** The tab's Sort button: the next order (Playlist order, Recently added, Newest, Top rated, A to Z). */
    async nextSort(kind: "movies" | "shows"): Promise<void> {
        const key = kind === "movies" ? "sortMovies" : "sortShows";
        await this.setPrefs({ [key]: nextSort(this.state.prefs[key]) });
    }

    /** A tab's categories without the hidden ones (adult, 24/7, and person-hidden groups); pinned first. */
    shownCategories(kind: "live" | "movies" | "shows"): Category[] {
        const list =
            kind === "live"
                ? (this.state.lineup?.categories ?? [])
                : kind === "movies"
                  ? (this.state.library?.movieCategories ?? [])
                  : (this.state.library?.showCategories ?? []);
        const shown = visible(
            list,
            this.kids() ? { ...this.state.prefs, hideAdult: true } : this.state.prefs,
            (c) => c.name,
            () => "",
        );
        const kindCode = kind === "live" ? KIND.live : kind === "movies" ? KIND.movie : KIND.series;
        const visibleGroups = withoutHiddenGroups(shown, kindCode, this.state.prefs.hiddenGroups, (c) => c.name);
        const ordered = orderWithPins(
            visibleGroups,
            this.state.prefs.orderedGroups,
            this.state.prefs.pinnedGroups,
            kindCode,
            (c) => c.name,
        );
        if (!this.kids()) return ordered;
        // On a kids profile, only the categories something it may watch is in.
        const items = kind === "live" ? this.shownChannels() : this.shownTitles(kind);
        const used = new Set(items.map((x) => x.categoryId));
        return ordered.filter((c) => used.has(c.id));
    }

    /** Channels, movies or shows without the hidden ones, by their category's name or their own. */
    private shown<T extends { name: string; categoryId: string }>(
        items: readonly T[],
        categories: readonly Category[],
        live: boolean,
    ): T[] {
        const names = new Map(categories.map((c) => [c.id, c.name]));
        const kids = this.kids();
        const out = visible(
            items,
            kids ? { ...this.state.prefs, hideAdult: true } : this.state.prefs,
            (x) => x.name,
            (x) => names.get(x.categoryId) ?? "",
        );
        // Settings › Countries and languages, with EN following the English-speaking countries (playlist.md › Languages).
        const hiddenRegions = this.hiddenRegions();
        const placed = hiddenRegions.size
            ? out.filter((x) => !hiddenRegions.has(regionKey(regionTag(x.name, names.get(x.categoryId) ?? ""))))
            : out;
        // A kids profile sees kids and family only (`KidsContent`), as on Android.
        const allowed = kids ? placed.filter((x) => isKids(names.get(x.categoryId) ?? "", x.name, live)) : placed;
        // Channels renamed or given a logo on the phone or website show that way here too (lists.md).
        const edits = this.state.lists.edits;
        if (!live || !Object.keys(edits).length) return allowed;
        return allowed.map((x) => {
            const c = x as unknown as Channel;
            const edit = edits[hexToId(androidIdHex("live", c.url, c.name))];
            if (!edit) return x;
            return { ...c, name: edit.name ?? c.name, logo: edit.logo ?? c.logo, was: c.name } as unknown as T;
        });
    }

    /** Whether the profile in use is a kids one. */
    kids(): boolean {
        return this.currentProfile()?.kids === true;
    }

    /** Every channel that isn't hidden. */
    shownChannels(): Channel[] {
        const lineup = this.state.lineup;
        if (!lineup) return [];
        const base = this.shownMemo("live", lineup.channels, lineup.categories);
        const names = new Map(lineup.categories.map((c) => [c.id, c.name]));
        return filterDeadChannels(base, names, this.channelScan.dead, this.state.prefs.hidePlaceholders !== false);
    }

    /** Every movie or show that isn't hidden, in the playlist's order. */
    shownTitles(kind: "movies" | "shows"): Title[] {
        const library = this.state.library;
        if (!library) return [];
        return kind === "movies"
            ? this.shownMemo("movies", library.movies, library.movieCategories)
            : this.shownMemo("shows", library.shows, library.showCategories);
    }

    private memo = new Map<
        string,
        { items: readonly unknown[]; prefs: Prefs; kids: boolean; edits: unknown; regions: ReadonlySet<string>; out: unknown[] }
    >();

    private regionsMemo: {
        lineup: unknown;
        library: unknown;
        hidden: readonly string[];
        counts: Map<string, number>;
        set: ReadonlySet<string>;
    } | null = null;

    /** How many channels, movies and shows each country, language or `none` has, for Settings › Countries and languages. */
    regionCounts(): Map<string, number> {
        return this.regionsState().counts;
    }

    /** The tags the lists hide: Settings' choice with EN following the English-speaking countries the playlist has. */
    private hiddenRegions(): ReadonlySet<string> {
        return this.regionsState().set;
    }

    private regionsState(): { counts: Map<string, number>; set: ReadonlySet<string> } {
        const { lineup, library } = this.state;
        const hidden = this.state.prefs.hiddenRegions;
        const hit = this.regionsMemo;
        if (hit && hit.lineup === lineup && hit.library === library && hit.hidden === hidden) return hit;
        const counts =
            hit && hit.lineup === lineup && hit.library === library ? hit.counts : this.countRegions(lineup ?? null, library ?? null);
        const set = hiddenRegionSet(hidden, counts.keys());
        this.regionsMemo = { lineup, library, hidden, counts, set };
        return this.regionsMemo;
    }

    private countRegions(lineup: Lineup | null, library: Library | null): Map<string, number> {
        const rows: { name: string; group: string }[] = [];
        const add = (items: readonly { name: string; categoryId: string }[], categories: readonly Category[]) => {
            const names = new Map(categories.map((c) => [c.id, c.name]));
            for (const x of items) rows.push({ name: x.name, group: names.get(x.categoryId) ?? "" });
        };
        if (lineup) add(lineup.channels, lineup.categories);
        if (library) {
            add(library.movies, library.movieCategories);
            add(library.shows, library.showCategories);
        }
        return regionCounts(rows, (r) => regionTag(r.name, r.group));
    }

    /** Filtering a big list once per change of list or setting, not on every screen draw. */
    private shownMemo<T extends { name: string; categoryId: string }>(
        key: string,
        items: readonly T[],
        categories: readonly Category[],
    ): T[] {
        const hit = this.memo.get(key);
        if (
            hit &&
            hit.items === items &&
            hit.prefs.hideAdult === this.state.prefs.hideAdult &&
            hit.prefs.hide247 === this.state.prefs.hide247 &&
            hit.kids === this.kids() &&
            hit.edits === this.state.lists.edits &&
            hit.regions === this.hiddenRegions()
        ) {
            return hit.out as T[];
        }
        const out = this.shown(items, categories, key === "live");
        this.memo.set(key, {
            items,
            prefs: this.state.prefs,
            kids: this.kids(),
            edits: this.state.lists.edits,
            regions: this.hiddenRegions(),
            out,
        });
        return out;
    }

    /**
     * Continue watching › Edit: takes a movie or show out of the row (its unfinished entries; finished ones keep their
     * check) and out of the account's history, so the phone drops it too, as Android's ContinueEdits.remove does.
     */
    async removeFromContinue(titleId: string): Promise<void> {
        await this.dropFromContinue((progress) => progress.clearContinue((id) => id === titleId));
    }

    /** Continue watching › Clear all for the Movies or Shows tab, as Android's Clear all does for its tab. */
    async clearContinue(kind: "movies" | "shows"): Promise<void> {
        // Only movies and episodes keep progress, so whatever isn't a film is a show's.
        const movies = new Set((this.state.library?.movies ?? []).map((m) => m.id));
        const movie = kind === "movies";
        await this.dropFromContinue((progress) => progress.clearContinue((titleId) => movies.has(titleId) === movie));
    }

    private async dropFromContinue(drop: (progress: WatchProgress) => Promise<Watched[]>): Promise<void> {
        const gone = await drop(this.progress).catch((e) => {
            log.warn("AppModel", "continue edit", e);
            return [] as Watched[];
        });
        const profile = this.state.account ? this.currentProfile() : null;
        if (!gone.length || !profile) return;
        const itemIds = gone.flatMap((w) => {
            const id = this.vodAndroidId({ id: w.id, titleId: w.titleId, title: "", url: "" });
            return id ? [id] : [];
        });
        if (!itemIds.length) return;
        const change: ListChange = { op: "continue_remove", profileId: profile.id, itemIds };
        this.set({ continueSave: { busy: true, problem: null } });
        const run = this.changes.then(async () => {
            let problem: ListProblem | null = null;
            try {
                const done = await changeBackup(this.account, change, { random: (b) => (b.set(this.services.random(b.length)), b) });
                if ("text" in done) {
                    this.accountHistory = historyFromBackup(done.text);
                    await this.shared.set(HISTORY_KEY, JSON.stringify(this.accountHistory)).catch(() => undefined);
                } else problem = done.problem;
            } catch (error) {
                log.warn("AppModel", "push continue edit", error);
                problem = "offline";
            }
            this.set({ continueSave: { busy: false, problem } });
        });
        this.changes = run.catch(() => null);
        await run.catch(() => null);
    }

    /** Continue Watching for a tab: its titles, newest watched first. */
    continueTitles(kind: "movies" | "shows"): Title[] {
        const byId = new Map(this.shownTitles(kind).map((x) => [x.id, x]));
        const rows = this.state.watching.flatMap((w) => byId.get(w.titleId) ?? []);
        // One card per title so quality copies don't each take a slot (playlist.md › Unified library).
        return firstOfEachTitle(
            rows,
            (t) => t.name,
            (t) => t.year,
        );
    }

    /** Order index within the open library, for picking the sharpest quality card. */
    private titleOrder(kind: "movies" | "shows"): Map<string, number> {
        const list = kind === "movies" ? (this.state.library?.movies ?? []) : (this.state.library?.shows ?? []);
        return new Map(list.map((t, i) => [t.id, i]));
    }

    /**
     * Movies and shows: an Xtream server's in four steps of their own, a link's with its channels (the same file).
     * Progress while it runs, then how it ended; the saved ones stay on screen if it fails.
     */
    async refreshLibrary(): Promise<void> {
        const login = this.state.login;
        if (!login || this.state.libraryLoad.busy) return;
        if (login.kind !== "xtream" && login.kind !== "stalker" && login.kind !== "media") return this.refreshNow();
        const generation = this.generation;
        this.set({ libraryLoad: { busy: true, progress: null, result: null } });
        try {
            const library = await downloadLibrary(this.services.http, login, (progress) => {
                if (generation === this.generation) this.set({ libraryLoad: { busy: true, progress } });
            });
            if (generation !== this.generation) return;
            await this.keepLibrary(library);
        } catch (error) {
            log.warn("AppModel", "library", error);
            if (generation !== this.generation) return;
            this.set({ libraryLoad: { busy: false, result: { ok: false, text: failureText(error) } } });
        }
    }

    /** Movies or Shows on the remote: what the stick saved at once, and a download only when it has none. */
    async openBrowse(kind: "movies" | "shows"): Promise<void> {
        this.go(kind);
        await this.readSavedLibrary();
        if (!this.state.library && !this.state.libraryLoad.busy && !this.state.refresh.busy) await this.refreshLibrary();
    }

    pickBrowseCategory(kind: "movies" | "shows", id: string | null): void {
        this.set(kind === "movies" ? { movieCategory: id } : { showCategory: id });
    }

    /** Movies/Shows language chip; sticky per profile like Live's language place. */
    setTitleLanguage(kind: "movies" | "shows", language: TitleLanguage | null): void {
        this.set(kind === "movies" ? { movieLanguage: language } : { showLanguage: language });
        void this.persistBrowseFilters();
    }

    titleLanguage(kind: "movies" | "shows"): TitleLanguage | null {
        return kind === "movies" ? this.state.movieLanguage : this.state.showLanguage;
    }

    /** Movies/Shows Genres chip; sticky per profile (device-only). */
    setTitleGenres(kind: "movies" | "shows", genres: TitleGenre[]): void {
        this.set(kind === "movies" ? { movieGenres: genres } : { showGenres: genres });
        void this.persistBrowseFilters();
        if (genres.length) void this.fillGenreMasks(kind);
        else this.set({ genreProgress: null });
    }

    titleGenres(kind: "movies" | "shows"): TitleGenre[] {
        return kind === "movies" ? this.state.movieGenres : this.state.showGenres;
    }

    /** Look up TMDB genres for titles still missing a mask while a Genres chip is active. */
    async fillGenreMasks(kind: "movies" | "shows"): Promise<void> {
        if (!this.tmdb.enabled) return;
        const genres = this.titleGenres(kind);
        if (!genres.length) {
            this.set({ genreProgress: null });
            return;
        }
        const titles = this.shownTitles(kind).filter((t) => !(t.id in this.state.genreMasks));
        if (!titles.length) {
            this.set({ genreProgress: null });
            return;
        }
        const generation = this.generation;
        let done = 0;
        this.set({ genreProgress: { done: 0, total: titles.length } });
        const AT_ONCE = 4;
        for (let i = 0; i < titles.length; i += AT_ONCE) {
            if (generation !== this.generation || !this.titleGenres(kind).length) break;
            const batch = titles.slice(i, i + AT_ONCE);
            await Promise.all(
                batch.map(async (title) => {
                    try {
                        const details = await this.tmdb.details(title.kind, title.name, title.year).catch(() => null);
                        if (generation !== this.generation) return;
                        const mask = details ? genreMaskFromMeta(details.genreIds, details.genres) : 0;
                        const nextDetails =
                            details && !(title.id in this.state.details)
                                ? { ...this.state.details, [title.id]: details }
                                : this.state.details;
                        this.set({
                            details: nextDetails,
                            genreMasks: { ...this.state.genreMasks, [title.id]: mask },
                        });
                    } catch (error) {
                        log.warn("AppModel", "genre mask", error);
                        if (generation === this.generation) {
                            this.set({ genreMasks: { ...this.state.genreMasks, [title.id]: 0 } });
                        }
                    } finally {
                        done++;
                        if (generation === this.generation) this.set({ genreProgress: { done, total: titles.length } });
                    }
                }),
            );
        }
        if (generation === this.generation) this.set({ genreProgress: null });
    }

    /** Languages among the titles still on for [kind], for the language chip (hidden when only one). */
    titleLanguages(kind: "movies" | "shows"): TitleLanguage[] {
        const library = this.state.library;
        if (!library) return [];
        const categories = kind === "movies" ? library.movieCategories : library.showCategories;
        const names = new Map(categories.map((c) => [c.id, c.name]));
        const regions = [
            ...new Set(
                this.shownTitles(kind)
                    .map((t) => regionTag(t.name, names.get(t.categoryId) ?? ""))
                    .filter((r): r is string => !!r),
            ),
        ];
        return groupLanguages(regions).map((g) => ({ kind: "language" as const, code: g.code, tags: g.tags }));
    }

    /** What a tab's grid shows: the picked category, sorted as the tab's Sort says (Continue Watching stays newest first). */
    visibleTitles(kind: "movies" | "shows"): Title[] {
        const category = kind === "movies" ? this.state.movieCategory : this.state.showCategory;
        if (category === CONTINUE) return this.continueTitles(kind);
        const all = this.shownTitles(kind);
        const language = this.titleLanguage(kind);
        const library = this.state.library;
        const categories = library ? (kind === "movies" ? library.movieCategories : library.showCategories) : [];
        const names = new Map(categories.map((c) => [c.id, c.name]));
        const byLanguage = language
            ? all.filter((t) => matchesTitleLanguage(regionTag(t.name, names.get(t.categoryId) ?? ""), language))
            : all;
        const selectedMask = genreMaskOf(this.titleGenres(kind));
        const byGenre =
            selectedMask === 0 ? byLanguage : byLanguage.filter((t) => matchesTitleGenres(this.state.genreMasks[t.id] ?? 0, selectedMask));
        const list = category?.startsWith(LIST) ? this.myLists().find((l) => LIST + l.id === category) : null;
        if (list) return this.inList(list, byGenre);
        const picked =
            category === FAVOURITES
                ? byGenre.filter((t) => this.state.favourites.has(t.id))
                : category
                  ? byGenre.filter((t) => t.categoryId === category)
                  : byGenre;
        const order = kind === "movies" ? this.state.prefs.sortMovies : this.state.prefs.sortShows;
        // Top rated uses the rating the poster shows: TMDB's once read, else the provider's.
        const sorted = sortItems(picked, order, (t) => this.state.details[t.id]?.rating);
        // Favourites and own lists keep a starred quality sibling; All / provider groups collapse to one card.
        if (category === FAVOURITES || category?.startsWith(LIST)) return sorted;
        const orderOf = this.titleOrder(kind);
        const hidden = hiddenSiblingIds(
            all,
            (t) => t.name,
            (t) => t.year,
            (t) => orderOf.get(t.id) ?? 0,
            (t) => t.id,
        );
        return withoutHiddenCopies(sorted, hidden, (t) => t.id, this.state.favourites);
    }

    /** Stars or unstars a channel, movie or show, and says which for a few seconds. */
    async toggleFavourite(id: string, name: string): Promise<void> {
        const profile = this.currentProfile();
        const android = profile && this.state.account ? this.favouriteAndroidIdOf(id) : null;
        if (!profile || !android) {
            const on = await this.favourites.toggle(id);
            return this.say({ on, name });
        }
        // Favourites are the account's: the screen changes at once, and goes back with a note if it didn't stick.
        const on = !this.state.favourites.has(id);
        const before = this.accountFavs;
        this.accountFavs = on ? (before.includes(id) ? before : [...before, id]) : before.filter((x) => x !== id);
        this.showFavourites(false);
        this.say({ on, name });
        const failed = await this.changeAccount("favourite", { op: "favourite", profileId: profile.id, itemId: android, on });
        if (!failed) return;
        this.accountFavs = before;
        this.showFavourites(false);
        this.say({ on: !on, name, text: t.listProblem[failed] });
    }

    /** A short line the screens show and take away themselves. */
    private say(notice: NonNullable<State["notice"]>): void {
        if (this.noticeTimer) clearTimeout(this.noticeTimer);
        this.set({ notice });
        this.noticeTimer = setTimeout(() => this.set({ notice: null }), 3000);
    }

    /** Search reads the saved movies and shows too, so it finds them before Movies has been opened. */
    async openSearch(): Promise<void> {
        this.go("search");
        await this.readSavedLibrary();
        void this.loadSearchGuide();
    }

    /** Search across channels, movies and shows, channels first, as Android's search lists them. */
    setQuery(query: string): void {
        const seq = ++this.guideSearchSeq;
        if (!query.trim()) {
            this.set({ query, guideHits: [] });
            return;
        }
        const cached = this.searchGuideIndexSync(query);
        if (cached !== null) {
            this.set({ query, guideHits: cached });
            return;
        }
        this.set({ query });
        launchSafely("search.guide", () => this.refreshGuideHits(seq));
    }

    /** Best visible channel for each guide key (favourite first, then lowest playlist number). */
    private guideChannelMap(): Map<string, { channel: Channel; fav: boolean }> {
        const best = new Map<string, { channel: Channel; fav: boolean }>();
        for (const channel of this.shownChannels()) {
            const key = guideKey(channel.guideId ?? channel.id);
            const fav = this.state.favourites.has(channel.id);
            const prev = best.get(key);
            if (!prev || (fav && !prev.fav) || (fav === prev.fav && channel.number < prev.channel.number)) {
                best.set(key, { channel, fav });
            }
        }
        return best;
    }

    private searchGuideIndexSync(query: string): Extract<Found, { kind: "guide" }>[] | null {
        const best = this.guideChannelMap();
        const hits = this.guideIndex.searchCached(
            query,
            Date.now(),
            (k) => best.has(k),
            GUIDE_SEARCH_LIMIT,
            (k) => {
                const row = best.get(k);
                return row ? (row.fav ? -1_000_000_000 + row.channel.number : row.channel.number) : Number.MAX_SAFE_INTEGER;
            },
        );
        if (hits === null) return null;
        return hits.map((h) => ({
            kind: "guide" as const,
            title: h.title,
            start: h.start,
            stop: h.stop,
            channel: best.get(h.key)!.channel,
        }));
    }

    /** Search the on-device guide index asynchronously and publish matching hits into [State.guideHits]. */
    async refreshGuideHits(seq = ++this.guideSearchSeq): Promise<void> {
        const q = this.state.query;
        if (!q.trim()) {
            if (this.state.guideHits.length) this.set({ guideHits: [] });
            return;
        }
        const generation = this.generation;
        const best = this.guideChannelMap();
        const hits = await this.guideIndex.search(
            q,
            Date.now(),
            (k) => best.has(k),
            GUIDE_SEARCH_LIMIT,
            () => seq !== this.guideSearchSeq || generation !== this.generation,
            (k) => {
                const row = best.get(k);
                return row ? (row.fav ? -1_000_000_000 + row.channel.number : row.channel.number) : Number.MAX_SAFE_INTEGER;
            },
        );
        if (hits === null || seq !== this.guideSearchSeq || generation !== this.generation) return;
        this.set({
            guideHits: hits.map((h) => ({
                kind: "guide" as const,
                title: h.title,
                start: h.start,
                stop: h.stop,
                channel: best.get(h.key)!.channel,
            })),
        });
    }

    results(): Found[] {
        const q = this.state.query;
        if (!q.trim()) return [];
        // Hidden channels, movies and shows stay out of search too, as on Android.
        const live = this.shownChannels();
        const channels = searchItems(live, q, (c) => (c.was ? `${c.name} ${c.was}` : c.name), 25);
        const movies = searchItems(this.shownTitles("movies"), q, (t) => t.name, 25);
        const shows = searchItems(this.shownTitles("shows"), q, (t) => t.name, 25);
        // Whole-guide titles: on-device GuideIndex hits (all channels, 7 days) merged with in-memory grid/short EPG.
        const programmes = new Map<string, readonly GuideSearchProgramme[]>();
        for (const [id, list] of Object.entries(this.state.grid)) programmes.set(id, list);
        const at = Date.now();
        for (const [id, list] of Object.entries(this.state.guide)) {
            if (programmes.has(id)) continue;
            programmes.set(
                id,
                list.filter((p) => p.end > at).map((p) => ({ title: p.title, start: p.start, stop: p.end })),
            );
        }
        const liveById = new Set(live.map((c) => c.id));
        const memoryGuide = searchGuideProgrammes(
            q,
            live.map((c) => ({
                channel: c,
                guideId: c.id,
                favourite: this.state.favourites.has(c.id),
                order: c.number,
            })),
            programmes,
            at,
        );
        const mergedGuide: Extract<Found, { kind: "guide" }>[] = [];
        const seen = new Set<string>();
        const pushGuide = (hit: { title: string; start: number; stop: number; channel: Channel }) => {
            if (!liveById.has(hit.channel.id)) return;
            const k = `${guideKey(hit.channel.guideId ?? hit.channel.id)}:${hit.start}:${hit.title}`;
            if (seen.has(k)) return;
            seen.add(k);
            mergedGuide.push({ kind: "guide", title: hit.title, start: hit.start, stop: hit.stop, channel: hit.channel });
        };
        for (const hit of this.state.guideHits) pushGuide(hit);
        for (const hit of memoryGuide) pushGuide(hit);
        mergedGuide.sort((a, b) => {
            if (a.start !== b.start) return a.start - b.start;
            const fa = this.state.favourites.has(a.channel.id) ? 0 : 1;
            const fb = this.state.favourites.has(b.channel.id) ? 0 : 1;
            if (fa !== fb) return fa - fb;
            return a.channel.number - b.channel.number;
        });
        const guide = mergedGuide.slice(0, GUIDE_SEARCH_LIMIT);
        return [
            ...channels.map((channel) => ({ kind: "live" as const, channel })),
            ...guide,
            ...movies.map((title) => ({ kind: "movie" as const, title })),
            ...shows.map((title) => ({ kind: "show" as const, title })),
        ];
    }

    private warmGuideSearch(): void {
        const quietStart = this.services.quietStart;
        if (!quietStart) return;
        const generation = this.generation;
        launchSafely("search.guide.warm", async () => {
            await quietStart();
            if (generation === this.generation) await this.loadSearchGuide();
        });
    }

    /**
     * Fill the on-device sharded guide index for whole-guide Search (all channels, 7 days ahead, without holding the
     * whole guide in memory). Xtream reads each due shard's channels two at once (`get_simple_data_table`), writing
     * each shard to the stick's store as it finishes; a link or media server fills the index from its guide file once.
     * Never opens a stream. Safe to call again while busy (no-op) or after a failure (Try again).
     */
    async loadSearchGuide(): Promise<void> {
        const login = this.state.login;
        const generation = this.generation;
        if (!login || this.searchGuideGeneration === generation) return;
        this.searchGuideGeneration = generation;
        this.set({ searchGuideLoad: { busy: true, result: null } });
        try {
            await this.fillSearchGuide(login, generation);
        } catch (error) {
            log.warn("AppModel", "search guide index", error);
            if (generation === this.generation) {
                this.set({ searchGuideLoad: { busy: false, result: { ok: false, text: t.guideFailed } } });
            }
        } finally {
            if (this.searchGuideGeneration === generation) this.searchGuideGeneration = null;
            if (generation === this.generation && this.state.searchGuideLoad.busy) {
                this.set({ searchGuideLoad: { busy: false, result: null } });
            }
        }
    }

    private async fillSearchGuide(login: Login, generation: number): Promise<void> {
        const channels = this.state.lineup?.channels ?? [];
        if (login.kind === "media") {
            const keys = [
                ...new Set(
                    channels
                        .map((c) => c.guideId)
                        .filter((g): g is string => !!g)
                        .map(guideKey),
                ),
            ];
            const due = keys.length ? await this.guideIndex.plan(keys, Date.now()) : [];
            if (due.length && generation === this.generation) {
                await this.loadMediaServerGuide(true);
                if (generation === this.generation) this.set({ searchGuideLoad: this.state.gridLoad });
            }
            return;
        }
        if (login.kind !== "xtream") {
            if (login.kind === "link") {
                const keys = [
                    ...new Set(
                        channels
                            .map((c) => c.guideId)
                            .filter((g): g is string => !!g)
                            .map(guideKey),
                    ),
                ];
                const due = keys.length ? await this.guideIndex.plan(keys, Date.now()) : [];
                if (generation !== this.generation || (!due.length && keys.length)) return;
            }
            await this.loadLinkGuide(true);
            if (generation === this.generation) this.set({ searchGuideLoad: this.state.gridLoad });
            return;
        }
        // One representative stream per unique guide key so HD/SD copies sharing epg_channel_id only fetch once.
        const byKey = new Map<string, Channel>();
        for (const c of channels) {
            if (c.streamId === undefined) continue;
            const key = guideKey(c.guideId ?? c.id);
            if (!byKey.has(key)) byKey.set(key, c);
        }
        if (!byKey.size) {
            this.set({ searchGuideLoad: { busy: false, result: null } });
            return;
        }
        const due = await this.guideIndex.plan([...byKey.keys()], Date.now());
        if (generation !== this.generation) return;
        if (!due.length) {
            this.set({ searchGuideLoad: { busy: false, result: null } });
            if (this.state.query.trim()) void this.refreshGuideHits();
            return;
        }
        const total = due.reduce((sum, s) => sum + s.keys.length, 0);
        const startedAt = Date.now();
        let done = 0;
        let failed = 0;
        let lastSearch = 0;
        const show = () =>
            this.set({
                searchGuideLoad: {
                    busy: true,
                    progress: {
                        step: 1,
                        steps: 1,
                        label: t.searchGuide(done, total),
                        loaded: done,
                        total,
                        eta: eta(done, total, startedAt, Date.now()),
                    },
                    result: null,
                },
            });
        show();
        for (const shard of due) {
            if (generation !== this.generation) return;
            const rows = new Map<string, IndexProgramme[] | null>();
            const queue = [...shard.keys];
            const next = async (): Promise<void> => {
                const key = queue.shift();
                if (!key || generation !== this.generation) return;
                const channel = byKey.get(key);
                let programmes: IndexProgramme[] | null = null;
                if (channel?.streamId !== undefined) {
                    try {
                        const answer = await this.services.http.getJson(epgTableUrl(login, channel.streamId));
                        if (answer.status >= 200 && answer.status < 300) programmes = parseEpgTable(answer.body);
                    } catch (error) {
                        log.warn("AppModel", "search guide", error);
                    }
                }
                if (generation !== this.generation) return;
                done++;
                if (programmes) rows.set(key, programmes);
                else {
                    failed++;
                    rows.set(key, null);
                }
                show();
                await next();
            };
            await Promise.all([next(), next()]);
            if (generation !== this.generation) return;
            const wrote = await this.guideIndex.write(shard.shard, rows, Date.now());
            if (generation !== this.generation) return;
            if (this.state.query.trim() && Date.now() - lastSearch >= 5000) {
                lastSearch = Date.now();
                launchSafely("search.guide.partial", () => this.refreshGuideHits());
            }
            if (!wrote) throw new Error("Guide index unavailable");
        }
        if (generation !== this.generation) return;
        const ok = failed === 0;
        this.set({ searchGuideLoad: { busy: false, progress: null, result: { ok, text: ok ? t.refreshed : t.guideFailed } } });
        if (this.state.query.trim()) await this.refreshGuideHits();
    }

    /**
     * A later guide search hit: open Live TV as the guide grid on All channels, focused on that programme. One on now
     * plays through [play] instead.
     */
    async openGuideHit(hit: Extract<Found, { kind: "guide" }>): Promise<void> {
        const now = Date.now();
        if (hit.start <= now && hit.stop > now) return void this.play(hit.channel);
        await this.setPrefs({ liveGrid: true });
        this.pickCategory(null);
        const row = this.state.grid[hit.channel.id] ?? [];
        const grid = row.some((p) => p.start === hit.start)
            ? this.state.grid
            : {
                  ...this.state.grid,
                  [hit.channel.id]: [...row, { title: hit.title, start: hit.start, stop: hit.stop, desc: "" }].sort(
                      (a, b) => a.start - b.start,
                  ),
              };
        this.set({ grid, guideFocus: { channelId: hit.channel.id, start: hit.start } });
        this.go("live");
        void this.loadGridRows([hit.channel]);
    }

    clearGuideFocus(): void {
        if (this.state.guideFocus) this.set({ guideFocus: null });
    }

    /**
     * TMDB's details for a page (Melvin, 2026-11-17: real names over numbers): read once, kept on the stick, and for a
     * show each season's episode names. The playlist's own details show meanwhile, and stay if TMDB can't be reached.
     */
    async loadDetails(title: Title): Promise<void> {
        if (!this.tmdb.enabled || title.id in this.state.details) return;
        this.set({ detailsLoad: { id: title.id, busy: true, failed: false } });
        try {
            const details = await this.tmdb.details(title.kind, title.name, title.year);
            const mask = details ? genreMaskFromMeta(details.genreIds, details.genres) : 0;
            this.set({
                details: { ...this.state.details, [title.id]: details },
                genreMasks: { ...this.state.genreMasks, [title.id]: mask },
                detailsLoad: { id: title.id, busy: false, failed: false },
            });
        } catch (error) {
            log.warn("AppModel", "details", error);
            this.set({ detailsLoad: { id: title.id, busy: false, failed: true } });
        }
    }

    /**
     * TMDB's names and stills for one season on screen (Android only fetches the season showing). Cached under
     * `tmdb.season.*` on the stick.
     */
    async loadSeason(title: Title, season: number): Promise<void> {
        const details = this.state.details[title.id];
        if (title.kind !== "show" || !details || !this.tmdb.enabled) return;
        const key = `${details.tmdbId}:${season}`;
        if (this.state.seasons[key]) return;
        try {
            const list = await this.tmdb.season(details.tmdbId, season);
            this.set({ seasons: { ...this.state.seasons, [key]: list } });
        } catch (error) {
            log.warn("AppModel", "season names", error);
        }
    }

    /** An episode's name: TMDB's where it has one, else the provider's, else null (the screen says "Episode 2"). */
    episodeName(title: Title, episode: Episode): string | null {
        return this.episodeInfo(title, episode)?.name ?? episode.name;
    }

    /** TMDB's season row for an episode, when that season has been loaded. */
    episodeInfo(title: Title, episode: Episode): EpisodeInfo | undefined {
        const details = this.state.details[title.id];
        return details ? this.state.seasons[`${details.tmdbId}:${episode.season}`]?.find((e) => e.episode === episode.episode) : undefined;
    }

    /** A movie's or show's page; an Xtream show reads its episodes as it opens (one small request). */
    async openTitle(title: Title): Promise<void> {
        if (this.state.route !== "title" && this.state.route !== "player" && this.state.route !== "person") {
            this.titleFrom = this.state.route;
        }
        // Opening a credit from a person page keeps that page underneath so Back returns to it.
        const fromPerson = this.state.route === "person";
        this.set({
            title,
            route: "title",
            ...(fromPerson ? {} : { person: null, personPage: null, personPlayable: {}, personLoad: { busy: false, failed: false } }),
        });
        launchSafely("title.details", () => this.loadDetails(title));
        if (title.kind === "show") {
            if (!title.episodes && !this.state.episodes[title.id]) await this.loadEpisodes(title);
            else {
                const episodes = this.episodesOf(title);
                if (episodes) await this.noteShowOpened(title, episodes);
            }
        }
    }

    closeTitle(): void {
        if (this.state.person) {
            this.set({ route: "person" });
            return;
        }
        const kind = this.state.title?.kind === "show" ? "shows" : "movies";
        this.go(this.titleFrom === "search" ? "search" : kind);
    }

    /** Cast OK: open that person's filmography (oldest first, playlist titles marked). */
    openPerson(id: number, name: string): void {
        this.set({
            person: { id, name },
            personPage: null,
            personLoad: { busy: true, failed: false },
            personPlayable: {},
            route: "person",
        });
        launchSafely(
            "person.load",
            () => this.loadPerson(id, name),
            () => this.set({ personLoad: { busy: false, failed: true } }),
        );
    }

    closePerson(): void {
        this.set({
            person: null,
            personPage: null,
            personPlayable: {},
            personLoad: { busy: false, failed: false },
            route: this.state.title ? "title" : "movies",
        });
    }

    private async loadPerson(id: number, name: string): Promise<void> {
        if (!this.tmdb.enabled) {
            this.set({ personLoad: { busy: false, failed: true } });
            return;
        }
        const personId = id > 0 ? id : ((await this.tmdb.searchPerson(name)) ?? 0);
        if (!personId) {
            this.set({ personLoad: { busy: false, failed: true } });
            return;
        }
        const page = await this.tmdb.person(personId);
        if (!page) {
            this.set({ personLoad: { busy: false, failed: true } });
            return;
        }
        this.set({ personPage: page, personLoad: { busy: false, failed: false } });
        this.set({ personPlayable: this.matchCredits(page.credits) });
    }

    private matchCredits(credits: readonly Credit[]): Record<string, InPlaylist> {
        const movies = this.visibleLibrary("movie");
        const shows = this.visibleLibrary("show");
        const found: Record<string, InPlaylist> = {};
        for (const credit of credits) {
            if (credit.tv) {
                const narrowed = searchAll(shows, credit.title, (t) => t.name, 50);
                const hit = findCreditInPlaylist(credit, narrowed.length ? narrowed : shows, (t) => t.name);
                if (hit) found[creditKey(credit)] = { kind: "show", title: hit };
            } else {
                const narrowed = searchAll(movies, credit.title, (t) => t.name, 50);
                const hit = findCreditInPlaylist(credit, narrowed.length ? narrowed : movies, (t) => t.name);
                if (hit) found[creditKey(credit)] = { kind: "movie", title: hit };
            }
        }
        return found;
    }

    /** What Movies or Shows shows (adult, 24/7, hidden countries and the profile applied), for the actor's page. */
    private visibleLibrary(kind: "movie" | "show"): Title[] {
        return this.shownTitles(kind === "movie" ? "movies" : "shows");
    }

    /**
     * YouTube trailer in Amazon's WebView (docs/decisions/vega.md). Stops any IPTV stream first so two never
     * overlap, then opens the embed. Back returns to the title page.
     */
    openTrailer(videoId: string): void {
        const id = videoId.trim();
        if (!id) return;
        this.scrobbleEnd();
        this.endTune();
        launchSafely("trailer.stop", () => this.stream.stop());
        this.set({ trailer: id, vod: null, route: "trailer" });
    }

    closeTrailer(): void {
        this.set({ trailer: null, route: this.state.title ? "title" : "movies" });
    }

    episodesOf(title: Title): Episode[] | null {
        return title.episodes ?? this.state.episodes[title.id] ?? null;
    }

    async loadEpisodes(title: Title): Promise<void> {
        if (title.episodes?.length) {
            this.set({
                episodes: { ...this.state.episodes, [title.id]: title.episodes },
                episodesLoad: { id: title.id, busy: false, failed: false },
            });
            await this.noteShowOpened(title, title.episodes);
            await this.applyPendingImportFor(title, title.episodes);
            return;
        }
        const login = this.state.login;
        if (login?.kind === "media" && title.url) {
            this.set({ episodesLoad: { id: title.id, busy: true, failed: false } });
            try {
                const episodes = await mediaEpisodes(this.services.http, login, title);
                this.set({
                    episodes: { ...this.state.episodes, [title.id]: episodes },
                    episodesLoad: { id: title.id, busy: false, failed: false },
                });
                await this.syncProgressFromAccount();
                await this.applyPendingImportFor(title, episodes);
            } catch (error) {
                log.warn("AppModel", "episodes", error);
                this.set({ episodesLoad: { id: title.id, busy: false, failed: true } });
            }
            return;
        }
        if (!login || login.kind !== "xtream" || title.seriesId === undefined) {
            this.set({ episodesLoad: { id: title.id, busy: true, failed: false } });
            try {
                const episodes = await this.saved.loadDeferred(title.id, this.state.playlistId);
                this.set({
                    episodes: { ...this.state.episodes, [title.id]: episodes },
                    episodesLoad: { id: title.id, busy: false, failed: false },
                });
                await this.syncProgressFromAccount();
                await this.noteShowOpened(title, episodes);
                await this.applyPendingImportFor(title, episodes);
            } catch (error) {
                log.warn("AppModel", "episodes", error);
                this.set({ episodesLoad: { id: title.id, busy: false, failed: true } });
            }
            return;
        }
        this.set({ episodesLoad: { id: title.id, busy: true, failed: false } });
        try {
            const answer = await this.services.http.getJson(seriesInfoUrl(login, title.seriesId));
            if (answer.status < 200 || answer.status >= 300) throw new Error(`HTTP ${answer.status}`);
            const episodes = parseEpisodes(answer.body, login, title.name);
            this.set({
                episodes: { ...this.state.episodes, [title.id]: episodes },
                episodesLoad: { id: title.id, busy: false, failed: false },
            });
            await this.syncProgressFromAccount();
            await this.noteShowOpened(title, episodes);
            await this.applyPendingImportFor(title, episodes);
        } catch (error) {
            log.warn("AppModel", "episodes", error);
            this.set({ episodesLoad: { id: title.id, busy: false, failed: true } });
        }
    }

    /** How many episodes are new on a show poster, when their ids are already known on the stick. */
    newEpisodesFor(title: Title): number {
        const ids = this.episodeIdsFor(title);
        if (!ids.length) return 0;
        return this.seenEpisodes.newCount(showKey(title.name), ids);
    }

    /** Marks a movie or episode watched or unwatched by hand; syncs a finished history row when signed in. */
    async setWatched(id: string, titleId: string, watched: boolean, androidItemId?: string | null): Promise<void> {
        if (watched) await this.progress.markWatched(id, titleId);
        else await this.progress.markUnwatched(id);
        const profile = this.state.account ? this.currentProfile() : null;
        const itemId = androidItemId ?? this.androidIdOf(id);
        if (!profile || !itemId) return;
        if (!watched) {
            this.pushHistoryRow(profile.id, itemId, 0, 0);
            return;
        }
        const length = Math.max(1, Math.round((this.progress.all.find((w) => w.id === id)?.length ?? 1) * 1000));
        this.pushHistoryRow(profile.id, itemId, length, length);
    }

    /** Marks every episode of a season watched or unwatched. */
    async setSeasonWatched(title: Title, season: number, watched: boolean): Promise<void> {
        const episodes = (this.episodesOf(title) ?? []).filter((e) => e.season === season);
        for (const episode of episodes) {
            await this.setWatched(episode.id, title.id, watched, this.episodeAndroidId(title, episode));
        }
    }

    /** Marks every loaded episode of a show watched or unwatched (check beside Favourites on the show page). */
    async setShowWatched(title: Title, watched: boolean): Promise<void> {
        const episodes = this.episodesOf(title) ?? [];
        for (const episode of episodes) {
            await this.setWatched(episode.id, title.id, watched, this.episodeAndroidId(title, episode));
        }
    }

    /** Whether every known episode of the show is watched (poster check on Shows). */
    showWatched(title: Title): boolean {
        const ids = this.episodeIdsFor(title);
        return ids.length > 0 && ids.every((id) => this.state.watchedIds.has(id));
    }

    /**
     * Play a film: when quality copies or other on-device playlists exist, opens the quiet source picker first
     * (playlist.md › Unified library). One stream only.
     */
    async playFilm(title: Title, from = 0): Promise<void> {
        const sources = await this.filmSources(title);
        if (sources.length <= 1) {
            const only = sources[0];
            const hit = only ? (this.state.library?.movies.find((m) => m.id === only.itemId) ?? title) : title;
            return this.playTitleAsVod(hit, from);
        }
        this.set({ playSources: sources, playFromMs: from, switchingPlaylist: null });
    }

    dismissPlaySources(): void {
        this.set({ playSources: null, switchingPlaylist: null });
    }

    /** Picks a source from the Play picker: switch playlist when needed, then one stream. */
    async pickPlaySource(source: LibrarySource): Promise<void> {
        const from = this.state.playFromMs;
        this.set({ playSources: null });
        try {
            if (source.playlistId && source.playlistId !== this.state.playlistId) {
                this.set({ switchingPlaylist: source.playlistLabel || source.playlistId });
                await this.switchPlaylist(source.playlistId);
                this.set({ switchingPlaylist: null });
            }
            const hit = this.state.library?.movies.find((m) => m.id === source.itemId);
            if (hit) await this.playTitleAsVod(hit, from);
            else if (this.state.title) await this.playTitleAsVod(this.state.title, from);
        } catch (error) {
            log.warn("AppModel", "play source", error);
            this.set({ switchingPlaylist: null });
        }
    }

    private playTitleAsVod(title: Title, from: number): Promise<void> {
        return this.playVod(
            {
                id: title.id,
                titleId: title.id,
                title: title.name,
                url: title.url ?? "",
                scrobble: { type: "movie", title: title.name, year: title.year, tmdbId: this.state.details[title.id]?.tmdbId },
            },
            from,
        );
    }

    /** Local quality copies plus the same title on other on-device playlist catalogues. */
    private async filmSources(title: Title): Promise<LibrarySource[]> {
        const movies = this.state.library?.movies ?? [];
        const orderOf = this.titleOrder("movies");
        const activeId = this.state.playlistId;
        const activeLabel = this.state.playlists.find((p) => p.id === activeId)?.name ?? "";
        const local = localFilmSources(
            title,
            movies,
            (t) => t.name,
            (t) => t.year,
            (t) => orderOf.get(t.id) ?? 0,
            (t) => t.id,
            activeLabel,
        );
        const others: LibrarySource[] = [];
        for (const p of this.saved_playlists) {
            if (p.id === activeId) continue;
            try {
                const lib = await this.saved.loadLibrary(p.id).catch(() => null);
                if (!lib?.movies.length) continue;
                others.push(
                    ...otherPlaylistFilmSources(
                        title,
                        lib.movies,
                        (t) => t.name,
                        (t) => t.year,
                        (t) => t.id,
                        p.id,
                        playlistName(p.login),
                    ),
                );
            } catch (error) {
                log.warn("AppModel", "library sources", error);
            }
        }
        return mergeFilmSources(local, others);
    }

    /** A movie or an episode, from `from` seconds: the old stream closes before this one opens. */
    async playVod(item: Playable, from = 0): Promise<void> {
        const previous = this.state.vod;
        if (previous && !previous.replay) {
            const where = await this.rememberPosition().catch((error) => {
                log.warn("AppModel", "position", error);
                return null;
            });
            if (where) this.pushHistory(previous, where.at, where.length);
        }
        this.scrobbleEnd();
        this.endTune();
        this.introLesson = new Lesson();
        this.recapLesson = new RecapLesson();
        this.skippingIntro = false;
        this.skippingRecap = false;
        this.introShowKey = this.introKeyFor(item);
        this.learnedIntro = this.introShowKey ? await getLearnedIntro(this.shared, this.introShowKey) : null;
        this.learnedRecap = this.introShowKey ? await getLearnedRecap(this.shared, this.introShowKey).catch(() => null) : null;
        this.learnedCredits = this.introShowKey ? await getLearnedCredits(this.shared, this.introShowKey).catch(() => null) : null;
        this.clearUpNext();
        this.set({ vod: item, vodSpeed: 1, route: "player", externalSubs: null, upNext: null });
        const url = await this.resolveUrl(item.url);
        const startAt = resumeFrom(this.state.prefs, from);
        await this.stream.play(url, startAt > 0 ? startAt : undefined);
        if (this.opensubtitles.available && onDemand(item)) void this.prepareSubtitles(item);
    }

    /** Stalker and media-server links are resolved just before play; everything else passes through. */
    private async resolveUrl(url: string): Promise<string> {
        if (isStalkerLink(url)) return this.stalker.resolve(url);
        const login = this.state.login;
        if (login?.kind === "media" && isMediaLink(url)) {
            return resolveMediaUrl(
                asFetch(this.services.http),
                {
                    kind: "media",
                    product: login.product,
                    server: login.server,
                    username: login.username,
                    password: login.password,
                    guideUrl: login.guideUrl ?? "",
                    name: login.name ?? "",
                },
                url,
            );
        }
        return url;
    }

    /** Whether this build has OpenSubtitles; the player hides Find subtitles without it. */
    subtitleSearchOn(): boolean {
        return this.opensubtitles.available;
    }

    async searchSubtitles(vod: Playable): Promise<{ search: Search; results: Result[] }> {
        const tmdbId = await this.knownTmdbId(vod);
        const search = searchInput(vod, this.state.prefs.captionLanguage, tmdbId);
        const results = limitResults(await this.opensubtitles.search(search));
        return { search, results };
    }

    async applySubtitle(vod: Playable, search: Search, result: Result): Promise<void> {
        const text = await this.opensubtitles.download(vod.id, result, search.language);
        this.set({ externalSubs: cuesFromSrt(vod.id, search.language, text) });
    }

    private async knownTmdbId(vod: Playable): Promise<number | null> {
        const title = this.state.title;
        const details = title ? this.state.details[title.id] : null;
        if (details?.tmdbId) return details.tmdbId;
        const scrobble = vod.scrobble;
        if (scrobble?.type === "episode") {
            return this.tmdb.knownId("show", scrobble.show, scrobble.year ?? null).catch(() => null);
        }
        if (scrobble?.type === "movie") {
            return this.tmdb.knownId("movie", scrobble.title, scrobble.year ?? null).catch(() => null);
        }
        return this.tmdb.knownId("movie", vod.title, null).catch(() => null);
    }

    private async prepareSubtitles(vod: Playable): Promise<void> {
        try {
            const saved = await this.opensubtitles.saved(vod.id);
            if (saved) {
                this.set({ externalSubs: cuesFromSrt(vod.id, saved.language, saved.text) });
                return;
            }
            if (!this.state.prefs.autoSubtitles || this.subtitleTried.has(vod.id)) return;
            this.subtitleTried.add(vod.id);
            const { search, results } = await this.searchSubtitles(vod);
            const best = results[0];
            if (!best) return;
            await this.applySubtitle(vod, search, best);
        } catch (error) {
            const problem = error instanceof SubtitleFailed ? error.problem : "offline";
            log.warn("AppModel", `subtitle auto-find ${problem}`);
        }
    }

    private async readOpensubtitlesUser(): Promise<void> {
        try {
            const account = await this.opensubtitles.account();
            this.set({ opensubtitlesUser: account?.username ?? null });
        } catch {
            this.set({ opensubtitlesUser: null });
        }
    }

    private async adoptSubtitles(text: string): Promise<void> {
        await this.opensubtitles.adopt(subtitlesFromBackup(text));
        await this.readOpensubtitlesUser();
    }

    /** Android IntroStore key: normalized show name, so phone and TV share the same backup map. */
    private introKeyFor(item: Playable): string | null {
        if (!item.titleId || item.replay) return null;
        const show = this.state.library?.shows.find((s) => s.id === item.titleId);
        return show?.name ? showKey(show.name) : null;
    }

    private nextEpisodePlayable(): Playable | null {
        const vod = this.state.vod;
        if (!vod?.queue?.length || !vod.titleId || vod.replay) return null;
        const next = nextInQueue(vod.queue, vod.id);
        if (!hasNextEpisode({ kind: "episode", showKey: vod.titleId }, next ? { kind: "episode", showKey: next.titleId ?? null } : null)) {
            return null;
        }
        return next;
    }

    /** Episode end (or Settings auto-play): start the next of the same show, one connection. */
    async playNextEpisode(byHand = true): Promise<void> {
        const vod = this.state.vod;
        const next = this.nextEpisodePlayable();
        if (!next || !vod?.queue) return;
        // Going there by hand near the end teaches how long this show's credits run.
        const where = byHand ? this.services.player.position?.() : undefined;
        const learned = where && this.introShowKey ? learnCredits(where.at * 1000, where.length * 1000) : null;
        if (learned != null && this.introShowKey) {
            // Saved before the next episode opens, so that episode already reads it.
            await setLearnedCredits(this.shared, this.introShowKey, learned)
                .then(() => {
                    if (this.state.account) launchSafely("credits.backup", () => this.runBackupSync());
                })
                .catch(() => undefined);
        }
        const at = vod.queue.findIndex((item) => item.id === next.id);
        await this.playVod({ ...next, queue: at >= 0 ? vod.queue.slice(at) : vod.queue }, 0);
    }

    nextEpisodeVisible(atSec: number, lengthSec: number): boolean {
        return !!this.nextEpisodePlayable() && nearEpisodeEnd(lengthSec * 1000, atSec * 1000);
    }

    /**
     * Whether Skip credits should show: an episode with a next one, in its credits (the show's learned length, else
     * Settings'). With the controls up near the end, the labelled Next episode button is already there.
     */
    skipCreditsVisible(atSec: number, lengthSec: number, paused: boolean, controlsUp: boolean): boolean {
        if (paused || !this.nextEpisodePlayable()) return false;
        if (this.skipIntroVisible(atSec, lengthSec, paused) || this.skipRecapVisible(atSec, lengthSec, paused)) return false;
        if (controlsUp && this.nextEpisodeVisible(atSec, lengthSec)) return false;
        const length = creditsLength(this.learnedCredits, this.state.prefs.skipCreditsMs, lengthSec * 1000);
        return showCreditsButton(atSec * 1000, lengthSec * 1000, length);
    }

    /** Skip credits: the next episode, without teaching anything (only a press of Next by hand does). */
    skipCredits(): void {
        launchSafely("credits.skip", () => this.playNextEpisode(false));
    }

    skipIntroVisible(atSec: number, lengthSec: number, paused: boolean): boolean {
        const vod = this.state.vod;
        if (!vod?.titleId || vod.replay || paused || this.introLesson.skipped) return false;
        if (this.nextEpisodeVisible(atSec, lengthSec)) return false;
        const offer = intro(this.learnedIntro, this.state.prefs.skipIntroMs);
        return showButton(atSec * 1000, offer);
    }

    skipIntro(): void {
        const vod = this.state.vod;
        const player = this.services.player;
        if (!vod?.titleId || !player.seekTo) return;
        const offer = intro(this.learnedIntro, this.state.prefs.skipIntroMs);
        const at = player.position?.().at ?? 0;
        if (!offer || !showButton(at * 1000, offer)) return;
        this.skippingIntro = true;
        player.seekTo(offer.endMs / 1000);
    }

    skipRecapVisible(atSec: number, lengthSec: number, paused: boolean): boolean {
        const vod = this.state.vod;
        if (!vod?.titleId || vod.replay || paused || this.recapLesson.skipped) return false;
        if (this.skipIntroVisible(atSec, lengthSec, paused) || this.nextEpisodeVisible(atSec, lengthSec)) return false;
        const introEnd = introEndMs(this.learnedIntro, this.state.prefs.skipIntroMs);
        return showRecapButton(atSec * 1000, recap(this.learnedRecap, this.state.prefs.skipRecapMs, introEnd));
    }

    skipRecap(): void {
        const vod = this.state.vod;
        const player = this.services.player;
        if (!vod?.titleId || !player.seekTo) return;
        const introEnd = introEndMs(this.learnedIntro, this.state.prefs.skipIntroMs);
        const offer = recap(this.learnedRecap, this.state.prefs.skipRecapMs, introEnd);
        const at = player.position?.().at ?? 0;
        if (!offer || !showRecapButton(at * 1000, offer)) return;
        this.skippingRecap = true;
        player.seekTo(offer.endMs / 1000);
    }

    /** A seek by hand near the start teaches intro; after the intro, mid-open seeks teach recap. */
    noteSeek(fromSec: number, toSec: number): void {
        const vod = this.state.vod;
        if (!vod?.titleId || vod.replay) return;
        if (this.skippingIntro) {
            this.skippingIntro = false;
            return;
        }
        if (this.skippingRecap) {
            this.skippingRecap = false;
            return;
        }
        const fromMs = fromSec * 1000;
        const toMs = toSec * 1000;
        const introEnd = introEndMs(this.learnedIntro, this.state.prefs.skipIntroMs);
        const key = this.introShowKey;
        // Mid-open (after the intro we know, or past the 15 s gap when none) teaches recap, not intro.
        const afterIntro = fromMs >= introEnd + (introEnd === 0 ? AFTER_INTRO_MS : 0);
        if (afterIntro) {
            if (!this.recapLesson.seek(fromMs, toMs, introEnd) || !key) return;
            void setLearnedRecap(this.shared, key, this.recapLesson.spoiled ? null : this.recapLesson.recap)
                .then(() => {
                    if (this.state.account) launchSafely("recap.backup", () => this.runBackupSync());
                })
                .catch(() => undefined);
            return;
        }
        if (this.introLesson.seek(fromMs, toMs)) {
            if (!key) return;
            void setLearnedIntro(this.shared, key, this.introLesson.spoiled ? null : this.introLesson.intro)
                .then(() => {
                    if (this.state.account) launchSafely("intro.backup", () => this.runBackupSync());
                })
                .catch(() => undefined);
        }
    }

    bumpSpeed(): void {
        const vod = this.state.vod;
        const player = this.services.player;
        if (!vod || !player.setPlaybackRate) return;
        const next = cycleSpeed(this.state.vodSpeed, PLAYBACK_SPEEDS);
        if (player.setPlaybackRate(next) === false) return;
        this.set({ vodSpeed: next });
    }

    /** Sleep timer shared with Samsung Tizen (@tuned/shared/sleep-timer). */
    private readonly sleep = new SleepTimer({
        onFire: () => {
            log.info("SleepTimer", "Sleep timer ended; stopping playback");
            this.set({ sleepWarning: false });
            void this.stopPlaying();
        },
        onWarn: () => {
            this.set({ sleepWarning: true });
        },
        onChange: (sleepTimer) => {
            this.set({ sleepTimer, sleepWarning: sleepTimer?.kind === "at" ? this.state.sleepWarning : false });
        },
    });

    setSleepMinutes(minutes: number): void {
        this.set({ sleepWarning: false });
        this.sleep.set(minutes);
    }

    setSleepUntil(deadlineMs: number): void {
        this.set({ sleepWarning: false });
        this.sleep.setUntil(deadlineMs);
    }

    setSleepEndOfItem(): void {
        this.set({ sleepWarning: false });
        this.sleep.setEndOfItem();
    }

    extendSleep(): boolean {
        this.set({ sleepWarning: false });
        return this.sleep.extend();
    }

    cancelSleep(): void {
        this.set({ sleepWarning: false });
        this.sleep.cancel();
    }

    /** Stream ended: live reconnects / backups; VOD may auto-play the next episode. */
    async streamEnded(): Promise<void> {
        if (this.state.vod) return this.vodEnded();
        await this.handleLiveDrop();
    }

    /** VOD reached its end: auto-play the next episode when Settings says so, else leave the player. */
    async vodEnded(): Promise<void> {
        const vod = this.state.vod;
        if (!vod) return;
        if (this.sleep.itemEnded()) return;
        const next = vod.titleId && this.state.prefs.autoPlayNext ? this.nextEpisodePlayable() : null;
        if (next) {
            const where = this.services.player.position?.();
            if (where) this.pushHistory(vod, where.length || where.at, where.length);
            this.scrobbleEnd();
            // A short countdown first, so the next episode never starts before the person sees it coming.
            this.clearUpNext();
            this.set({ upNext: { title: next.subtitle || next.title, startsAt: Date.now() + UP_NEXT_MS } });
            this.upNextTimer = setTimeout(() => {
                this.upNextTimer = null;
                launchSafely("upNext.play", () => this.playUpNextNow());
            }, UP_NEXT_MS);
            return;
        }
        await this.stopPlaying();
    }

    private upNextTimer: ReturnType<typeof setTimeout> | null = null;

    private clearUpNext(): void {
        if (this.upNextTimer) clearTimeout(this.upNextTimer);
        this.upNextTimer = null;
    }

    /** Play now on the countdown, or the countdown running out: the next episode on the one connection. */
    async playUpNextNow(): Promise<void> {
        if (!this.state.upNext) return;
        this.clearUpNext();
        this.set({ upNext: null });
        await this.playNextEpisode(false);
    }

    /** Cancel on the countdown: the episode is over, so the player closes as it would with auto-play off. */
    async cancelUpNext(): Promise<void> {
        if (!this.state.upNext) return;
        await this.stopPlaying();
    }

    /** Keeps where the movie or episode is; one near its end counts as watched and starts over next time. */
    async rememberPosition(): Promise<{ at: number; length: number } | null> {
        const vod = this.state.vod;
        const where = this.services.player.position?.();
        if (!vod || vod.replay || !where || where.at < 5) return null;
        // Near its end it counts as watched, leaves Continue Watching and starts over next time.
        await this.progress.save(vod.id, vod.titleId ?? this.state.title?.id ?? vod.id, where.at, where.length);
        // In-progress movies and episodes reach other devices while still watching (throttled), not only on stop.
        const now = Date.now();
        if (where.at >= 30 && now - this.lastProgressSyncAt >= PROGRESS_SYNC_EVERY_MS) {
            this.lastProgressSyncAt = now;
            this.pushHistory(vod, where.at, where.length);
        }
        return where;
    }

    pickCategory(id: string | null): void {
        this.set({ category: id });
        void this.persistBrowseFilters();
    }

    /** Live TV Filters sheet: apply at once; Adult is dropped when saving. */
    setLiveQuick(live: LiveQuick): void {
        this.set({ liveQuick: live });
        void this.persistBrowseFilters();
    }

    clearLiveQuick(): void {
        this.setLiveQuick({});
    }

    categoryPinned(categoryName: string, kind: "live" | "movies" | "shows" = "live"): boolean {
        const code = kind === "live" ? KIND.live : kind === "movies" ? KIND.movie : KIND.series;
        return isPinned(this.state.prefs.pinnedGroups, code, categoryName);
    }

    async toggleCategoryPin(categoryName: string, kind: "live" | "movies" | "shows" = "live"): Promise<void> {
        const code = kind === "live" ? KIND.live : kind === "movies" ? KIND.movie : KIND.series;
        await this.setPrefs({ pinnedGroups: togglePin(this.state.prefs.pinnedGroups, code, categoryName) });
    }

    /** Settings › Order groups: move an unpinned category by one place for Live TV, Movies or Shows. */
    async moveOrderedGroup(kind: "live" | "movies" | "shows", from: number, by: -1 | 1): Promise<void> {
        const kindCode = kind === "live" ? KIND.live : kind === "movies" ? KIND.movie : KIND.series;
        const rows = this.shownCategories(kind);
        const names = rows.map((c) => c.name);
        const next = moveUnpinned(this.state.prefs.orderedGroups, this.state.prefs.pinnedGroups, kindCode, names, from, by);
        if (next === this.state.prefs.orderedGroups) return;
        await this.setPrefs({ orderedGroups: next });
    }

    async hideCategory(categoryName: string, kind: "live" | "movies" | "shows" = "live"): Promise<void> {
        const code = kind === "live" ? KIND.live : kind === "movies" ? KIND.movie : KIND.series;
        const hiddenGroups = hideGroup(this.state.prefs.hiddenGroups, code, categoryName);
        await this.setPrefs({ hiddenGroups });
        if (kind === "live") this.set({ category: null });
        else this.pickBrowseCategory(kind, null);
    }

    async unhideCategory(categoryName: string, kind: "live" | "movies" | "shows" = "live"): Promise<void> {
        const code = kind === "live" ? KIND.live : kind === "movies" ? KIND.movie : KIND.series;
        await this.setPrefs({ hiddenGroups: unhideGroup(this.state.prefs.hiddenGroups, code, categoryName) });
    }

    // ---- Channel and group locks (docs/decisions/profiles.md, `@tuned/shared/locks`) ----

    private lockMemo: { list: readonly string[]; set: ReadonlySet<string> } | null = null;
    private lockIds: { lineup: Lineup | null; ids: Map<string, string | null>; groups: Map<string, string> } | null = null;

    private lockSet(): ReadonlySet<string> {
        const list = this.state.prefs.locks;
        let memo = this.lockMemo;
        if (!memo || memo.list !== list) memo = this.lockMemo = { list, set: new Set(list) };
        return memo.set;
    }

    /** A channel's Android id and group name, which its locks are kept by; worked out once per channel per download. */
    private lockable(channel: Channel): { androidId: string | null; group: string } {
        const lineup = this.state.lineup;
        let memo = this.lockIds;
        if (!memo || memo.lineup !== lineup) {
            memo = this.lockIds = { lineup, ids: new Map(), groups: new Map((lineup?.categories ?? []).map((c) => [c.id, c.name])) };
        }
        if (!memo.ids.has(channel.id)) memo.ids.set(channel.id, this.androidIdOf(channel.id));
        return { androidId: memo.ids.get(channel.id) ?? null, group: memo.groups.get(channel.categoryId) ?? "" };
    }

    /** Whether a live channel is locked, by itself or through its group. */
    channelLocked(channel: Channel): boolean {
        if (!this.state.prefs.locks.length) return false;
        return isLocked(this.lockSet(), this.lockable(channel));
    }

    /** Whether a locked channel is refused right now: until the PIN opens the locks, and always on a kids profile. */
    refused(channel: Channel): boolean {
        if (!this.state.prefs.locks.length) return false;
        return blocks(this.channelLocked(channel), this.lockSession.open, this.kids());
    }

    /** The padlock a channel's row shows. */
    lockMark(channel: Channel): LockMark {
        if (!this.channelLocked(channel)) return "none";
        return this.lockSession.open && !this.kids() ? "open" : "locked";
    }

    /** Whether the channel carries a lock of its own (not only its group's), for its Lock or Unlock button. */
    channelLockedItself(channel: Channel): boolean {
        return isChannelLocked(this.lockSet(), this.lockable(channel).androidId);
    }

    groupLocked(group: string): boolean {
        return isGroupLocked(this.lockSet(), group);
    }

    /** Locking is offered to a grown-up profile once the account has a parental PIN to hold it, or to undo one. */
    canChangeLocks(): boolean {
        return !this.kids() && (!!this.state.profiles.parentalPin || this.state.prefs.locks.length > 0);
    }

    async setChannelLocked(channel: Channel, locked: boolean): Promise<void> {
        const androidId = this.lockable(channel).androidId;
        if (!androidId) return;
        await this.changeLocks((locks) => setChannelLock(locks, androidId, locked));
    }

    async setGroupLocked(group: string, locked: boolean): Promise<void> {
        await this.changeLocks((locks) => setGroupLock(locks, group, locked));
    }

    /** Settings › Remove every channel lock: after the PIN, or at once when the account has no parental PIN to ask for. */
    async clearLocks(): Promise<void> {
        await this.changeLocks(() => [], true);
    }

    /** Settings › Lock channels again: shuts what the PIN opened, before the app closes. */
    relockChannels(): void {
        this.lockSession.relock();
    }

    /**
     * Locking and unlocking need the PIN too, unless it has opened the locks since the app started. Typing it here
     * changes the lock and opens nothing, so a channel locked a moment ago stays shut. A kids profile changes none.
     */
    private async changeLocks(edit: (locks: readonly string[]) => string[], clearing = false): Promise<void> {
        if (this.kids()) return this.say({ on: false, name: "", text: t.lockRefused });
        const save = () => this.setPrefs({ locks: edit(this.state.prefs.locks) });
        if (this.lockSession.open || (clearing && !this.state.profiles.parentalPin)) return save();
        if (!this.state.profiles.parentalPin) return this.say({ on: false, name: "", text: t.lockNoPin });
        this.askPin(false, save);
    }

    /** A locked channel picked: the PIN pad, which opens every lock; a kids profile is refused without being asked. */
    private async askToOpen(channel: Channel, go: () => Promise<void>): Promise<void> {
        if (this.kids()) return this.say({ on: false, name: channel.name, text: t.lockRefused });
        if (!this.state.profiles.parentalPin) return this.say({ on: false, name: channel.name, text: t.lockNoPin });
        this.askPin(true, async () => {
            this.lockSession.unlock();
            await go();
        });
    }

    private askPin(open: boolean, then: () => Promise<void>): void {
        this.lockThen = then;
        this.set({ lockAsk: { open } });
    }

    /** The PIN pad took the parental PIN: what it was asked for goes ahead. */
    async lockAnswered(): Promise<void> {
        const then = this.lockThen;
        this.lockThen = null;
        this.set({ lockAsk: null });
        await then?.();
    }

    lockCancelled(): void {
        this.lockThen = null;
        if (this.state.lockAsk) this.set({ lockAsk: null });
    }

    private liveFilterInfo(channel: Channel): LiveFilterItem {
        const categories = this.state.lineup?.categories ?? [];
        const group = categories.find((c) => c.id === channel.categoryId)?.name ?? "";
        const region = regionTag(channel.name, group);
        const recentIds = new Set(this.state.recent.map((w) => w.id));
        const now = Date.now();
        const grid = this.state.grid[channel.id] ?? [];
        const guide = this.state.guide[channel.id] ?? [];
        const currentGrid = grid.find((p) => p.start <= now && p.stop > now);
        const currentGuide = guide.find((p) => p.start <= now && p.end > now);
        const title = currentGrid?.title ?? currentGuide?.title ?? "";
        const onNowGenre = title ? programmeGenreOf([], title) : null;
        return {
            name: channel.name,
            group,
            region,
            adult: isAdult(group, channel.name),
            hasGuide: !!(channel.guideId || grid.length || guide.length),
            hasCatchUp: !!channel.catchUp,
            recentlyWatched: recentIds.has(channel.id),
            onNowGenre,
        };
    }

    visibleChannels(): Channel[] {
        const { category, liveQuick } = this.state;
        let all = this.shownChannels();
        if (!liveQuickEmpty(liveQuick)) {
            all = filterLiveQuick(all, liveQuick, (c) => this.liveFilterInfo(c));
        }
        if (category === FAVOURITES) return favouritesInOrder(all, [...this.state.favourites]);
        if (category === RECENT) {
            const visible = new Set(all.map((c) => c.id));
            const ids = this.state.recent.map((w) => w.id).filter((id) => visible.has(id));
            return favouritesInOrder(all, ids);
        }
        if (category?.startsWith(LIST)) {
            const list = this.myLists().find((l) => LIST + l.id === category);
            return list ? this.inList(list, all) : [];
        }
        return category ? all.filter((c) => c.categoryId === category) : all;
    }

    private async persistBrowseFilters(): Promise<void> {
        const key = browseFiltersKey(this.state.profileId);
        const chip =
            this.state.category == null
                ? "all"
                : this.state.category === FAVOURITES
                  ? "fav"
                  : this.state.category === RECENT
                    ? "recent"
                    : this.state.category.startsWith(LIST)
                      ? `l:${this.state.category.slice(LIST.length)}`
                      : `g:${this.state.lineup?.categories.find((c) => c.id === this.state.category)?.name ?? this.state.category}`;
        const saved: SavedBrowseFilters = {
            chips: { live: chip },
            live: this.state.liveQuick,
            languages: {
                ...(this.state.movieLanguage ? { movie: this.state.movieLanguage } : {}),
                ...(this.state.showLanguage ? { series: this.state.showLanguage } : {}),
            },
            movieGenres: this.state.movieGenres,
            showGenres: this.state.showGenres,
        };
        await this.shared.set(key, encodeSavedFilters(saved)).catch((e) => log.warn("AppModel", "browse filters", e));
    }

    async loadBrowseFilters(): Promise<void> {
        try {
            const raw = await this.shared.get(browseFiltersKey(this.state.profileId));
            const saved = decodeSavedFilters(raw);
            this.set({
                liveQuick: saved.live,
                movieLanguage: saved.languages?.movie ?? null,
                showLanguage: saved.languages?.series ?? null,
                movieGenres: saved.movieGenres ?? [],
                showGenres: saved.showGenres ?? [],
            });
            if ((saved.movieGenres?.length ?? 0) > 0) void this.fillGenreMasks("movies");
            if ((saved.showGenres?.length ?? 0) > 0) void this.fillGenreMasks("shows");
            const chip = saved.chips.live;
            if (!chip || chip === "all") {
                this.set({ category: null });
                return;
            }
            if (chip === "fav") this.set({ category: FAVOURITES });
            else if (chip === "recent") this.set({ category: RECENT });
            else if (chip.startsWith("l:")) this.set({ category: LIST + chip.slice(2) });
            else if (chip.startsWith("g:")) {
                const name = chip.slice(2);
                const id = this.state.lineup?.categories.find((c) => c.name === name)?.id ?? null;
                this.set({ category: id });
            }
        } catch (error) {
            log.warn("AppModel", "browse filters", error);
        }
    }

    /** Plays a channel: the old stream closes before this one opens. A locked one asks for the parental PIN first. */
    async play(channel: Channel, opts: { keepRetries?: boolean; keepTune?: boolean } = {}): Promise<void> {
        if (this.refused(channel)) return this.askToOpen(channel, () => this.play(channel, opts));
        this.scrobbleEnd();
        if (!opts.keepTune) this.endTune();
        if (!opts.keepRetries && this.state.channelId !== channel.id) {
            this.liveRetries = 0;
            this.pictured = false;
            this.reconnectGen++;
            this.clearReconnectTimer();
            this.backups?.onChannelChanged(channel.id);
            if (this.state.playerNote) this.set({ playerNote: null });
        }
        this.trail.open(channel.id);
        this.set({ channelId: channel.id, vod: null, route: "player" });
        launchSafely("play.remember", () => this.lastChannels.save(this.state.playlistId, this.state.profileId, channel.id));
        // Live channels go into Recent locally, as Android's rememberChannel does.
        launchSafely("play.recent", () => this.recent.remember(channel.id));
        const url = await this.resolveUrl(channel.url);
        await this.stream.play(url);
        launchSafely("play.guide", () => this.loadGuide(channel));
    }

    /** The remote's last-channel / flip-back: the distinct live channel before this one. */
    canFlipBack(): boolean {
        return !!this.trail.previousId;
    }

    /** Flip back to the channel watched immediately before this one (session trail; one connection). */
    async flipBack(): Promise<boolean> {
        const id = this.trail.previousId;
        if (!id || this.state.vod) return false;
        // Kids and hidden filters: only a channel still shown can come back, as the list the person can reach.
        const channel = this.shownChannels().find((c) => c.id === id);
        if (!channel || this.refused(channel)) return false;
        await this.play(channel);
        return true;
    }

    /**
     * A settled channel-number dial: jump to that playlist number among the filtered live list (kids, adult, 24/7).
     * Returns whether it jumped, found nothing, stayed (same channel / empty / zero), or met a lock.
     */
    async jumpToNumber(typed: string): Promise<"jumped" | "missing" | "same" | "none" | "locked"> {
        const number = dialNumber(typed);
        if (number == null) return "none";
        const channel = findByNumber(this.shownChannels(), number);
        if (!channel) return "missing";
        if (channel.id === this.state.channelId && !this.state.vod) return "same";
        if (this.refused(channel)) return "locked";
        await this.play(channel);
        return "jumped";
    }

    /**
     * Up and down in the player: the next or previous channel in the list being shown, wrapping round and stepping past
     * locked ones until the PIN opens them.
     */
    async zap(step: 1 | -1): Promise<void> {
        const tune = this.state.tune;
        // While auto-tune has a list, up and down move through it, as Android's next and previous do.
        if (tune && !this.state.vod) return this.tryTune((tune.at + step + tune.ids.length) % tune.ids.length);
        const list = this.visibleChannels();
        if (!list.length || this.state.vod) return;
        const at = Math.max(
            0,
            list.findIndex((c) => c.id === this.state.channelId),
        );
        const next = stepPast(list, at, step, (c) => this.refused(c));
        if (next) await this.play(next);
    }

    async stopPlaying(): Promise<void> {
        this.clearUpNext();
        if (this.state.upNext) this.set({ upNext: null });
        this.sleep.watchingEnded();
        const vod = this.state.vod;
        this.scrobbleEnd();
        const where = vod
            ? await this.rememberPosition().catch((error) => {
                  log.warn("AppModel", "position", error);
                  return null;
              })
            : null;
        if (vod && where) this.pushHistory(vod, where.at, where.length);
        const tuned = !!this.state.tune;
        this.endTune();
        this.reconnectGen++;
        this.clearReconnectTimer();
        this.backups?.cancel();
        if (this.state.playerNote) this.set({ playerNote: null });
        await this.stream.stop();
        this.set({ route: vod && this.state.title ? "title" : tuned ? "events" : this.playerFrom, vod: null });
    }

    /** Now and next for a channel that just started playing: the same short EPG the list uses. */
    private async loadGuide(channel: Channel): Promise<void> {
        await this.loadListRows([channel]);
    }

    /**
     * Now and next for the Live TV list rows on screen (+ a small buffer). An Xtream server's comes from
     * `get_short_epg` (not a stream), two at once; a link's from the XMLTV already kept for the grid. A row still
     * loading stays out of [state.guide] so the list can show "…"; a failure is asked again when it comes back on
     * screen. Never blocks opening Live TV and never opens a stream.
     */
    async loadListRows(channels: readonly Channel[]): Promise<void> {
        this.seedListGuideFromGrid(channels);
        const login = this.state.login;
        if (!login) return;
        if (login.kind !== "xtream") {
            await this.loadLinkGuide();
            this.seedListGuideFromGrid(channels);
            // No XMLTV (or none named): leave the list blank rather than "…" forever.
            if (!(login.guideUrl ?? this.state.lineup?.guideUrl)) this.markListGuideEmpty(channels);
            return;
        }
        this.markListGuideEmpty(channels.filter((c) => c.streamId === undefined));
        const wanted = channels.filter((c) => c.streamId !== undefined && !this.listAsked.has(c.id) && !(c.id in this.state.guide));
        for (const c of wanted) this.listAsked.add(c.id);
        const generation = this.generation;
        const next = async (): Promise<void> => {
            const channel = wanted.shift();
            if (!channel || generation !== this.generation) return;
            let programmes: Programme[] | null = null;
            try {
                const answer = await this.services.http.getJson(shortEpgUrl(login, channel.streamId!));
                if (answer.status >= 200 && answer.status < 300) {
                    const at = Date.now();
                    programmes = parseShortEpg(answer.body).filter((p) => p.end > at);
                }
            } catch (error) {
                log.warn("AppModel", "list guide", error);
            }
            if (generation !== this.generation) return;
            if (programmes) this.set({ guide: { ...this.state.guide, [channel.id]: programmes } });
            else this.listAsked.delete(channel.id);
            await next();
        };
        await Promise.all([next(), next()]);
    }

    /** Prefer the grid's programmes when the list opens after the grid, or a link's XMLTV has landed. */
    private seedListGuideFromGrid(channels: readonly Channel[]): void {
        const patch: Record<string, Programme[]> = {};
        const at = Date.now();
        for (const c of channels) {
            if (c.id in this.state.guide) continue;
            const grid = this.state.grid[c.id];
            if (!grid) continue;
            patch[c.id] = grid.filter((p) => p.stop > at).map((p) => ({ title: p.title, start: p.start, end: p.stop }));
            this.listAsked.add(c.id);
        }
        if (Object.keys(patch).length) this.set({ guide: { ...this.state.guide, ...patch } });
    }

    private markListGuideEmpty(channels: readonly Channel[]): void {
        const patch: Record<string, Programme[]> = {};
        for (const c of channels) {
            if (c.id in this.state.guide) continue;
            patch[c.id] = [];
            this.listAsked.add(c.id);
        }
        if (Object.keys(patch).length) this.set({ guide: { ...this.state.guide, ...patch } });
    }

    /**
     * What's on now and next for a channel from [state.guide], updating as time passes without another request.
     * Null titles when the channel has no guide yet (the list may show "…") or nothing current.
     */
    listNowNext(channelId: string, now = Date.now()): { now: string | null; next: string | null; known: boolean } {
        const list = this.state.guide[channelId];
        if (list === undefined) return { now: null, next: null, known: false };
        const picked = nowNext(
            list.map((p) => ({ title: p.title, start: p.start, stop: p.end })),
            now,
        );
        return { now: picked.now?.title ?? null, next: picked.next?.title ?? null, known: true };
    }

    /** How far through the programme on now a channel is, 0 to 1, or null when its guide doesn't say. */
    listNowShare(channelId: string, now = Date.now()): number | null {
        const on = this.state.guide[channelId]?.find((p) => p.start <= now && p.end > now);
        return on ? (now - on.start) / (on.end - on.start) : null;
    }

    // ---- The grid guide, catch-up and reminders (docs/decisions/vega.md) ----

    /**
     * The guide for the rows on screen and a few either side. An Xtream server's comes a channel at a time
     * (`get_simple_data_table`, a small answer with its recordings), two at once, so the stick never holds the whole
     * guide; a link's comes from its guide file, once a session.
     */
    async loadGridRows(channels: readonly Channel[]): Promise<void> {
        const login = this.state.login;
        if (!login) return;
        if (login.kind === "media") return this.loadMediaServerGuide();
        if (login.kind !== "xtream") return this.loadLinkGuide();
        const wanted = channels.filter((c) => c.streamId !== undefined && !this.gridAsked.has(c.id) && !(c.id in this.state.grid));
        for (const c of wanted) this.gridAsked.add(c.id);
        const generation = this.generation;
        const next = async (): Promise<void> => {
            const channel = wanted.shift();
            if (!channel || generation !== this.generation) return;
            // A row that can't be read stays "…" and is asked for again when it next comes on screen.
            let programmes: GuideProgramme[] | null = null;
            try {
                const answer = await this.services.http.getJson(epgTableUrl(login, channel.streamId!));
                if (answer.status >= 200 && answer.status < 300) programmes = this.window(parseEpgTable(answer.body), channel);
            } catch (error) {
                log.warn("AppModel", "guide row", error);
            }
            if (generation !== this.generation) return;
            if (programmes) {
                const stored = this.state.grid[channel.id] ?? [];
                const starts = new Set(programmes.map((p) => p.start));
                const row = [...programmes, ...stored.filter((p) => !starts.has(p.start))].sort((a, b) => a.start - b.start);
                this.set({ grid: this.withGuideFixes({ ...this.state.grid, [channel.id]: row }) });
            } else this.gridAsked.delete(channel.id);
            await next();
        };
        await Promise.all([next(), next()]);
    }

    /** What the grid keeps of a channel's guide: from as far back as it keeps recordings (or 2 hours) to `guideDays` ahead. */
    private window(list: GuideProgramme[], channel: Channel, now = Date.now()): GuideProgramme[] {
        const from = Math.min(now - 2 * 3600_000, keepFrom(now, channel.catchUp?.days ?? 0));
        const to = now + this.state.prefs.guideDays * 24 * 3600_000;
        return list.filter((p) => p.stop > from && p.start < to);
    }

    /**
     * Applies account guide remaps and offsets onto a channel-id grid. Raw programmes stay keyed by each channel's
     * guide id so a hand-picked entry can pull from another channel's list.
     */
    private withGuideFixes(
        grid: Record<string, GuideProgramme[]>,
        fixes: GuideFixMap = this.state.guideFixes,
        whole = this.state.prefs.guideOffsetMinutes,
    ): Record<string, GuideProgramme[]> {
        if (!Object.keys(fixes).length && !whole) return grid;
        const byGuideId = new Map<string, GuideProgramme[]>();
        for (const c of this.state.lineup?.channels ?? []) {
            const list = grid[c.id];
            if (c.guideId && list?.length && !byGuideId.has(c.guideId)) byGuideId.set(c.guideId, list);
        }
        const out: Record<string, GuideProgramme[]> = { ...grid };
        for (const c of this.state.lineup?.channels ?? []) {
            const androidId = this.androidIdOf(c.id) ?? "";
            const fixed = programmesForChannel({ androidId, tvgId: c.guideId ?? null }, byGuideId, fixes, whole);
            out[c.id] = fixed.length ? fixed : shiftProgrammes(grid[c.id] ?? [], whole);
        }
        return out;
    }

    /** Saves a per-channel guide fix to the Tuned account and applies it on this stick at once. */
    async saveGuideFix(change: GuideFixChange): Promise<GuideFixProblem | null> {
        const problem = await pushGuideFixChange(this.account, change);
        if (problem) return problem;
        const next = { ...this.state.guideFixes };
        if (change.op === "clear" || (change.op === "set" && !change.guideId && change.offsetMinutes === 0)) delete next[change.itemId];
        else if (change.op === "set")
            next[change.itemId] = {
                itemId: change.itemId,
                guideId: change.guideId,
                offsetMinutes: change.offsetMinutes,
                playlistTvgId: change.playlistTvgId,
            };
        await this.shared.set(GUIDE_FIXES_KEY, JSON.stringify(next)).catch((e) => log.warn("AppModel", "guide fixes", e));
        this.set({ guideFixes: next, grid: this.withGuideFixes(this.state.grid, next) });
        return null;
    }

    /** A Plex / Jellyfin / Emby Live TV guide from the server's own API, once a session. */
    async loadMediaServerGuide(force = false): Promise<void> {
        const login = this.state.login;
        const lineup = this.state.lineup;
        if (!login || login.kind !== "media" || !lineup || this.state.gridLoad.busy || (this.linkGuideRead && !force)) return;
        this.linkGuideRead = true;
        const generation = this.generation;
        const guideIds = new Map<string, string>();
        for (const c of lineup.channels) {
            if (!c.guideId) continue;
            // Channel ids are `c${product}-${serverId}`; programmes use the server's id.
            const serverId = c.guideId;
            guideIds.set(serverId, c.guideId);
        }
        this.set({ gridLoad: { busy: true, progress: { step: 1, steps: 1, label: t.gettingGuide }, result: null } });
        try {
            const programmes = await loadMediaGuide(
                asFetch(this.services.http),
                {
                    kind: "media",
                    product: login.product,
                    server: login.server,
                    username: login.username,
                    password: login.password,
                    guideUrl: login.guideUrl ?? "",
                    name: login.name ?? "",
                },
                guideIds,
                Math.max(GUIDE_SEARCH_DAYS, this.state.prefs.guideDays) * 24,
            );
            if (generation !== this.generation) return;
            const byGuide = new Map<string, GuideProgramme[]>();
            for (const p of programmes) {
                const list = byGuide.get(p.channel) ?? [];
                list.push({ start: p.start, stop: p.stop, title: p.title, desc: p.desc });
                byGuide.set(p.channel, list);
            }
            const grid = { ...this.state.grid };
            for (const c of lineup.channels) {
                const rows = (c.guideId && byGuide.get(c.guideId)) || [];
                if (rows.length) {
                    const until = Date.now() + this.state.prefs.guideDays * 24 * 3600_000;
                    grid[c.id] = [...this.window(rows, c), ...(grid[c.id] ?? []).filter((p) => p.start >= until)];
                }
            }
            const indexKeys = [...new Set([...guideIds.keys()].map(guideKey))];
            if (indexKeys.length) {
                const indexed = await this.guideIndex.replace(
                    indexKeys,
                    Date.now(),
                    async (add, flush) => {
                        for (let i = 0; i < programmes.length; i++) {
                            if (generation !== this.generation) return;
                            const p = programmes[i];
                            add(guideKey(p.channel), p.title, p.start, p.stop);
                            if ((i + 1) % 16_384 === 0) await flush();
                        }
                    },
                    () => generation !== this.generation,
                );
                if (!indexed && generation === this.generation) throw new Error("Guide index unavailable");
            }
            if (generation !== this.generation) return;
            this.set({
                grid: this.withGuideFixes(grid),
                gridLoad: { busy: false, progress: null, result: { ok: true, text: t.refreshed } },
            });
            if (this.state.query.trim()) void this.refreshGuideHits();
        } catch (error) {
            log.warn("AppModel", "media guide", error);
            if (generation !== this.generation) return;
            this.linkGuideRead = false;
            this.set({ gridLoad: { busy: false, progress: null, result: { ok: false, text: t.guideFailed } } });
        }
    }

    /** A link's guide (the login's, or the one its `#EXTM3U` line names), with progress, then how it ended. */
    async loadLinkGuide(force = false): Promise<void> {
        const login = this.state.login;
        const lineup = this.state.lineup;
        if (!login || login.kind !== "link" || !lineup || this.state.gridLoad.busy || (this.linkGuideRead && !force)) return;
        const url = login.guideUrl ?? lineup.guideUrl;
        this.linkGuideRead = true;
        if (!url) return;
        const generation = this.generation;
        const byGuideId = new Map<string, Channel[]>();
        for (const c of lineup.channels) if (c.guideId) byGuideId.set(c.guideId, [...(byGuideId.get(c.guideId) ?? []), c]);
        const now = Date.now();
        const longest = lineup.channels.reduce((m, c) => Math.max(m, c.catchUp?.days ?? 0), 0);
        const from = Math.min(now - 2 * 3600_000, keepFrom(now, Math.min(longest, MAX_CATCH_UP_DAYS)));
        const to = now + this.state.prefs.guideDays * 24 * 3600_000;
        const label = t.gettingGuide;
        const startedAt = Date.now();
        this.set({ gridLoad: { busy: true, progress: { step: 1, steps: 1, label }, result: null } });
        try {
            const text = await this.services.http.text(url, {
                timeoutMs: 180_000,
                onProgress: ({ loaded, total }) => {
                    if (generation === this.generation) {
                        this.set({
                            gridLoad: {
                                busy: true,
                                progress: { step: 1, steps: 1, label, loaded, total, eta: eta(loaded, total, startedAt, Date.now()) },
                            },
                        });
                    }
                },
            });
            if (generation !== this.generation) return;
            const indexTo = now + GUIDE_SEARCH_DAYS * 24 * 3600_000;
            const reader = new XmltvReader((channel, start, stop) => byGuideId.has(channel) && stop > from && start < indexTo);
            const grid: Record<string, GuideProgramme[]> = {};
            const indexKeys = [...new Set([...byGuideId.keys()].map(guideKey))];
            const indexed = await this.guideIndex.replace(
                indexKeys,
                now,
                async (add, flush) => {
                    let indexed = 0;
                    const take = (piece: ReturnType<XmltvReader["feed"]>) => {
                        for (const p of piece.programmes) {
                            add(guideKey(p.channel), p.title, p.start, p.stop);
                            indexed++;
                            if (p.stop > from && p.start < to) {
                                for (const c of byGuideId.get(p.channel) ?? []) {
                                    (grid[c.id] ??= []).push({ start: p.start, stop: p.stop, title: p.title, desc: p.desc });
                                }
                            }
                        }
                    };
                    for (let at = 0; at < text.length; at += 256 * 1024) {
                        take(reader.feed(text.slice(at, at + 256 * 1024)));
                        if (indexed >= 16_384) {
                            await flush();
                            indexed = 0;
                        }
                        await new Promise<void>((resolve) => setTimeout(resolve, 0));
                        if (generation !== this.generation) return;
                    }
                    take(reader.end());
                },
                () => generation !== this.generation,
            );
            if (generation !== this.generation) return;
            if (!indexed) throw new Error("Guide index unavailable");
            for (const [id, rows] of Object.entries(this.state.grid)) {
                const later = rows.filter((p) => p.start >= to);
                if (later.length) (grid[id] ??= []).push(...later);
            }
            for (const list of Object.values(grid)) list.sort((a, b) => a.start - b.start);
            for (const c of lineup.channels) grid[c.id] ??= [];
            this.set({ grid: this.withGuideFixes(grid), gridLoad: { busy: false, result: { ok: true, text: t.refreshed } } });
            if (this.state.query.trim()) void this.refreshGuideHits();
        } catch (error) {
            log.warn("AppModel", "link guide", error);
            if (generation !== this.generation) return;
            this.linkGuideRead = false;
            this.set({ gridLoad: { busy: false, result: { ok: false, text: t.guideFailed } } });
        }
    }

    /**
     * A past programme on a channel that keeps recordings, from its start (catch-up), through the same one connection.
     * False, with nothing playing, when there's no link to be made. A locked channel's recordings ask for the PIN first.
     */
    async playReplay(channel: Channel, programme: GuideProgramme): Promise<boolean> {
        const now = Date.now();
        if (!channel.catchUp || !replayable(programme.start, now, channel.catchUp.days)) return false;
        if (this.refused(channel)) {
            await this.askToOpen(channel, () => this.playReplay(channel, programme).then(() => undefined));
            return true;
        }
        const url = catchUpLink(channel.url, channel.catchUp, programme.start, programme.stop, now, this.state.lineup?.timezone ?? null);
        if (!url) return false;
        this.set({ title: null, channelId: channel.id });
        await this.playVod({ id: `r:${channel.id}:${programme.start}`, title: programme.title, subtitle: channel.name, url, replay: true });
        return true;
    }

    private async readReminders(): Promise<void> {
        await this.reminders.load().catch((e) => log.warn("AppModel", "reminders", e));
        this.scheduleReminders();
    }

    /** Sets or clears a reminder for a programme that hasn't started, and says which. */
    async toggleReminder(channel: Channel, programme: GuideProgramme): Promise<void> {
        const on = await this.reminders.toggle({
            channelId: channel.id,
            channelName: channel.name,
            title: programme.title,
            start: programme.start,
            stop: programme.stop,
        });
        this.say({ on, name: programme.title, text: on ? t.reminderAdded(programme.title) : t.reminderRemoved(programme.title) });
        this.scheduleReminders();
    }

    async toggleInstantRecord(): Promise<void> {
        const channel = this.state.lineup?.channels.find((c) => c.id === this.state.channelId) ?? null;
        await this.recording.toggleInstant(channel);
    }

    async toggleScheduledRecording(channel: Channel, programme: GuideProgramme): Promise<void> {
        const result = await this.recording.toggleScheduled(channel, programme);
        const title = programme.title || channel.name;
        const text =
            result === "set"
                ? t.recordingSet(title)
                : result === "cleared"
                  ? t.recordingCleared(title)
                  : result === "clash"
                    ? t.recordingClash
                    : result === "premium"
                      ? t.recordingPremium
                      : result === "unsupported"
                        ? t.recordingUnsupported
                        : t.recordingUnavailable;
        this.say({ on: result === "set", name: title, text });
    }

    async deleteRecording(id: number): Promise<void> {
        await this.recording.delete(id);
    }

    private scheduleReminders(): void {
        this.reminderClock.restart();
    }

    /** Watch on a reminder: its channel, through the one connection. */
    async watchDue(): Promise<void> {
        const due = this.state.due;
        this.set({ due: null });
        if (due?.tune) return this.tuneEvent(due.title, [due.channelId]);
        const channel = due && this.state.lineup?.channels.find((c) => c.id === due.channelId);
        if (channel) await this.play(channel);
    }

    dismissDue(): void {
        this.set({ due: null });
    }

    // ---- Live events and auto-tune (docs/decisions/events.md, auto-tune.md, vega.md) ----

    /** Sports and pay-per-view channels that aren't hidden. */
    sportsChannels(): Channel[] {
        const names = new Map((this.state.lineup?.categories ?? []).map((c) => [c.id, c.name]));
        return this.shownChannels().filter((c) => sportyChannel(c.name, names.get(c.categoryId) ?? ""));
    }

    /** Live events: the list from what the stick has at once, then the sports channels' guides as they come. */
    async openEvents(): Promise<void> {
        this.set({ route: "events" });
        this.buildEvents();
        await this.loadEventGuide();
    }

    /**
     * The events from the guide read so far, and from the names of sports channels whose guide lists none in the next
     * 36 hours (pay-per-view slots renamed for each event).
     */
    buildEvents(now = Date.now()): void {
        const sports = this.sportsChannels();
        const to = now + EVENTS_AHEAD_MS;
        const rows: EventProgramme[] = [];
        for (const c of sports) {
            for (const p of this.state.grid[c.id] ?? []) {
                if (p.stop > now && p.start < to) rows.push({ channelId: c.id, title: p.title, start: p.start, stop: p.stop });
            }
        }
        const fromGuide = groupEvents(rows, now);
        const covered = new Set(fromGuide.flatMap((e) => e.channels));
        let named: ReturnType<typeof eventsInNames> = [];
        try {
            named = eventsInNames(
                sports.filter((c) => !covered.has(c.id)),
                now,
                to,
            );
        } catch (error) {
            // A name the rules trip over leaves the guide's events as they are.
            log.warn("AppModel", "event names", error);
        }
        this.set({ events: withNamed(fromGuide, named, now) });
    }

    /**
     * The sports channels' guides. An Xtream server's come a channel at a time, two at once, at most 300 channels, with
     * how many are read so far; a link's is its guide file, read once a session for the grid as well.
     */
    async loadEventGuide(): Promise<void> {
        const login = this.state.login;
        if (!login || this.state.eventsLoad.busy) return;
        if (login.kind === "media") {
            await this.loadMediaServerGuide();
            this.buildEvents();
            return;
        }
        if (login.kind !== "xtream") {
            await this.loadLinkGuide();
            this.buildEvents();
            return;
        }
        const wanted = this.sportsChannels()
            .filter((c) => c.streamId !== undefined && !(c.id in this.state.grid))
            .slice(0, MAX_EVENT_ROWS);
        if (!wanted.length) return;
        const generation = this.generation;
        const total = wanted.length;
        const startedAt = Date.now();
        let done = 0;
        let failed = 0;
        const show = () =>
            this.set({
                eventsLoad: {
                    busy: true,
                    progress: {
                        step: 1,
                        steps: 1,
                        label: t.eventsGuide(done, total),
                        loaded: done,
                        total,
                        eta: eta(done, total, startedAt, Date.now()),
                    },
                },
            });
        show();
        const queue = [...wanted];
        const next = async (): Promise<void> => {
            const channel = queue.shift();
            if (!channel || generation !== this.generation) return;
            this.gridAsked.add(channel.id);
            let programmes: GuideProgramme[] | null = null;
            try {
                const answer = await this.services.http.getJson(epgTableUrl(login, channel.streamId!));
                if (answer.status >= 200 && answer.status < 300) programmes = this.window(parseEpgTable(answer.body), channel);
            } catch (error) {
                log.warn("AppModel", "event guide", error);
            }
            if (generation !== this.generation) return;
            done++;
            if (programmes) {
                const stored = this.state.grid[channel.id] ?? [];
                const starts = new Set(programmes.map((p) => p.start));
                const row = [...programmes, ...stored.filter((p) => !starts.has(p.start))].sort((a, b) => a.start - b.start);
                this.set({ grid: this.withGuideFixes({ ...this.state.grid, [channel.id]: row }) });
            } else {
                failed++;
                this.gridAsked.delete(channel.id);
            }
            show();
            if (done % 10 === 0) this.buildEvents();
            await next();
        };
        await Promise.all([next(), next()]);
        if (generation !== this.generation) return;
        this.buildEvents();
        const ok = failed < total;
        this.set({ eventsLoad: { busy: false, result: { ok, text: ok ? t.refreshed : t.guideFailed } } });
    }

    /**
     * Tune: the event's channels and every other one whose name, or whose guide now or within the hour, has its words,
     * best first (English, known-good, listed, sharper), tried one at a time through the one connection.
     */
    async tuneEvent(title: string, channelIds: readonly string[] = []): Promise<void> {
        const now = Date.now();
        const words = tuneWords(title);
        const listed = new Set(channelIds);
        const names = new Map((this.state.lineup?.categories ?? []).map((c) => [c.id, c.name]));
        const soon = now + 3600_000;
        const candidates: TuneCandidate[] = [];
        for (const c of this.shownChannels()) {
            if (this.refused(c)) continue;
            const nameMatch = hasWords(c.name, words);
            const guideMatch =
                listed.has(c.id) || (this.state.grid[c.id] ?? []).some((p) => p.start < soon && p.stop > now && hasWords(p.title, words));
            if (!nameMatch && !guideMatch) continue;
            const group = names.get(c.categoryId) ?? "";
            candidates.push({
                id: c.id,
                name: c.name,
                group,
                region: regionTag(c.name, group),
                nameMatch,
                guideMatch,
                ...this.health.of(c.id),
            });
        }
        const ids = rankForTune(candidates, now).map((c) => c.id);
        if (!ids.length) return this.say({ on: false, name: title, text: t.tuneNothing(title) });
        this.set({ tune: { title, ids, at: 0, found: false, failed: false } });
        await this.tryTune(0);
    }

    /** Tries the `at`th channel; past the last, says none played. */
    private async tryTune(at: number): Promise<void> {
        const tune = this.state.tune;
        if (!tune) return;
        this.clearTuneTimer();
        const mine = ++this.tuneTry;
        if (at >= tune.ids.length) {
            await this.stream.stop();
            if (mine === this.tuneTry) this.set({ tune: { ...tune, found: false, failed: true } });
            return;
        }
        const channel = this.state.lineup?.channels.find((c) => c.id === tune.ids[at]);
        if (!channel || this.refused(channel)) return this.tryTune(at + 1);
        this.set({ tune: { ...tune, at, found: false, failed: false }, channelId: channel.id, vod: null, route: "player" });
        this.tuneTimer = setTimeout(() => {
            if (mine === this.tuneTry) launchSafely("tune.wait", () => this.tuneFailed(channel.id));
        }, this.state.prefs.tuneWaitS * 1000);
        const url = await this.resolveUrl(channel.url);
        if (mine !== this.tuneTry) return;
        const opened = await this.stream.play(url);
        if (mine !== this.tuneTry) return;
        if (!opened) await this.tuneFailed(channel.id);
        else launchSafely("play.guide", () => this.loadGuide(channel));
    }

    /**
     * What the player says: auto-tune may take a failure; otherwise live reconnect and backup copies run, as on Android.
     * A stick has no ConnectivityManager callback, so there is no "reconnect when online" beyond these retries.
     */
    playback(state: "idle" | "starting" | "playing" | "buffering" | "failed"): void {
        if (state === "playing") {
            this.scrobbleStart();
            this.pictured = true;
            this.liveRetries = 0;
            this.channelScan.notePicture();
            if (this.backups?.searching) this.backups.pictured();
            else if (this.state.channelId && !this.state.vod)
                launchSafely("health.played", () => this.health.played(this.state.channelId!));
            if (this.state.playerNote) this.set({ playerNote: null });
        }
        const tune = this.state.tune;
        if (tune && !tune.failed) {
            const id = tune.ids[tune.at];
            if (state === "playing" && !tune.found) {
                this.clearTuneTimer();
                this.set({ tune: { ...tune, found: true } });
                launchSafely("tune.played", () => this.health.played(id));
            } else if (state === "failed" && id === this.state.channelId && !tune.found) {
                launchSafely("tune.failed", () => this.tuneFailed(id));
                return;
            } else if (state === "failed" && tune.found) {
                // Auto-tune already landed on a channel: treat a later drop like ordinary live failover.
            } else if (state !== "failed") {
                return;
            }
        }
        if (state === "failed" && !this.state.vod) launchSafely("live.drop", () => this.handleLiveDrop());
    }

    /** A live stream ended or failed: retry with backoff, then backup copies (one connection). */
    private async handleLiveDrop(): Promise<void> {
        if (this.state.vod || this.state.route !== "player") return;
        const channel = this.state.lineup?.channels.find((c) => c.id === this.state.channelId);
        if (!channel) return;
        if (this.backups?.searching) {
            this.backups.failCurrent();
            return;
        }
        const prefs = this.state.prefs;
        const tries = retryLimit(!this.pictured, prefs.backupCopies);
        if (prefs.autoReconnect && this.liveRetries < tries) {
            this.liveRetries++;
            const attempt = this.liveRetries;
            const mine = ++this.reconnectGen;
            this.set({ playerNote: t.reconnectingTry(attempt, tries) });
            log.warn("AppModel", `reconnecting live (${attempt} of ${tries})`);
            this.clearReconnectTimer();
            await new Promise<void>((resolve) => {
                this.reconnectTimer = setTimeout(resolve, reconnectDelayMs(attempt));
            });
            if (mine !== this.reconnectGen || this.state.channelId !== channel.id) return;
            await this.play(channel, { keepRetries: true, keepTune: true });
            return;
        }
        if (afterRetries(true, prefs.backupCopies) !== "backups") {
            this.set({ playerNote: null });
            launchSafely("scan.hide", () => this.channelScan.maybeHideAfterPlayFailure(channel));
            return;
        }
        await this.health.failed(channel.id);
        const names = new Map(this.state.lineup?.categories.map((c) => [c.id, c.name]) ?? []);
        const all = (this.state.lineup?.channels ?? []).map((c) => ({
            id: c.id,
            name: c.name,
            group: names.get(c.categoryId) ?? "",
            region: regionTag(c.name, names.get(c.categoryId) ?? ""),
        }));
        const ids = findCopies(
            {
                id: channel.id,
                name: channel.name,
                group: names.get(channel.categoryId) ?? "",
                region: regionTag(channel.name, names.get(channel.categoryId) ?? ""),
            },
            all,
            {
                backupCopies: true,
                health: (id) => this.health.of(id),
            },
        );
        if (!this.ensureBackups().begin(ids)) {
            this.set({ playerNote: null });
            launchSafely("scan.hide", () => this.channelScan.maybeHideAfterPlayFailure(channel));
        }
    }

    private ensureBackups(): BackupSearch {
        if (this.backups) return this.backups;
        this.backups = new BackupSearch({
            swapTo: async (id) => {
                const copy = this.state.lineup?.channels.find((c) => c.id === id);
                if (!copy) return;
                await this.play(copy, { keepTune: true });
            },
            onStatus: (at) => this.set({ playerNote: at ? t.tryingCopy(at.at, at.of) : null }),
            onFound: (id) => {
                const copy = this.state.lineup?.channels.find((c) => c.id === id);
                if (copy) this.say({ on: true, name: copy.name, text: t.copyPlaying(copy.name) });
                launchSafely("health.played", () => this.health.played(id));
            },
            onGiveUp: () => {
                this.say({ on: false, name: "", text: t.noCopyWorks });
                this.set({ playerNote: null });
                const ch = this.state.lineup?.channels.find((c) => c.id === this.state.channelId);
                if (ch) launchSafely("scan.hide", () => this.channelScan.maybeHideAfterPlayFailure(ch));
            },
            onDead: (id) => launchSafely("health.failed", () => this.health.failed(id)),
            timeoutMs: () => Math.max(5, this.state.prefs.tuneWaitS) * 1000,
            schedule: (ms, fn) => {
                const t = setTimeout(fn, ms);
                return () => clearTimeout(t);
            },
        });
        return this.backups;
    }

    private clearReconnectTimer(): void {
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
    }

    private async tuneFailed(id: string): Promise<void> {
        const tune = this.state.tune;
        if (!tune || tune.failed || tune.ids[tune.at] !== id) return;
        this.clearTuneTimer();
        await this.health.failed(id);
        await this.tryTune(tune.at + 1);
    }

    /** Next stream: the channel played, but it's the wrong event; auto-tune carries on from the next. */
    async nextStream(): Promise<void> {
        const tune = this.state.tune;
        if (tune && !tune.failed) await this.tryTune(tune.at + 1);
    }

    /** Try again, after none played: from the best one again. */
    async retryTune(): Promise<void> {
        const tune = this.state.tune;
        if (tune) await this.tryTune(0);
    }

    private endTune(): void {
        this.clearTuneTimer();
        this.tuneTry++;
        if (this.state.tune) this.set({ tune: null });
    }

    private clearTuneTimer(): void {
        if (this.tuneTimer) clearTimeout(this.tuneTimer);
        this.tuneTimer = null;
    }

    hasEventReminder(event: LiveEvent): boolean {
        return !!event.channels[0] && this.reminders.has(event.channels[0], event.start);
    }

    /** The bell on an event that hasn't started: when it starts, Watch auto-tunes it. */
    async toggleEventReminder(event: LiveEvent): Promise<void> {
        const first = event.channels[0];
        if (!first || !event.timeKnown) return;
        const channel = this.state.lineup?.channels.find((c) => c.id === first);
        const on = await this.reminders.toggle({
            channelId: first,
            channelName: channel?.name ?? "",
            title: event.title,
            start: event.start,
            stop: event.stop,
            tune: true,
        });
        this.say({ on, name: event.title, text: on ? t.reminderAdded(event.title) : t.reminderRemoved(event.title) });
        this.scheduleReminders();
    }

    /** The site base the sign-in screen names ("www.tunedplayer.com/tv"). */
    get site(): string {
        return this.services.site ?? ACCOUNT_BASE;
    }

    /** The phone or website signed this stick in to a Tuned account (it holds a seat by now, when one is free). */
    async accountSignedIn(state: SharedAccount): Promise<void> {
        this.set({ account: accountView(state) });
        if (state.signedIn) await this.refreshProfiles();
        // Signed in on the welcome screen: the playlist comes from the account's backup, as on Android.
        if (!this.state.login && state.signedIn) {
            const [first, ...others] = backupLogins(await this.backup());
            if (first) await this.useLogin(first, others);
        }
        // Full join/push waits for QuietStart / Back up now so a sign-in that only reads profiles doesn't race list edits.
    }

    /** The website's one-time link: this stick's own token, then Premium. */
    async accountLinked(link: string): Promise<boolean> {
        const state = await this.account.signIn(link);
        if (!state.signedIn) return false;
        await this.accountSignedIn(state);
        return true;
    }

    /** The account's backup (the Android app's sync copy), for its playlists; null when there's none or no answer. */
    private async backup(): Promise<unknown | null> {
        const token = await this.services.store.get(`${PREFIX}account.token`);
        if (!token) return null;
        try {
            const answer = await this.services.http.getJson(`${this.site}/api/backup`, { Authorization: `Bearer ${token}` });
            return answer.status === 200 ? answer.body : null;
        } catch (error) {
            log.warn("AppModel", "backup", error);
            return null;
        }
    }

    /** Settings › Check again: a spinner, then Premium on, none, full, or couldn't reach (keeping what it had). */
    async checkAccount(): Promise<void> {
        const before = this.state.account;
        if (!before || this.state.accountCheck.busy) return;
        this.set({ accountCheck: { busy: true, result: null } });
        const next = accountView(await this.account.refresh());
        if (!next) {
            await this.forgetProfiles();
            this.set({
                account: null,
                accountCheck: { busy: false, result: { ok: false, text: t.accountSignedThisOut } },
            });
        } else if (next.checkedAt === before.checkedAt) {
            this.set({
                account: next,
                accountCheck: { busy: false, result: { ok: false, text: t.premiumUnknown } },
            });
        } else {
            this.set({ account: next, accountCheck: { busy: false, result: { ok: next.premium, text: premiumText(next) } } });
            await this.refreshProfiles();
            launchSafely("account.backup", () => this.runBackupSync());
        }
    }

    /**
     * Quiet pull/push when the stick returns to the front (pause-on-phone / resume-on-TV). Coalesced so AppState
     * chatter does not hammer the backup.
     */
    syncSoon(): void {
        if (!this.state.account || this.state.backup.busy) return;
        const now = Date.now();
        if (now - this.lastResumeSyncAt < 30_000) return;
        this.lastResumeSyncAt = now;
        launchSafely("resume.backup", () => this.runBackupSync());
    }

    /**
     * One Tuned-account backup round-trip: join settings and compatible playlists, pull or push as Android does.
     * Quiet when run in the background; Settings › Back up now uses [backupNow] for feedback.
     */
    async runBackupSync(): Promise<boolean> {
        if (!this.state.account) return false;
        const result = await syncAccountBackup({
            account: this.account,
            store: this.shared,
            crypto: nobleCrypto(this.services.random),
            prefs: this.state.prefs,
            captions: this.state.captions,
            playlists: this.saved_playlists.map((p) => p.login),
            intros: () => loadIntros(this.shared),
            seriesRules: async () => {
                const { loadSeriesRules } = await import("@tuned/shared/series-rules");
                return loadSeriesRules(this.shared);
            },
            changedSince: this.settingsChanged,
            log: (tag, message) => log.info(tag, message),
        });
        if (!result.ok) return false;
        // Keys touched while the run was in flight keep the device's newer choice.
        const previousGuideOffset = this.state.prefs.guideOffsetMinutes;
        const savingSettings = this.adoptBackupSettings(result.settings, result.legacyStartTab);
        this.settingsChanged.clear();
        await savingSettings;
        await replaceIntros(this.shared, result.intros).catch((e) => log.warn("AppModel", "intros", e));
        await import("@tuned/shared/series-rules")
            .then(({ saveSeriesRules }) => saveSeriesRules(this.shared, result.seriesRules))
            .catch((e) => log.warn("AppModel", "series rules", e));
        if (result.copyText) await this.takeBackup(result.copyText, { settingsAlreadyApplied: true, previousGuideOffset });
        // With the backup run, keep SharedChannels / SharedCatalog current (Android CloudSyncWorker).
        await this.shareChannelsNow(true);
        await this.shareCatalogNow(true);
        if (result.refreshAt > 0) launchSafely("backup.refresh", () => this.refreshNow());
        return true;
    }

    private async adoptBackupSettings(fromBackup: ReturnType<typeof tvSettingsFromBackup>, legacyStartTab?: StartTab): Promise<void> {
        const beforePrefs = this.state.prefs;
        const beforeCaptions = this.state.captions;
        let prefs = applyTvSettings(beforePrefs, fromBackup, this.settingsChanged);
        // Open on is device-local; seed once from a legacy synced backup when this stick has no settings yet.
        if ((await this.shared.get(START_TAB_SEEDED_KEY)) !== "1") {
            if (!(await this.shared.get(PREFS_KEY)) && legacyStartTab) {
                prefs = { ...prefs, startTab: legacyStartTab };
            }
            await this.shared.set(START_TAB_SEEDED_KEY, "1").catch((e) => log.warn("AppModel", "start tab seed", e));
        }
        const captions = applyTvCaptions(beforeCaptions, fromBackup, this.settingsChanged);
        const prefsChanged = JSON.stringify(prefs) !== JSON.stringify(beforePrefs);
        const captionsChanged = JSON.stringify(captions) !== JSON.stringify(beforeCaptions);
        if (prefsChanged || captionsChanged) {
            this.set({ ...(prefsChanged ? { prefs } : {}), ...(captionsChanged ? { captions } : {}) });
            if (prefsChanged) {
                await this.shared.set(PREFS_KEY, JSON.stringify(prefs)).catch((e) => log.warn("AppModel", "save settings", e));
                if (prefs.hideDeadChannels !== beforePrefs.hideDeadChannels) {
                    void this.channelScan.refreshDead().then(() => this.set({}));
                }
                if (prefs.playlistRefreshHours !== beforePrefs.playlistRefreshHours) {
                    this.startPeriodicRefresh();
                }
                if (prefs.reminderLeadMin !== beforePrefs.reminderLeadMin && this.reminders) {
                    this.reminderClock.restart();
                }
            }
            if (captionsChanged) {
                await saveCaptionPrefs(this.shared, captions).catch((e) => log.warn("AppModel", "save captions", e));
            }
        }
    }

    /** Uploads SharedChannels for the playlist in use. */
    async shareChannelsNow(force = false): Promise<"shared" | "skipped" | "too_big" | "failed"> {
        const login = this.state.login;
        const lineup = this.state.lineup;
        if (!login || !lineup || !this.state.account) return "skipped";
        this.set({ share: { busy: true, result: null } });
        try {
            const result = await shareLiveFromLineup({
                account: this.account,
                fetch: this.services.fetch,
                crypto: nobleCrypto(this.services.random),
                gzip: gzipBytes,
                store: this.shared,
                login,
                lineup,
                guide: { ...this.state.guide, ...this.state.grid },
                force,
                log: (tag, message) => log.info(tag, message),
            });
            if (result === "failed") this.set({ share: { busy: false, result: { ok: false, text: t.shareFailed } } });
            else if (result === "shared") this.set({ share: { busy: false, result: { ok: true, text: t.sharedOk } } });
            else this.set({ share: { busy: false } });
            return result;
        } catch (error) {
            log.warn("AppModel", "share channels", error);
            this.set({ share: { busy: false, result: { ok: false, text: t.shareFailed } } });
            return "failed";
        }
    }

    /** Uploads SharedCatalog (movies + show cards) for the playlist in use. */
    async shareCatalogNow(force = false): Promise<"shared" | "skipped" | "too_big" | "failed"> {
        const login = this.state.login;
        if (!login || !this.state.account) return "skipped";
        try {
            return await shareCatalogFromLibrary({
                account: this.account,
                fetch: this.services.fetch,
                crypto: nobleCrypto(this.services.random),
                gzip: gzipBytes,
                store: this.shared,
                login,
                library: this.state.library,
                force,
                log: (tag, message) => log.info(tag, message),
            });
        } catch (error) {
            log.warn("AppModel", "share catalog", error);
            return "failed";
        }
    }

    /** Try again after a share failure. */
    async retryShare(): Promise<void> {
        this.set({ share: { busy: true, result: null }, refresh: { ...this.state.refresh, busy: true, result: null } });
        const channels = await this.shareChannelsNow(true);
        const catalog = await this.shareCatalogNow(true);
        const ok = channels !== "failed" && catalog !== "failed";
        this.set({
            share: { busy: false, result: { ok, text: ok ? t.sharedOk : t.shareFailed } },
            refresh: { busy: false, result: { ok, text: ok ? t.refreshed : t.shareFailed } },
        });
    }

    /** Settings › Back up now: a spinner, then how it ended. */
    async backupNow(): Promise<void> {
        if (!this.state.account || this.state.backup.busy) return;
        this.set({ backup: { busy: true, result: null }, share: { busy: true, result: null } });
        const ok = await this.runBackupSync();
        this.set({
            backup: {
                busy: false,
                result: { ok, text: ok ? t.backedUp : t.backupFailed },
            },
            share: { busy: false, result: ok ? { ok: true, text: t.sharedOk } : { ok: false, text: t.shareFailed } },
        });
    }

    async signOutOfAccount(): Promise<void> {
        if (!this.state.account) return;
        await this.account.signOut();
        await this.forgetProfiles();
        await forgetBackupSync(this.shared).catch((e) => log.warn("AppModel", "forget backup", e));
        this.set({ account: null, accountCheck: { busy: false, result: null }, backup: { busy: false }, share: { busy: false } });
    }

    // ---- Profiles (docs/decisions/profiles.md) ----

    /** The profile in use: the one picked, or an account's only profile. */
    currentProfile(): Profile | null {
        const list = this.state.profiles.profiles;
        return list.find((p) => p.id === this.state.profileId) ?? (list.length === 1 ? list[0] : null);
    }

    /** The profiles, the one used last and the teams followed, as the stick last read them (none while signed out). */
    private async readProfiles(): Promise<void> {
        try {
            const [raw, who, follows, lists, history] = await Promise.all([
                this.shared.get(PROFILES_KEY),
                this.shared.get(PROFILE_KEY),
                this.shared.get(FOLLOWS_KEY),
                this.shared.get(LISTS_KEY),
                this.shared.get(HISTORY_KEY),
            ]);
            const keptLists = lists ? (JSON.parse(lists) as AccountLists) : null;
            if (keptLists && keptLists.lists && keptLists.edits) this.set({ lists: keptLists });
            const keptHistory = history ? (JSON.parse(history) as AccountHistory) : null;
            this.accountHistory = keptHistory && typeof keptHistory === "object" ? keptHistory : NO_HISTORY;
            const kept = raw ? (JSON.parse(raw) as AccountProfiles) : null;
            const list = kept && Array.isArray(kept.profiles) ? kept : NO_PROFILES;
            const followed: unknown = follows ? JSON.parse(follows) : [];
            this.set({
                profiles: list,
                profileId: list.profiles.length > 1 && list.profiles.some((p) => p.id === who) ? who : null,
                follows: Array.isArray(followed) ? followed.filter((x): x is string => typeof x === "string") : [],
            });
        } catch (error) {
            log.warn("AppModel", "profiles", error);
        }
    }

    /**
     * Reads the profiles, the parental PIN and the teams followed from the account's backup. Offline, the ones read
     * last stay. A profile removed on the phone stops being used; new profiles ask "Who's watching?" on Live TV.
     */
    async refreshProfiles(): Promise<void> {
        if (!this.state.account) return;
        const text = await this.account.backup().catch(() => null);
        if (!text) return;
        await this.takeBackup(text, { opening: true });
    }

    /** The profiles, lists, renamed channels and followed teams in the backup, as read or as the stick just saved it. */
    private async takeBackup(
        text: string,
        { opening = false, settingsAlreadyApplied = false, previousGuideOffset = this.state.prefs.guideOffsetMinutes } = {},
    ): Promise<void> {
        const read = profilesFromBackup(text);
        const follows = followsFromBackup(text);
        const lists = listsFromBackup(text);
        const history = historyFromBackup(text);
        const seen = seenFromBackup(text);
        const guideFixes = guideFixesFromBackup(text);
        this.accountHistory = history;
        this.accountSeen = seen;
        launchSafely("trackers.adopt", () => this.adoptTrackers(text));
        launchSafely("opensubtitles.adopt", () => this.adoptSubtitles(text));
        await Promise.all([
            this.shared.set(PROFILES_KEY, JSON.stringify(read)),
            this.shared.set(FOLLOWS_KEY, JSON.stringify(follows)),
            this.shared.set(LISTS_KEY, JSON.stringify(lists)),
            this.shared.set(HISTORY_KEY, JSON.stringify(history)),
            this.shared.set(GUIDE_FIXES_KEY, JSON.stringify(guideFixes)),
        ]).catch((e) => log.warn("AppModel", "save profiles", e));
        const before = this.state.profileId;
        const first = this.state.profiles.profiles[0]?.id;
        const editsChanged = JSON.stringify(lists.edits) !== JSON.stringify(this.state.lists.edits);
        const fixesChanged = JSON.stringify(guideFixes) !== JSON.stringify(this.state.guideFixes);
        // Join TV settings and captions from the backup without a push (push waits for Back up now / QuietStart sync).
        if (!settingsAlreadyApplied) {
            try {
                const copy = syncCopyOf(parseKeepingIds(text));
                await this.adoptBackupSettings(tvSettingsFromBackup(copy?.settings), startTabFromBackup(copy?.settings));
                const { introsFromCopy } = await import("@tuned/shared/backup-sync");
                await replaceIntros(this.shared, introsFromCopy(copy)).catch((e) => log.warn("AppModel", "intros from backup", e));
                const { saveSeriesRules, seriesRulesFromCopy } = await import("@tuned/shared/series-rules");
                await saveSeriesRules(this.shared, seriesRulesFromCopy(copy)).catch((e) =>
                    log.warn("AppModel", "series rules from backup", e),
                );
            } catch (error) {
                log.warn("AppModel", "settings from backup", error);
            }
        }
        const offsetChanged = previousGuideOffset !== this.state.prefs.guideOffsetMinutes;
        this.set({
            profiles: read,
            follows,
            lists: editsChanged ? lists : { ...lists, edits: this.state.lists.edits },
            guideFixes,
            grid: fixesChanged || offsetChanged ? this.withGuideFixes(this.state.grid, guideFixes) : this.state.grid,
        });
        const still = read.profiles.length > 1 && read.profiles.some((p) => p.id === before) ? before : null;
        if (still !== before || first !== read.profiles[0]?.id) await this.switchProfile(still);
        else {
            await this.syncProgressFromAccount();
            await this.syncSeenFromAccount();
        }
        if (opening && read.profiles.length > 1 && !this.picked && isHomeTab(this.state.route)) this.go("profiles");
        else this.showFavourites();
    }

    private async forgetProfiles(): Promise<void> {
        this.accountHistory = NO_HISTORY;
        this.accountSeen = NO_SEEN;
        await Promise.all([
            this.shared.remove(PROFILES_KEY),
            this.shared.remove(PROFILE_KEY),
            this.shared.remove(FOLLOWS_KEY),
            this.shared.remove(LISTS_KEY),
            this.shared.remove(HISTORY_KEY),
        ]).catch((e) => log.warn("AppModel", "forget profiles", e));
        const had = this.state.profileId;
        this.set({ profiles: NO_PROFILES, follows: [], lists: NO_LISTS, listFor: null });
        if (had) await this.switchProfile(null);
        else this.showFavourites();
    }

    /** Whether "Who's watching?" has been answered since the app opened. */
    get answered(): boolean {
        return this.picked;
    }

    /** "Who's watching?" from Settings or the top bar. */
    openProfiles(): void {
        this.go("profiles");
    }

    /** Which PIN picking `to` needs (`lockFor`): its own, the parental one leaving a kids profile, or none. */
    lockFor(to: Profile): "none" | "profile" | "parental" {
        const using = this.currentProfile();
        if (using?.id === to.id && this.picked) return "none";
        return lockFor(using, to, this.state.profiles.parentalPin);
    }

    /**
     * Checks a PIN against its hash, five wrong in a row waiting 30 seconds (`PinThrottle`): "ok", "wrong" or "wait".
     */
    async checkPin(pin: string, hash: string | null): Promise<"ok" | "wrong" | "wait"> {
        if (this.pins.waiting()) return "wait";
        const ok = await verifyPin(noblePbkdf2, pin, hash).catch((error: unknown) => {
            log.warn("AppModel", "pin", error);
            return false;
        });
        return this.pins.record(ok);
    }

    /** Watches as `id` from now on, its PIN asked already: its favourites and Continue watching, kids rules, then Home. */
    async useProfile(id: string): Promise<void> {
        this.picked = true;
        await this.shared.set(PROFILE_KEY, id).catch((e) => log.warn("AppModel", "save profile", e));
        if (id !== this.state.profileId) await this.switchProfile(id);
        await this.seedFavourites();
        await this.syncProgressFromAccount();
        await this.syncSeenFromAccount();
        const last = await this.lastChannels.load(this.state.playlistId, this.state.profileId).catch(() => null);
        const start = resolveStartChannel(last, this.shownChannels());
        if (start) this.set({ channelId: start.id });
        this.set({ route: this.homeRoute() });
        launchSafely("profile.autostart", () => this.maybeStartLastChannel());
    }

    private async switchProfile(id: string | null): Promise<void> {
        // What the PIN opened stays open for the profile that typed it only.
        this.lockSession.relock();
        this.lockCancelled();
        this.set({
            profileId: id,
            category: null,
            movieCategory: null,
            showCategory: null,
            movieLanguage: null,
            showLanguage: null,
            movieGenres: [],
            showGenres: [],
            genreMasks: {},
            genreProgress: null,
            liveQuick: {},
        });
        this.memo.clear();
        this.keepFor(this.state.playlistId);
        await this.loadKept();
        await this.syncProgressFromAccount();
        await this.syncSeenFromAccount();
        await this.loadBrowseFilters();
    }

    private accountHistory: AccountHistory = NO_HISTORY;
    /** The progress store's key for the playlist and profile in use (Continue watching's account snapshot sits beside it). */
    private progressStoreKey = "";
    /** Last time an in-progress film or episode was pushed to the account while still playing. */
    private lastProgressSyncAt = 0;
    /** Last quiet resume pull ([syncSoon]); coalesces AppState active flips. */
    private lastResumeSyncAt = 0;
    private accountSeen: AccountSeen = NO_SEEN;

    /** Merges the signed-in profile's watch history from the account backup into local Continue Watching and resume times. */
    private async syncProgressFromAccount(): Promise<void> {
        const profile = this.state.account ? this.currentProfile() : null;
        if (!profile) return;
        // A profile the account's history doesn't know (not read yet) says nothing about what was removed.
        const entries = this.accountHistory[profile.id];
        if (!entries) return;
        const byHex = new Map<string, { id: string; titleId: string }>();
        for (const m of this.state.library?.movies ?? []) {
            if (m.url) byHex.set(androidIdHex("movie", m.url, m.name), { id: m.id, titleId: m.id });
        }
        for (const s of this.state.library?.shows ?? []) {
            for (const ep of s.episodes ?? []) {
                byHex.set(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? ""), { id: ep.id, titleId: s.id });
            }
        }
        for (const [showId, eps] of Object.entries(this.state.episodes)) {
            for (const ep of eps) {
                byHex.set(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? ""), { id: ep.id, titleId: showId });
            }
        }
        // Titles removed from Continue watching on another device leave here too (Android deletes their rows).
        if (this.state.library) {
            await dropRemovedElsewhere({
                store: this.shared,
                key: this.progressStoreKey,
                progress: this.progress,
                profileId: profile.id,
                entries,
                localIdOf: (androidId) => {
                    const hex = idToHex(androidId);
                    return (hex && byHex.get(hex)?.id) || null;
                },
            }).catch((e) => log.warn("AppModel", "continue removed elsewhere", e));
        }
        const mapped: Watched[] = [];
        for (const entry of entries) {
            const hex = idToHex(entry.itemId);
            const found = hex ? byHex.get(hex) : undefined;
            if (!found) continue;
            mapped.push({
                id: found.id,
                titleId: found.titleId,
                at: Math.round(entry.positionMs / 1000),
                length: Math.round(entry.durationMs / 1000),
                watchedAt: entry.watchedAt,
            });
        }
        if (mapped.length) await this.progress.merge(mapped).catch((e) => log.warn("AppModel", "merge progress", e));
        await this.syncRecentFromAccount();
    }

    /** Merges the signed-in profile's seen episodes from the account into the local new-episode list. */
    private async syncSeenFromAccount(): Promise<void> {
        const profile = this.state.account ? this.currentProfile() : null;
        if (!profile || !this.seenEpisodes) return;
        const entries = this.accountSeen[profile.id] ?? [];
        if (!entries.length) return;
        const byHex = new Map<string, string>();
        for (const s of this.state.library?.shows ?? []) {
            for (const ep of s.episodes ?? []) {
                byHex.set(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? ""), ep.id);
            }
        }
        for (const [showId, eps] of Object.entries(this.state.episodes)) {
            for (const ep of eps) {
                byHex.set(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? ""), ep.id);
            }
            void showId;
        }
        for (const [showId, eps] of Object.entries(this.state.library?.deferredEpisodes ?? {})) {
            for (const ep of eps) {
                byHex.set(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? ""), ep.id);
            }
            void showId;
        }
        await this.seenEpisodes
            .merge(entries, (itemId) => {
                const hex = idToHex(itemId);
                return hex ? (byHex.get(hex) ?? null) : null;
            })
            .catch((e) => log.warn("AppModel", "merge seen", e));
    }

    private episodeIdsFor(title: Title): string[] {
        const loaded = this.episodesOf(title);
        if (loaded?.length) return loaded.map((e) => e.id);
        const deferred = this.state.library?.deferredEpisodes?.[title.id];
        return deferred?.map((e) => e.id) ?? [];
    }

    private episodeAndroidId(title: Title, episode: Episode): string | null {
        return hexToId(androidIdHex("show", episode.url, episode.rawName ?? episode.name ?? title.name));
    }

    /** Records that this show was opened; keeps New badges for episodes not seen before. */
    private async noteShowOpened(title: Title, episodes: readonly Episode[]): Promise<void> {
        if (!episodes.length || !this.seenEpisodes) return;
        const key = showKey(title.name);
        const ids = episodes.map((e) => e.id);
        const fresh = this.seenEpisodes.freshIds(key, ids);
        await this.seenEpisodes.markOpened(key, ids);
        this.set({ freshEpisodes: new Set(fresh) });
        const profile = this.state.account ? this.currentProfile() : null;
        if (!profile) return;
        const androidIds = episodes.map((e) => this.episodeAndroidId(title, e)).filter((id): id is string => !!id);
        if (!androidIds.length) return;
        this.pushSeen(profile.id, key, androidIds);
    }

    private pushHistoryRow(profileId: string, itemId: string, positionMs: number, durationMs: number): void {
        const change: ListChange = {
            op: "history",
            profileId,
            itemId,
            positionMs,
            durationMs,
            watchedAt: Date.now(),
        };
        const run = this.changes.then(async () => {
            try {
                const done = await changeBackup(this.account, change, { random: (b) => (b.set(this.services.random(b.length)), b) });
                if ("text" in done) {
                    const history = historyFromBackup(done.text);
                    this.accountHistory = history;
                    this.accountSeen = seenFromBackup(done.text);
                    await this.shared.set(HISTORY_KEY, JSON.stringify(history)).catch(() => undefined);
                }
            } catch (error) {
                log.warn("AppModel", "push history", error);
            }
        });
        this.changes = run.catch(() => null);
    }

    private pushSeen(profileId: string, show: string, itemIds: readonly string[]): void {
        const change: ListChange = { op: "seen", profileId, showKey: show, itemIds };
        const run = this.changes.then(async () => {
            try {
                const done = await changeBackup(this.account, change, { random: (b) => (b.set(this.services.random(b.length)), b) });
                if ("text" in done) {
                    this.accountSeen = seenFromBackup(done.text);
                    await this.syncSeenFromAccount();
                }
            } catch (error) {
                log.warn("AppModel", "push seen", error);
            }
        });
        this.changes = run.catch(() => null);
    }

    /** Android's StableId for a movie or episode currently being played. */
    private vodAndroidId(vod: Playable): string | null {
        const direct = this.androidIdOf(vod.id);
        if (direct) return direct;
        const titleId = vod.titleId ?? this.state.title?.id;
        if (!titleId) return null;
        const show = this.state.library?.shows.find((s) => s.id === titleId);
        const eps = this.state.episodes[titleId] ?? show?.episodes ?? [];
        const ep = eps.find((e) => e.id === vod.id);
        if (!ep) return null;
        return hexToId(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? vod.title));
    }

    /** Sends a movie or episode's resume time to the account backup in the background (best-effort, never blocks UI). */
    private pushHistory(vod: Playable, atSec: number, lengthSec: number): void {
        const profile = this.state.account ? this.currentProfile() : null;
        if (!profile || vod.replay || atSec < 5) return;
        const itemId = this.vodAndroidId(vod);
        if (!itemId) return;
        const change: ListChange = {
            op: "history",
            profileId: profile.id,
            itemId,
            positionMs: Math.round(atSec * 1000),
            durationMs: Math.round(lengthSec * 1000),
            watchedAt: Date.now(),
        };
        const run = this.changes.then(async () => {
            try {
                const done = await changeBackup(this.account, change, { random: (b) => (b.set(this.services.random(b.length)), b) });
                if ("text" in done) {
                    const history = historyFromBackup(done.text);
                    this.accountHistory = history;
                    await this.shared.set(HISTORY_KEY, JSON.stringify(history)).catch(() => undefined);
                }
            } catch (error) {
                log.warn("AppModel", "push history", error);
            }
        });
        this.changes = run.catch(() => null);
    }

    // ---- Account Favourites and your own lists (docs/decisions/lists.md) ----

    /** Account favourites matched on this stick (channels, movies and whole shows), in Favourites order. */
    private accountFavs: string[] = [];
    private index: { lineup: unknown; library: unknown; byHex: Map<string, string> } | null = null;

    /**
     * This playlist's channels, movies and whole shows by Android's id (as hex), built once per download. Shows use
     * `StableId.show` (`showFavouriteId`), not a stream id, so they match the phone and Android TV.
     */
    private androidIndex(): Map<string, string> {
        const { lineup, library } = this.state;
        if (this.index && this.index.lineup === lineup && this.index.library === library) return this.index.byHex;
        const byHex = new Map<string, string>();
        for (const c of lineup?.channels ?? []) byHex.set(androidIdHex("live", c.url, c.name), c.id);
        for (const m of library?.movies ?? []) if (m.url) byHex.set(androidIdHex("movie", m.url, m.name), m.id);
        for (const s of library?.shows ?? []) byHex.set(showFavouriteIdHex(searchText(s.name)), s.id);
        this.index = { lineup, library, byHex };
        return byHex;
    }

    /**
     * Android's stream id for a channel or movie on this stick (for your own lists). Null for a show: lists hold only
     * channels and movies (lists.md); whole-show Favourites use [favouriteAndroidIdOf] instead.
     */
    androidIdOf(id: string): string | null {
        const channel = this.state.lineup?.channels.find((c) => c.id === id);
        if (channel) return hexToId(androidIdHex("live", channel.url, channel.name));
        const movie = this.state.library?.movies.find((m) => m.id === id);
        return movie?.url ? hexToId(androidIdHex("movie", movie.url, movie.name)) : null;
    }

    /** Android's backup id for Favourites: a whole show's `showFavouriteId`, else the stream's id. */
    favouriteAndroidIdOf(id: string): string | null {
        const stream = this.androidIdOf(id);
        if (stream) return stream;
        const show = this.state.library?.shows.find((s) => s.id === id);
        return show ? showFavouriteId(searchText(show.name)) : null;
    }

    /** The stick's ids for Android ids, in their order, leaving out what this playlist doesn't have. */
    private onStick(androidIds: readonly string[]): string[] {
        const index = this.androidIndex();
        return androidIds.flatMap((a) => {
            const hex = idToHex(a);
            const id = hex ? index.get(hex) : undefined;
            return id ? [id] : [];
        });
    }

    /**
     * Favourites as shown: signed in to an account with profiles, the account's (channels, movies and whole shows, as
     * the phone and website keep them); otherwise the stick's own, per playlist and profile.
     */
    private showFavourites(fromAccount = true): void {
        const profile = this.state.account ? this.currentProfile() : null;
        const local = this.favourites?.ordered ?? [...(this.favourites?.all ?? [])];
        if (!profile) return this.set({ favourites: new Set(local) });
        if (fromAccount) this.accountFavs = this.onStick(profile.favourites);
        // Whole shows come from onStick via showFavouriteIdHex; account order is kept.
        this.set({ favourites: new Set(this.accountFavs) });
    }

    /** Live watches from the account (Android's rememberChannel: no duration) join the Recent chip. */
    private async syncRecentFromAccount(): Promise<void> {
        const profile = this.state.account ? this.currentProfile() : null;
        if (!profile || !this.recent) return;
        const entries = this.accountHistory[profile.id] ?? [];
        if (!entries.length) return;
        const mapped: RecentWatch[] = [];
        for (const entry of entries) {
            if (entry.durationMs > 0) continue;
            const ids = this.onStick([entry.itemId]);
            if (ids[0]) mapped.push({ id: ids[0], watchedAt: entry.watchedAt });
        }
        if (mapped.length) await this.recent.merge(mapped).catch((e) => log.warn("AppModel", "merge recent", e));
    }

    /** Favourite live channels in Favourites order, for Settings › Order favourites. */
    favouriteChannels(): Channel[] {
        return favouritesInOrder(this.shownChannels(), [...this.state.favourites]);
    }

    /** Moves a favourite channel by one place (−1 up, +1 down); the list updates at once. */
    async moveFavouriteChannel(from: number, by: number): Promise<void> {
        const channels = this.favouriteChannels();
        const ordered = moveFavourite(
            channels.map((c) => c.id),
            from,
            by,
        );
        if (ordered.every((id, i) => id === channels[i]?.id)) return;
        const before = [...this.state.favourites];
        const live = new Set(ordered);
        const next = [...ordered, ...before.filter((id) => !live.has(id))];
        const profile = this.state.account ? this.currentProfile() : null;
        if (!profile) {
            await this.favourites.reorder(next);
            return;
        }
        const accountBefore = this.accountFavs;
        // Keep movies and whole shows after the reordered channels.
        this.accountFavs = [...ordered, ...accountBefore.filter((id) => !live.has(id))];
        this.showFavourites(false);
        const androidIds = ordered.flatMap((id) => {
            const android = this.androidIdOf(id);
            return android ? [android] : [];
        });
        const failed = await this.changeAccount("favourite_order", {
            op: "favourite_order",
            profileId: profile.id,
            itemIds: androidIds,
        });
        if (!failed) return;
        this.accountFavs = accountBefore;
        this.showFavourites(false);
        this.say({ on: true, name: "", text: t.listProblem[failed] });
    }

    /** Kept for the callers that matched favourites before they lived in the account. */
    private async seedFavourites(): Promise<void> {
        this.showFavourites();
    }

    /** Your own lists for the profile in use; Premium, as on Android, so none on a free or signed-out stick. */
    myLists(): readonly UserList[] {
        const profile = this.state.account ? this.currentProfile() : null;
        return profile && hasPremium(this.state.account) ? (this.state.lists.lists[profile.id] ?? []) : [];
    }

    /** Whether "Add to list" can save: a profile in the account, and Premium. */
    canUseLists(): boolean {
        return !!this.state.account && !!this.currentProfile() && hasPremium(this.state.account);
    }

    /** What of `items` is in `list`: channels in the order they were added, movies in the playlist's order. */
    inList<T extends { id: string }>(list: UserList, items: readonly T[]): T[] {
        const ids = this.onStick(list.items);
        const byId = new Map(items.map((x) => [x.id, x]));
        const found = ids.flatMap((id) => byId.get(id) ?? []);
        if (found.length && "url" in found[0] && "number" in found[0]) return found;
        const set = new Set(ids);
        return items.filter((x) => set.has(x.id));
    }

    /** Each list holding something of a kind, with how many, after Favourites in Live TV and Movies. */
    listCategories(kind: "live" | "movies"): { id: string; name: string; count: number }[] {
        const items: readonly { id: string }[] = kind === "live" ? this.shownChannels() : this.shownTitles("movies");
        return this.myLists()
            .map((l) => ({ id: LIST + l.id, name: l.name, count: this.inList(l, items).length }))
            .filter((c) => c.count > 0);
    }

    /** Hold OK on a channel, or a movie page's button: "Add to list" with Favourites first. */
    openAddToList(id: string, name: string): void {
        this.set({ listFor: { id, name }, listSave: { busy: null, problem: null } });
    }

    closeAddToList(): void {
        this.set({ listFor: null });
    }

    private changes: Promise<unknown> = Promise.resolve();

    /** Makes `change` in the account's backup, after any change still saving. Null when it stuck. */
    private changeAccount(busy: string, change: ListChange): Promise<ListProblem | null> {
        const run = this.changes.then(async (): Promise<ListProblem | null> => {
            this.set({ listSave: { busy, problem: null } });
            let problem: ListProblem | null = null;
            try {
                const done = await changeBackup(this.account, change, { random: (b) => (b.set(this.services.random(b.length)), b) });
                if ("problem" in done) problem = done.problem;
                else await this.takeBackup(done.text);
            } catch (error) {
                log.warn("AppModel", "change account", error);
                problem = "offline";
            }
            if (problem) log.info("Lists", `A change to the account didn't stick: ${problem}`);
            this.set({ listSave: { busy: null, problem } });
            return problem;
        });
        this.changes = run.catch(() => null);
        return run;
    }

    /** Ticks or unticks a list for the item "Add to list" is open for. */
    async setInList(listId: string, on: boolean): Promise<void> {
        const profile = this.currentProfile();
        const item = this.state.listFor && this.androidIdOf(this.state.listFor.id);
        if (!profile || !item) return;
        await this.changeAccount(listId, { op: "list_item", profileId: profile.id, listId, itemId: item, on });
    }

    /** A new list with the item "Add to list" is open for already inside. True when it stuck. */
    async newList(name: string): Promise<boolean> {
        const profile = this.currentProfile();
        const item = this.state.listFor ? this.androidIdOf(this.state.listFor.id) : null;
        if (!profile) return false;
        const change: ListChange = { op: "list_add", profileId: profile.id, name, ...(item ? { itemId: item } : {}) };
        return !(await this.changeAccount("new", change));
    }

    /** Settings › Your lists › Delete (pressed twice). Renaming stays on the phone or website. */
    async deleteList(listId: string): Promise<boolean> {
        const profile = this.currentProfile();
        if (!profile) return false;
        return !(await this.changeAccount(listId, { op: "list_delete", profileId: profile.id, listId }));
    }

    /** Whether this build has the service's id; without it, nothing of it shows. */
    trackerAvailable(name: Tracker): boolean {
        return this.trackers[name].available;
    }

    /** Trakt and Simkl are Premium, as on Android ([trakt](trakt.md), [simkl](simkl.md)). */
    trackerOn(name: Tracker): boolean {
        return this.trackers[name].available && hasPremium(this.state.account);
    }

    private setTracker(name: Tracker, patch: Partial<TrackerView>): void {
        const trackers = this.state.trackers;
        this.set({ trackers: { ...trackers, [name]: { ...trackers[name], ...patch } } });
    }

    private async readTrackers(): Promise<void> {
        await Promise.all(TRACKERS.map((name) => this.readTracker(name)));
    }

    private async readTracker(name: Tracker): Promise<void> {
        try {
            const tracker = this.trackers[name];
            const [now, scrobble] = await Promise.all([tracker.state(), tracker.scrobbleOn()]);
            this.setTracker(name, { signedIn: now.signedIn, user: now.user, scrobble });
        } catch (e) {
            log.warn("AppModel", `${name} state`, e);
        }
    }

    /** The phone's sign-ins and Scrobble switches from the account's backup, taken when newer (one sign-in covers every device). */
    private async adoptTrackers(text: string): Promise<void> {
        const found = {
            trakt: { session: traktFromBackup(text), scrobble: traktScrobbleFromBackup(text) },
            simkl: { session: simklFromBackup(text), scrobble: simklScrobbleFromBackup(text) },
        };
        for (const name of TRACKERS) {
            const tracker = this.trackers[name];
            const { session, scrobble } = found[name];
            const took = await (tracker as Simkl).adopt(session);
            if (took && scrobble !== null) await tracker.setScrobble(scrobble);
            if (took) await this.readTracker(name);
        }
    }

    /**
     * Settings › Trakt or Simkl › Connect: shows a code to type at trakt.tv/activate or simkl.com/pin and asks each few
     * seconds until it's typed, runs out, or the person goes back. The tokens stay on the stick and are never logged.
     */
    async connectTracker(name: Tracker): Promise<void> {
        if (this.state.trackers[name].busy) return;
        const tracker = this.trackers[name];
        const run = ++this.trackerRun[name];
        const stale = () => run !== this.trackerRun[name];
        this.setTracker(name, { busy: true, code: null, problem: null });
        const code = await tracker.startSignIn();
        if (stale()) return;
        if (!code) return this.setTracker(name, { busy: false, problem: "offline" });
        this.setTracker(name, { code });
        let wait = code.intervalMs;
        for (;;) {
            await new Promise((resolve) => setTimeout(resolve, wait));
            if (stale()) return;
            const answer = await tracker.pollSignIn(code);
            if (stale()) return;
            if (answer === "waiting") continue;
            if (answer === "slow down") {
                wait = name === "trakt" ? Trakt.slowDown(wait) : Simkl.slowDown(wait);
                continue;
            }
            if (typeof answer === "object") {
                return this.setTracker(name, { busy: false, code: null, signedIn: true, user: answer.user, problem: null });
            }
            return this.setTracker(name, { busy: false, code: null, problem: answer });
        }
    }

    /** Back, or the Back button, while the code shows. */
    cancelTracker(name: Tracker): void {
        this.trackerRun[name]++;
        this.setTracker(name, { busy: false, code: null });
    }

    /** Settings › Disconnect: forgets the sign-in and tells the service to drop the token. */
    async disconnectTracker(name: Tracker): Promise<void> {
        this.setTracker(name, { busy: true, problem: null });
        await this.trackers[name].signOut().catch((e) => log.warn("AppModel", `${name} sign out`, e));
        this.setTracker(name, { busy: false, signedIn: false, user: null });
    }

    async setTrackerScrobble(name: Tracker, on: boolean): Promise<void> {
        this.setTracker(name, { scrobble: on });
        await this.trackers[name].setScrobble(on).catch((e) => log.warn("AppModel", `${name} scrobble`, e));
    }

    /** Clears a finished or failed import result so the Settings row goes back to its idle summary. */
    clearTrackerImport(name: Tracker): void {
        const current = this.state.trackers[name].import;
        if (current?.kind === "done" || current?.kind === "failed") this.setTracker(name, { import: null });
    }

    /**
     * Settings › Import watched history: pulls the service's watched films and episodes, matches them to this playlist,
     * and marks them watched for the profile in use (docs/decisions/trakt.md, simkl.md).
     */
    async importTrackerHistory(name: Tracker): Promise<void> {
        const view = this.state.trackers[name];
        if (!view.signedIn || (view.import && view.import.kind !== "done" && view.import.kind !== "failed")) return;
        this.clearTrackerImport(name);
        const tracker = this.trackers[name];
        await importWatchedHistory(
            {
                get signedIn() {
                    return !!view.signedIn;
                },
                watchedHistory: () => tracker.watchedHistory(),
            },
            {
                films: async () =>
                    (this.state.library?.movies ?? []).flatMap((m) => {
                        if (!m.url) return [];
                        return [localFilm(m.id, m.id, m.name, m.year ?? null, hexToId(androidIdHex("movie", m.url, m.name)))];
                    }),
                episodes: async () => this.playlistEpisodesForImport(),
                unresolvedShows: async () => this.unresolvedShowsForImport(),
                resolveEpisodes: (show) => this.resolveShowEpisodesForImport(show.id),
                savePending: (pending) => savePendingImports(this.shared, this.state.playlistId, pending),
                mark: (matches) => this.markImported(matches),
                onProgress: (progress) => this.setTracker(name, { import: progress }),
                log: (message) => log.info(name === "trakt" ? "Trakt" : "Simkl", message),
            },
        );
    }

    /** Episode rows already on the stick (M3U catalogue, deferred episodes, or previously opened Xtream shows). */
    private playlistEpisodesForImport() {
        const library = this.state.library;
        if (!library) return [];
        const out = [];
        for (const show of library.shows) {
            const episodes = this.state.episodes[show.id] ?? show.episodes ?? library.deferredEpisodes?.[show.id] ?? [];
            for (const ep of episodes) {
                if (!(ep.season > 0 && ep.episode > 0)) continue;
                out.push(
                    localEpisode(
                        ep.id,
                        show.id,
                        show.name,
                        show.year ?? null,
                        ep.season,
                        ep.episode,
                        hexToId(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? "")),
                    ),
                );
            }
        }
        return out;
    }

    /** Stand-ins with no episode rows on the stick yet (Xtream / portal / media), for history-import resolve. */
    private unresolvedShowsForImport() {
        const library = this.state.library;
        if (!library) return [];
        return library.shows.flatMap((show) => {
            const loaded = this.state.episodes[show.id] ?? show.episodes ?? library.deferredEpisodes?.[show.id];
            if (loaded?.length) return [];
            return [localShow(show.id, show.name, show.year ?? null)];
        });
    }

    /** Metadata-only episode load for one show during import (never a stream). */
    private async resolveShowEpisodesForImport(showId: string) {
        const show = this.state.library?.shows.find((s) => s.id === showId);
        if (!show) return [];
        await this.loadEpisodes(show);
        const episodes = this.state.episodes[show.id] ?? show.episodes ?? this.state.library?.deferredEpisodes?.[show.id] ?? [];
        return episodes.flatMap((ep) => {
            if (!(ep.season > 0 && ep.episode > 0)) return [];
            return [
                localEpisode(
                    ep.id,
                    show.id,
                    show.name,
                    show.year ?? null,
                    ep.season,
                    ep.episode,
                    hexToId(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? "")),
                ),
            ];
        });
    }

    /** Applies Trakt/Simkl marks kept until this show's episodes landed. */
    private async applyPendingImportFor(title: Title, episodes: readonly Episode[]): Promise<void> {
        const rows = episodes.flatMap((ep) => {
            if (!(ep.season > 0 && ep.episode > 0)) return [];
            return [
                localEpisode(
                    ep.id,
                    title.id,
                    title.name,
                    title.year ?? null,
                    ep.season,
                    ep.episode,
                    hexToId(androidIdHex("show", ep.url, ep.rawName ?? ep.name ?? "")),
                ),
            ];
        });
        const matches = await applyPendingImports(this.shared, this.state.playlistId, rows);
        if (matches.length) await this.markImported(matches);
    }

    private async markImported(matches: readonly ImportMatch[]): Promise<void> {
        await this.progress.markFromImport(matches);
        const profile = this.currentProfile();
        if (!profile) return;
        const changes = matches.flatMap((match) => {
            if (!match.androidId) return [];
            const length = Math.max(1, Math.round((this.progress.all.find((w) => w.id === match.id)?.length ?? 1) * 1000));
            return [
                {
                    op: "history" as const,
                    profileId: profile.id,
                    itemId: match.androidId,
                    positionMs: length,
                    durationMs: length,
                    watchedAt: match.watchedAt,
                },
            ];
        });
        if (!changes.length) return;
        const done = await changeBackup(this.account, changes, {
            random: (b) => (b.set(this.services.random(b.length)), b),
        }).catch((e) => {
            log.warn("AppModel", "import account sync", e);
            return { problem: "offline" as const };
        });
        if ("problem" in done) log.warn("AppModel", `import account sync: ${done.problem}`);
        else await this.takeBackup(done.text).catch((e) => log.warn("AppModel", "import backup", e));
    }

    /** The player paused or went on (the remote's play and pause), told to Trakt and Simkl as Android does. */
    pauseChanged(paused: boolean): void {
        if (!this.scrobbling) return;
        this.scrobbleSend(paused ? "pause" : "start", this.scrobbling);
    }

    /** A movie or episode started playing: tells each service once per play, from where it is. */
    private scrobbleStart(): void {
        const media = this.state.vod?.scrobble;
        if (!media || this.state.vod?.replay || this.scrobbling === media) return;
        this.scrobbling = media;
        this.scrobbleSend("start", media);
    }

    /** It ended, closed or something else was picked: a stop with how far it got (watched from 80%). */
    private scrobbleEnd(): void {
        const media = this.scrobbling;
        this.scrobbling = null;
        if (media) this.scrobbleSend("stop", media);
    }

    private scrobbleSend(kind: "start" | "pause" | "stop", media: ScrobbleMedia): void {
        const where = this.services.player.position?.() ?? { at: 0, length: 0 };
        const progress = simklProgress(where.at * 1000, where.length * 1000);
        for (const name of TRACKERS) {
            const view = this.state.trackers[name];
            if (!this.trackerOn(name) || !view.signedIn || !view.scrobble) continue;
            launchSafely(`${name}.${kind}`, async () => {
                const answer = await this.trackers[name].scrobble(kind, media, progress);
                if (answer === "signed out") await this.readTracker(name);
            });
        }
    }

    /** Sign out: back to how the stick was installed (AGENTS.md), the account signed out too. */
    async signOut(): Promise<void> {
        this.scrobbleEnd();
        await this.recording?.clearSchedule().catch((e) => log.warn("AppModel", "recordings", e));
        this.stopPeriodicRefresh();
        cancelOsRefreshSchedule();
        await this.stream.stop();
        this.trail.clear();
        for (const name of TRACKERS) await this.trackers[name].forget().catch((e) => log.warn("AppModel", `${name} forget`, e));
        await this.opensubtitles.forgetAccount().catch((e) => log.warn("AppModel", "opensubtitles forget", e));
        if (this.state.account) await this.account.signOut();
        await forgetBackupSync(this.shared).catch((e) => log.warn("AppModel", "forget backup", e));
        await this.channelScan.forget().catch((e) => log.warn("AppModel", "forget scan", e));
        await this.saved.reset();
        clearSecrets();
        this.settingsChanged.clear();
        this.lockSession.relock();
        this.lockCancelled();
        this.set({
            route: "signin",
            login: null,
            lineup: null,
            account: null,
            guide: {},
            channelId: null,
            category: null,
            refresh: { busy: false },
            accountCheck: { busy: false },
            backup: { busy: false },
            share: { busy: false },
            library: null,
            libraryLoad: { busy: false },
            movieCategory: null,
            showCategory: null,
            movieLanguage: null,
            showLanguage: null,
            movieGenres: [],
            showGenres: [],
            genreMasks: {},
            genreProgress: null,
            title: null,
            episodes: {},
            episodesLoad: { id: null, busy: false, failed: false },
            vod: null,
            trackers: NO_TRACKERS,
            positions: {},
            watching: [],
            watchedIds: new Set(),
            seen: [],
            freshEpisodes: new Set(),
            prefs: DEFAULT_PREFS,
            captions: DEFAULT_CAPTION_PREFS,
            favourites: new Set(),
            details: {},
            detailsLoad: { id: null, busy: false, failed: false },
            trailer: null,
            seasons: {},
            person: null,
            personPage: null,
            personLoad: { busy: false, failed: false },
            personPlayable: {},
            query: "",
            adding: false,
            grid: {},
            guideHits: [],
            guideFocus: null,
            gridLoad: { busy: false },
            searchGuideLoad: { busy: false },
            reminders: [],
            scheduledRecordings: [],
            recordings: [],
            recordingBusy: null,
            due: null,
            events: [],
            eventsLoad: { busy: false },
            follows: [],
            tune: null,
            playerNote: null,
            profiles: NO_PROFILES,
            profileId: null,
            lists: NO_LISTS,
            listFor: null,
            listSave: { busy: null, problem: null },
            continueSave: { busy: false, problem: null },
            externalSubs: null,
            opensubtitlesUser: null,
        });
        this.subtitleTried.clear();
        this.picked = false;
        this.endTune();
        this.backups?.cancel();
        this.clearReconnectTimer();
        this.gridAsked.clear();
        this.listAsked.clear();
        this.linkGuideRead = false;
        this.reminderClock.stop();
        this.generation++;
        this.saved_playlists = [];
        this.guideSearchSeq++;
        this.guideIndexPlaylist = null;
        this.keepFor(FIRST);
        this.showPlaylists(FIRST);
        await Promise.all([this.loadKept(), this.loadPrefs()]);
        this.libraryRead = false;
    }
}

/** Premium only from the Tuned account; "full" alone locks, and an outage keeps what the stick last heard. */
export function premiumText(account: AccountState | null): string {
    if (!account) return t.accountSignedOut;
    switch (account.seat) {
        case "active":
            return t.premiumOn;
        case "full":
            return t.premiumFull;
        case "none":
            return t.premiumNone;
        default:
            return account.premium ? t.premiumOn : t.premiumChecking;
    }
}

export const hasPremium = (account: AccountState | null) => !!account && account.premium && account.seat !== "full";

function recordingNotice(code: string | null): State["notice"] {
    if (!code) return null;
    const text =
        code === "saved"
            ? t.recordingSaved
            : code === "failed"
              ? t.recordingFailed
              : code === "premium"
                ? t.recordingPremium
                : code === "unsupported"
                  ? t.recordingUnsupported
                  : code === "unavailable"
                    ? t.recordingUnavailable
                    : null;
    return text ? { on: code === "saved", name: "", text } : null;
}

function rememberSecrets(login: Login | null): void {
    if (!login) return;
    if (login.kind === "xtream" || login.kind === "media") {
        if (login.username) addSecret(login.username);
        addSecret(login.password);
    } else if (login.kind === "stalker") {
        addSecret(login.mac);
        addSecret(login.portal);
    } else if (login.kind === "link") {
        addSecret(login.playlistUrl);
    }
}
