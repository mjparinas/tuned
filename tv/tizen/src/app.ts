// The app's state below the screens: playlists, the lists read from the device, the guide, refresh with its steps,
// the Tuned account and Premium. Screens read the stores here and call the functions; nothing here draws.
import { forgetSubtitles, takeSubtitlesFromBackup } from "./subtitles.ts";
import {
    LastChannels,
    TunedAccount,
    core,
    episodeShowName,
    isMediaShow,
    loadEpisodes,
    loadGuide,
    loadMediaGuide,
    loadPlaylist,
    LoadError,
    materializeShow,
    m3uShowKey,
    playlistName,
    playlistOpenPlan,
    redactor,
    resolveStartChannel,
    samePlaylist,
    startsOnLastChannel,
    type AccountState,
    type Item,
    type Kind,
    type PlaylistLogin,
    type Programme,
    type Step,
    SIGNED_OUT,
} from "@tuned/shared";
import { DEFAULT_CAPTION_PREFS, captionPrefsToSettings, parseCaptionPrefs, type CaptionPrefs } from "@tuned/shared/captions";
import { DEFAULT_PLAYER_PREFS, playerPrefs, type PlayerPrefs } from "@tuned/shared/player-prefs";
import { followsFromBackup } from "@tuned/shared/events";
import { keepFrom, nowNext as pickNowNext } from "@tuned/shared/guide";
import { NO_FIXES, isOffset, programmesForChannel, type GuideFixMap } from "@tuned/shared/guide-apply";
import type { GuideFixChange, GuideFixProblem } from "@tuned/shared/guide-fixes";
import { showFavouritesOnTv } from "@tuned/shared/favourites";
import { hiddenRegionSet, regionKey, withoutHiddenRegions } from "@tuned/shared/regions";
import { NO_PROFILES, favouritesOnTv, profilesFromBackup, webPbkdf2, type AccountProfiles, type Profile } from "@tuned/shared/profiles";
import { DEFAULT_TV_CALIBRATION, isAccent, normalizeCalibration, type Accent } from "@tuned/shared/tv-calibrate";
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
import { applyAppearance, calibrationOf } from "./appearance.ts";
import { routes, type Tab } from "./ui/nav.ts";
import {
    NO_HISTORY,
    NO_LISTS,
    historyFromBackup,
    listOnTv,
    listsFromBackup,
    withEdit,
    type AccountHistory,
    type AccountLists,
    type HistoryEntry,
} from "@tuned/shared/lists";
import { parseKeepingIds } from "@tuned/shared/lists";
import { syncCopyOf } from "@tuned/shared/backup-sync";
import { refreshDue } from "@tuned/shared/small-settings";
import { applyTvToSettings, fillItemsFromAccount, forgetBackupSync, syncAccountBackup } from "./backup.ts";
import { KIND, withoutHiddenGroups } from "@tuned/shared/pinned-groups";
import { orderWithPins } from "@tuned/shared/ordered-groups";
import { LockSession, isLocked, setChannelLock, setGroupLock } from "@tuned/shared/locks";
import { applyHiding, browsePrefs, lockRefused, searchLibrary, type BrowsePrefs } from "./browse.ts";
import { deadIds, filterHealth } from "./channel-health-filter.ts";
import {
    clearEverything,
    clearGuide,
    dropGeneration,
    kv,
    putDeferred,
    putItems,
    putProgrammes,
    readDeferred,
    readGuide,
    readKind,
} from "./db.ts";
import { log, safely } from "./log.ts";
import { tvFetch } from "./net.ts";
import { forgetKey, seal, unseal } from "./secret.ts";
import { store } from "./state.ts";
import { readPlaylistFile, removePlaylistFile } from "./playlist-files.ts";
import { deviceName, onTv } from "./tizen.ts";

export interface SavedPlaylist {
    readonly id: string;
    readonly login: PlaylistLogin;
    /** The generation in use: items are kept under it. */
    readonly gen: number;
    readonly guideUrl: string;
    readonly refreshedAt: number;
    /** The server's time zone for catch-up links (Xtream's `server_info.timezone`); the TV's own when unknown. */
    readonly timezone?: string | null;
}

export interface Refresh {
    readonly running: boolean;
    readonly step: Step | null;
    readonly startedAt: number;
    readonly error: string | null;
    /** "done" once it ended well, for the screen's "Up to date" line. */
    readonly finishedAt: number;
}

export interface Settings extends BrowsePrefs, CaptionPrefs, PlayerPrefs {
    readonly channelNumbers: boolean;
    /** Live TV as a grid guide instead of a list (playlist.md › Grid guide); the list stays the default, as on Android. */
    readonly guideGrid: boolean;
    /** Fresh launch opens the player on the last live channel (tv.md); off by default, as on Android. */
    readonly startOnLastChannel: boolean;
    /** Settings › Open on (Android `start_tab`, device-local): For you unless changed (home.md). */
    readonly startTab: StartTab;
    /** The Home tab last open, for Open on › Where I left off; kept on the TV only, as Android's `last_tab`. */
    readonly lastTab: HomeTab;
    /** Settings › Appearance › Accent colour (Android `Accent` name). */
    readonly accent: Accent;
    /** Settings › Appearance › Pure black, for OLED. */
    readonly pureBlack: boolean;
    /** Settings › Appearance › Calibrate screen: horizontal shift in dp (device-local). */
    readonly tvOffsetX: number;
    /** Settings › Appearance › Calibrate screen: vertical shift in dp (device-local). */
    readonly tvOffsetY: number;
    /** Settings › Appearance › Calibrate screen: stretch/shrink (device-local). */
    readonly tvZoom: number;
    /** Settings › Guide › Guide time offset (Android `guide_offset_minutes`). */
    readonly guideOffsetMinutes: number;
}

/** Captions are kept under Android's own keys (`cc_*`, `audio_language`), the rest as they always were. */
function storedSettings(s: Settings): Record<string, unknown> {
    const { captions, audioLanguage, ...rest } = s;
    return { ...rest, ...captionPrefsToSettings({ captions, audioLanguage }) };
}

export const playlists = store<SavedPlaylist[]>([]);
export const currentId = store<string | null>(null);
export const refresh = store<Refresh>({ running: false, step: null, startedAt: 0, error: null, finishedAt: 0 });
export const account = store<AccountState>(SIGNED_OUT);
export const settings = store<Settings>({
    channelNumbers: true,
    guideGrid: false,
    startOnLastChannel: false,
    startTab: "HOME",
    lastTab: "forYou",
    accent: "VIOLET",
    pureBlack: false,
    tvOffsetX: DEFAULT_TV_CALIBRATION.offsetX,
    tvOffsetY: DEFAULT_TV_CALIBRATION.offsetY,
    tvZoom: DEFAULT_TV_CALIBRATION.zoom,
    guideOffsetMinutes: 0,
    ...browsePrefs(null),
    ...DEFAULT_CAPTION_PREFS,
    ...DEFAULT_PLAYER_PREFS,
});
/** Per-channel guide fixes from the Tuned account (`copy.guideFixes`). */
export const guideFixes = store<GuideFixMap>(NO_FIXES);
/** Last live channel per playlist and profile (`@tuned/shared/last-channel`). */
export const lastChannels = new LastChannels(kv);
/** One auto-start attempt per app open, like Android's fresh ACTION_MAIN launch. */
let didAutoStart = false;
/** Teams, leagues and fighters followed on the phone or the website (events.md). */
export const follows = store<string[]>([]);
export const favourites = store<Set<string>>(new Set());
/** The account's "Who's watching?" profiles, as the phone made them (profiles.md); none when signed out. */
export const profiles = store<AccountProfiles>(NO_PROFILES);
export const profileId = store<string | null>(null);
/** Whether "Who's watching?" was answered since the app opened: it asks each time, as Android does. */
export const profilePicked = store(false);
/** The account's own lists for each profile, and its renamed channels and logos (lists.md); none when signed out. */
export const accountLists = store<AccountLists>(NO_LISTS);
/** Each profile's watch history from the account backup, for resume times across devices. */
export const accountHistory = store<AccountHistory>(NO_HISTORY);
/** Bumped whenever the lists on the device change, so screens read them again. */
export const libraryVersion = store(0);
export const guideVersion = store(0);
/** Search's "In the guide": open Live TV's grid on this channel and programme start, then clear. */
export const guideFocus = store<{ channelId: string; start: number } | null>(null);
export const ready = store(false);
/** Settings › Back up now: busy while it runs, then how it ended. */
export const backup = store<{ busy: boolean; result: { ok: boolean; text: string } | null }>({ busy: false, result: null });
/** Sharing the channel list / VOD catalog with the Tuned account: progress, then how it ended (Try again on failure). */
export const share = store<{ busy: boolean; result: { ok: boolean; text: string } | null }>({ busy: false, result: null });
/** Settings keys changed since the last backup run took its snapshot. */
const settingsChanged = new Set<string>();

/** Lazy: share helpers stay out of the cold-start index (Chromium 69 budget). */
async function loadShare() {
    return import("./share-upload.ts");
}
const accountBase = () => (onTv() ? undefined : location.origin);

/** Unzips the account's backups and shared lists; fflate loads on first use, outside the first-paint chunk. */
async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
    const { gunzipSync } = await import("fflate");
    return gunzipSync(bytes);
}

export const tunedAccount = new TunedAccount({
    fetch: tvFetch,
    store: kv,
    crypto: crypto as never,
    gunzip,
    device: { kind: "tv", build: "tizen", name: deviceName() },
    // A desktop browser (development, the e2e test) can't call the server across origins, so it goes through its own
    // origin, which Vite or the test's server passes on; the TV calls tunedplayer.com itself.
    base: onTv() ? undefined : location.origin,
    log,
});

const KEYS = {
    playlists: "playlists",
    current: "playlist.current",
    settings: "settings",
    /** Set once Open on has been seeded from a legacy synced backup (or confirmed local). */
    startTabSeeded: "start_tab_device_seeded",
    profiles: "profiles",
    profile: "profile.current",
    lists: "lists.account",
    history: "history.account",
    follows: "follows.names",
    guideFixes: "guide.fixes",
    /** Each playlist's favourites, and with profiles each profile's own. */
    favourites: (id: string, profile?: string | null) => (profile ? `favourites.${id}.${profile}` : `favourites.${id}`),
};

export const current = (): SavedPlaylist | null => playlists.get().find((p) => p.id === currentId.get()) ?? null;

async function savePlaylists(): Promise<void> {
    await kv.set(KEYS.playlists, await seal(JSON.stringify(playlists.get())));
    const id = currentId.get();
    if (id) await kv.set(KEYS.current, id);
    else await kv.remove(KEYS.current);
}

/** Reads everything kept on the TV; the first screen shows from it at once. */
export async function start(): Promise<void> {
    await safely(
        "Start",
        async () => {
            const saved = JSON.parse((await unseal(await kv.get(KEYS.playlists))) ?? "[]") as SavedPlaylist[];
            playlists.set(Array.isArray(saved) ? saved : []);
            const id = await kv.get(KEYS.current);
            currentId.set(playlists.get().some((p) => p.id === id) ? id : (playlists.get()[0]?.id ?? null));
            const s = await kv.get(KEYS.settings);
            if (s) {
                const parsed = JSON.parse(s) as Partial<Settings> & Record<string, unknown>;
                const cal = normalizeCalibration({
                    offsetX: typeof parsed.tvOffsetX === "number" ? parsed.tvOffsetX : DEFAULT_TV_CALIBRATION.offsetX,
                    offsetY: typeof parsed.tvOffsetY === "number" ? parsed.tvOffsetY : DEFAULT_TV_CALIBRATION.offsetY,
                    zoom: typeof parsed.tvZoom === "number" ? parsed.tvZoom : DEFAULT_TV_CALIBRATION.zoom,
                });
                settings.set({
                    channelNumbers: parsed.channelNumbers !== false,
                    guideGrid: parsed.guideGrid === true,
                    startOnLastChannel: parsed.startOnLastChannel === true,
                    startTab: isStartTab(parsed.startTab) ? parsed.startTab : "HOME",
                    lastTab: isHomeTab(parsed.lastTab) ? parsed.lastTab : "forYou",
                    accent: isAccent(parsed.accent) ? parsed.accent : "VIOLET",
                    pureBlack: parsed.pureBlack === true,
                    tvOffsetX: cal.offsetX,
                    tvOffsetY: cal.offsetY,
                    tvZoom: cal.zoom,
                    guideOffsetMinutes: isOffset(parsed.guideOffsetMinutes) ? parsed.guideOffsetMinutes : 0,
                    ...browsePrefs(parsed),
                    ...parseCaptionPrefs(parsed),
                    ...playerPrefs(parsed),
                });
            }
            routes.set((r) => [{ name: "home", tab: homeTab() }, ...r.slice(1)]);
            const keptFixes = JSON.parse((await kv.get(KEYS.guideFixes)) ?? "null") as GuideFixMap | null;
            if (keptFixes && typeof keptFixes === "object") guideFixes.set(keptFixes);
            applyAppearance({
                accent: settings.get().accent,
                pureBlack: settings.get().pureBlack,
                calibration: calibrationOf(settings.get()),
            });
            const followed = JSON.parse((await kv.get(KEYS.follows)) ?? "[]") as unknown;
            if (Array.isArray(followed)) follows.set(followed.filter((name): name is string => typeof name === "string"));
            const kept = JSON.parse((await unseal(await kv.get(KEYS.profiles))) ?? "null") as AccountProfiles | null;
            if (kept && Array.isArray(kept.profiles)) profiles.set(kept);
            const lists = JSON.parse((await unseal(await kv.get(KEYS.lists))) ?? "null") as AccountLists | null;
            if (lists && lists.lists && lists.edits) accountLists.set(lists);
            const history = JSON.parse((await unseal(await kv.get(KEYS.history))) ?? "null") as AccountHistory | null;
            if (history && typeof history === "object") accountHistory.set(history);
            const who = await kv.get(KEYS.profile);
            profileId.set(profiles.get().profiles.some((x) => x.id === who) ? who : null);
            profilePicked.set(profiles.get().profiles.length < 2);
            quiet = true;
            account.set(await tunedAccount.state());
            quiet = false;
            await loadFavourites();
            const { refreshDeadIds, loadScanSummary } = await import("./channel-health.ts");
            await refreshDeadIds();
            await loadScanSummary();
        },
        undefined,
    );
    ready.set(true);
    void import("./services.ts").then((m) => m.readServices());
    // Network work waits until the first screen is up (speed.md › QuietStart).
    setTimeout(() => {
        void safely(
            "Account",
            async () => {
                account.set(await tunedAccount.refresh());
                await refreshProfiles();
                if (account.get().signedIn) await runBackupSync();
            },
            undefined,
        );
        const p = current();
        if (p && refreshDue(p.refreshedAt, settings.get().playlistRefreshHours)) void refreshNow();
    }, 1500);
    setInterval(() => {
        const p = current();
        if (p && !refresh.get().running && refreshDue(p.refreshedAt, settings.get().playlistRefreshHours)) void refreshNow();
    }, 15 * 60_000);
    // Pull the other device's resume time when this TV comes back to the front (pause-on-phone / resume-on-TV).
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") syncSoon();
    });
}

export async function saveSettings(next: Partial<Settings>): Promise<void> {
    const before = settings.get();
    let now = { ...before, ...next };
    if ("tvOffsetX" in next || "tvOffsetY" in next || "tvZoom" in next) {
        const cal = normalizeCalibration({ offsetX: now.tvOffsetX, offsetY: now.tvOffsetY, zoom: now.tvZoom });
        now = { ...now, tvOffsetX: cal.offsetX, tvOffsetY: cal.offsetY, tvZoom: cal.zoom };
    }
    if ("accent" in next && !isAccent(now.accent)) now = { ...now, accent: "VIOLET" };
    if (next.captionLanguage !== undefined) {
        now = { ...now, captions: { ...now.captions, language: next.captionLanguage } };
    } else if (next.captions && next.captions.language !== before.captions.language) {
        now = { ...now, captionLanguage: next.captions.language };
    }
    settings.set(now);
    const { captions: nextCaptions, ...otherPatch } = next;
    for (const key of changedSettingKeys(otherPatch as Record<string, unknown>)) settingsChanged.add(key);
    if (nextCaptions) {
        for (const key of changedCaptionKeys(
            { captions: now.captions, audioLanguage: now.audioLanguage },
            { captions: before.captions, audioLanguage: before.audioLanguage },
        )) {
            settingsChanged.add(key);
        }
    }
    if (now.guideOffsetMinutes !== before.guideOffsetMinutes) {
        guide.clear();
        guideVersion.set((v) => v + 1);
    }
    applyAppearance({ accent: now.accent, pureBlack: now.pureBlack, calibration: calibrationOf(now) });
    await kv.set(KEYS.settings, JSON.stringify(storedSettings(now)));
    libraryVersion.set((v) => v + 1);
    if ("hideDeadChannels" in next) {
        void import("./channel-health.ts").then((m) => m.refreshDeadIds());
    }
    // Hidden rows were left out of the last M3U import. Turning a filter off refreshes so they can load.
    const reveal = (before.hideAdult && !now.hideAdult) || (before.hide247 && !now.hide247);
    const kind = current()?.login.kind;
    if (reveal && (kind === "m3u" || kind === "file")) void refreshNow();
    // Backup sync runs after QuietStart, after a successful refresh, and Back up now — not on every prefs tap.
}

/** The rail's tab for each Home tab Settings › Open on can name. */
const TAB_OF: Record<HomeTab, Tab> = { forYou: "forYou", live: "live", movies: "movie", shows: "series" };

/** Where Home opens: Settings › Open on, For you unless changed (home.md). */
export function homeTab(): Tab {
    const s = settings.get();
    return TAB_OF[openingTab(s.startTab, s.lastTab)];
}

/** Keeps the Home tab in use for Open on › Where I left off, on the TV only and without a backup. */
export function rememberHomeTab(tab: Tab): void {
    const home = (Object.keys(TAB_OF) as HomeTab[]).find((h) => TAB_OF[h] === tab);
    if (!home || settings.get().lastTab === home) return;
    settings.set({ ...settings.get(), lastTab: home });
    void kv.set(KEYS.settings, JSON.stringify(storedSettings(settings.get()))).catch(() => undefined);
}

/** Free: one playlist. More than one is Premium, through the Tuned account (premium.md). */
export const canAddPlaylist = (): boolean => playlists.get().length === 0 || account.get().premium;

/** Adds a playlist (or finds it if it's already saved), makes it the one in use and reads it. */
export async function addPlaylist(login: PlaylistLogin): Promise<SavedPlaylist> {
    const existing = playlists.get().find((p) => samePlaylist(p.login, login));
    const saved = existing ?? { id: `p${Date.now().toString(36)}`, login, gen: 0, guideUrl: "", refreshedAt: 0 };
    if (!existing) playlists.set([...playlists.get(), saved]);
    currentId.set(saved.id);
    await savePlaylists();
    await loadFavourites();
    libraryVersion.set((v) => v + 1);
    if (!saved.refreshedAt) void refreshNow();
    return saved;
}

export async function switchPlaylist(id: string): Promise<void> {
    if (!id || id === currentId.get()) return;
    const target = playlists.get().find((p) => p.id === id);
    if (!target) return;
    currentId.set(id);
    await savePlaylists();
    // Drop only this screen's in-memory lists; IndexedDB already holds each playlist under its own id.
    cache.clear();
    await loadFavourites();
    const plan = playlistOpenPlan(target.gen > 0);
    if (plan.mode === "instant") {
        // Warm from IndexedDB before screens re-query, so the first paint has this playlist's channels.
        await Promise.all([kindItems("live"), kindItems("movie"), kindItems("series"), guideFor(id)]);
    }
    libraryVersion.set((v) => v + 1);
    guideVersion.set((v) => v + 1);
    // Background refresh after an instant open; FirstLoad starts the first download when gen is still 0.
    if (plan.refresh === "background") void refreshNow();
}

export async function removePlaylist(id: string): Promise<void> {
    const p = playlists.get().find((x) => x.id === id);
    if (!p) return;
    await safely("Playlists", () => dropGeneration(p.id, p.gen), undefined);
    await safely("Playlists", () => clearGuide(p.id), undefined);
    if (p.login.kind === "file") {
        const storageId = p.login.storageId;
        await safely("Playlists", () => removePlaylistFile(storageId), undefined);
    }
    await kv.remove(KEYS.favourites(id));
    for (const x of profiles.get().profiles) await kv.remove(KEYS.favourites(id, x.id));
    playlists.set(playlists.get().filter((x) => x.id !== id));
    if (currentId.get() === id) currentId.set(playlists.get()[0]?.id ?? null);
    await savePlaylists();
    await switchPlaylist(currentId.get() ?? "");
}

/** Sign out: every playlist, the lists, the guide, the account and the key, as installed (onboarding.md). */
export async function signOutEverything(): Promise<void> {
    await safely(
        "SignOut",
        async () => {
            const { clearRecordingSchedule } = await import("./recording.ts");
            await clearRecordingSchedule();
            const { clearHubPreview } = await import("./hub-preview.ts");
            clearHubPreview();
        },
        undefined,
    );
    await safely("SignOut", () => tunedAccount.signOut(), SIGNED_OUT);
    await safely("SignOut", () => forgetBackupSync(kv), undefined);
    await safely(
        "SignOut",
        async () => {
            const { forgetScanOnSignOut } = await import("./channel-health.ts");
            await forgetScanOnSignOut();
        },
        undefined,
    );
    settingsChanged.clear();
    lockSession.relock();
    backup.set({ busy: false, result: null });
    await safely("SignOut", clearEverything, undefined);
    await safely("SignOut", () => import("./services.ts").then((m) => m.forgetServices()), undefined);
    await safely("SignOut", forgetSubtitles, undefined);
    await safely("SignOut", forgetKey, undefined);
    playlists.set([]);
    currentId.set(null);
    account.set(SIGNED_OUT);
    profiles.set(NO_PROFILES);
    accountLists.set(NO_LISTS);
    accountHistory.set(NO_HISTORY);
    follows.set([]);
    profileId.set(null);
    profilePicked.set(true);
    favourites.set(new Set());
    cache.clear();
    guide.clear();
    libraryVersion.set((v) => v + 1);
}

/**
 * Reads the playlist in use into a new generation, then its guide unless [playlistOnly]. Always ends by saying how it
 * went. Settings › Refresh playlist uses [playlistOnly]; Refresh guide is [refreshGuideNow].
 */
export async function refreshNow(opts: { playlistOnly?: boolean } = {}): Promise<void> {
    const p = current();
    if (!p || refresh.get().running) return;
    const redact = redactor(p.login);
    const gen = p.gen + 1;
    refresh.set({ running: true, step: null, startedAt: Date.now(), error: null, finishedAt: 0 });
    try {
        const { hideAdult, hide247 } = settings.get();
        let portalGuide = false;
        let guideCleared = false;
        const result = await loadPlaylist(
            tvFetch,
            p.login,
            {
                onStep: (step) => refresh.set((r) => ({ ...r, step })),
                onItems: (items) => putItems(p.id, gen, items),
                onDeferred: (items) => {
                    const groups = new Map<string, Item[]>();
                    for (const item of items) {
                        const key = core.showKey(episodeShowName(item.showName, item.name));
                        const rows = groups.get(key) ?? [];
                        rows.push(item);
                        groups.set(key, rows);
                    }
                    return Promise.all([...groups].map(([key, rows]) => putDeferred(p.id, gen, key, rows))).then(() => undefined);
                },
                onProgrammes: async (programmes) => {
                    if (!guideCleared) {
                        await clearGuide(p.id);
                        guideCleared = true;
                    }
                    portalGuide = true;
                    await putProgrammes(p.id, programmes);
                },
                hiding: { hideAdult, hide247 },
            },
            { readLocal: readPlaylistFile },
        );
        const updated: SavedPlaylist = { ...p, gen, guideUrl: result.guideUrl, refreshedAt: Date.now(), timezone: result.timezone ?? null };
        playlists.set(playlists.get().map((x) => (x.id === p.id ? updated : x)));
        await savePlaylists();
        await safely("Refresh", () => dropGeneration(p.id, p.gen), undefined);
        cache.clear();
        await loadFavourites();
        libraryVersion.set((v) => v + 1);
        log("Refresh", `${result.live} channels, ${result.movies} movies, ${result.shows} shows`);
        if (!opts.playlistOnly && !portalGuide) await refreshGuide(updated);
        if (account.get().signedIn) {
            refresh.set((r) => ({ ...r, step: { id: "share", number: 1, count: 1, progress: null } }));
            // Live TV and Movies/Shows both go up after refresh, as Android SyncWorker does.
            const shared = await shareChannelsNow(false);
            const catalog = shared === "failed" ? "failed" : await shareCatalogNow(false);
            if (shared === "failed" || catalog === "failed") {
                const { t } = await import("./strings.ts");
                refresh.set({ running: false, step: null, startedAt: 0, error: "share", finishedAt: 0 });
                share.set({ busy: false, result: { ok: false, text: t.shareFailed } });
                return;
            }
            void safely("Backup", runBackupSync, undefined);
        }
        refresh.set({ running: false, step: null, startedAt: 0, error: null, finishedAt: Date.now() });
    } catch (error) {
        await safely("Refresh", () => dropGeneration(p.id, gen), undefined);
        const reason = error instanceof LoadError ? error.reason : "unreachable";
        log("Refresh", redact(String((error as Error)?.message ?? error)));
        // First download / cold start with nothing cached: fill Live TV from the account's shared catalogue.
        const hadNothing = !p.refreshedAt;
        if (hadNothing && account.get().signedIn && (await fillFromAccountCatalogue(p, gen))) {
            refresh.set({ running: false, step: null, startedAt: 0, error: null, finishedAt: Date.now() });
            return;
        }
        refresh.set({ running: false, step: null, startedAt: 0, error: reason, finishedAt: 0 });
    }
}

/** Settings › Refresh guide: downloads the TV guide only, leaving channels/movies/shows as they are. */
export async function refreshGuideNow(): Promise<void> {
    const p = current();
    if (!p || refresh.get().running) return;
    refresh.set({ running: true, step: null, startedAt: Date.now(), error: null, finishedAt: 0 });
    try {
        await refreshGuide(p);
        refresh.set({ running: false, step: null, startedAt: 0, error: null, finishedAt: Date.now() });
    } catch (error) {
        const reason = error instanceof LoadError ? error.reason : "unreachable";
        log("Guide", String((error as Error)?.message ?? error));
        refresh.set({ running: false, step: null, startedAt: 0, error: reason, finishedAt: 0 });
    }
}

/** Fills Live TV from the Tuned account's shared channel copy when the provider download failed. */
async function fillFromAccountCatalogue(p: SavedPlaylist, gen: number): Promise<boolean> {
    const filled = await safely(
        "AccountChannels",
        () =>
            fillItemsFromAccount({
                account: tunedAccount,
                fetch: tvFetch,
                crypto: crypto as never,
                gunzip,
                login: p.login,
                base: onTv() ? undefined : location.origin,
                log,
            }),
        null,
    );
    if (!filled || !filled.items.length) return false;
    await putItems(p.id, gen, filled.items);
    if (filled.programmes.length) await putProgrammes(p.id, filled.programmes);
    const updated: SavedPlaylist = { ...p, gen, refreshedAt: Date.now() };
    playlists.set(playlists.get().map((x) => (x.id === p.id ? updated : x)));
    await savePlaylists();
    await safely("Refresh", () => dropGeneration(p.id, p.gen), undefined);
    cache.clear();
    await loadFavourites();
    libraryVersion.set((v) => v + 1);
    guide.clear();
    guideVersion.set((v) => v + 1);
    log("AccountChannels", `Filled ${filled.items.length} channels from the Tuned account`);
    // Retry the real provider shortly after, as Android does.
    setTimeout(() => {
        if (current()?.id === p.id) void refreshNow();
    }, 15_000);
    return true;
}

/**
 * Welcome-screen Tuned account sign-in: take the account's backup as it is (playlists, settings, profiles), never
 * pushing this empty TV over it. Returns whether a playlist was opened so FirstLoad can start; otherwise the sign-in
 * screen says why.
 */
export async function restoreAccountOnWelcome(): Promise<"restored" | "nothing saved" | "no playlist" | "offline"> {
    // Lazy: restoreFromBackup pulls intros/series-rules; keep them out of the first-paint index chunk (680 KB budget).
    const { restoreFromBackup } = await import("@tuned/shared/backup-sync");
    const result = await restoreFromBackup({
        account: tunedAccount,
        store: kv,
        crypto: crypto as never,
        log,
    });
    if (!result.ok) return result.problem;
    await adoptBackupSettings(result.settings, result.legacyStartTab);
    const { replaceIntros } = await import("@tuned/shared/intro");
    const { saveSeriesRules } = await import("@tuned/shared/series-rules");
    await safely("Backup", () => replaceIntros(kv, result.intros), undefined);
    await safely("Backup", () => saveSeriesRules(kv, result.seriesRules), undefined);
    // Profiles / lists / history come from the envelope text; settings already applied above.
    await takeBackup(result.copyText, { settingsAlreadyApplied: true });
    // Free keeps one playlist; with Premium every openable one from the backup is added (as a phone handoff does).
    const wanted = account.get().premium ? result.playlists : result.playlists.slice(0, 1);
    for (const login of wanted) await addPlaylist(login);
    return playlists.get().length ? "restored" : "no playlist";
}

/** Quiet pull/push when the TV returns to the front; coalesced so focus flips don't hammer the backup. */
let lastSyncSoonAt = 0;
const SYNC_SOON_EVERY_MS = 30_000;

export function syncSoon(): void {
    if (!account.get().signedIn || backup.get().busy) return;
    const now = Date.now();
    if (now - lastSyncSoonAt < SYNC_SOON_EVERY_MS) return;
    lastSyncSoonAt = now;
    void safely("Backup", runBackupSync, undefined);
}

/** One Tuned-account backup round-trip: join settings and compatible playlists. */
export async function runBackupSync(): Promise<boolean> {
    if (!account.get().signedIn) return false;
    const { loadIntros, replaceIntros } = await import("@tuned/shared/intro");
    const { loadSeriesRules, saveSeriesRules } = await import("@tuned/shared/series-rules");
    const result = await syncAccountBackup({
        account: tunedAccount,
        store: kv,
        crypto: crypto as never,
        settings: settings.get(),
        playlists: playlists.get().map((p) => p.login),
        intros: () => loadIntros(kv),
        seriesRules: () => loadSeriesRules(kv),
        changedSince: settingsChanged,
        log,
    });
    if (!result.ok) return false;
    const savingSettings = adoptBackupSettings(result.settings, result.legacyStartTab);
    settingsChanged.clear();
    await savingSettings;
    await safely("Backup", () => replaceIntros(kv, result.intros), undefined);
    await safely("Backup", () => saveSeriesRules(kv, result.seriesRules), undefined);
    if (result.copyText) await takeBackup(result.copyText, { settingsAlreadyApplied: true });
    // With the backup run, also keep SharedChannels / SharedCatalog current (Android CloudSyncWorker).
    await shareChannelsNow(true);
    await shareCatalogNow(true);
    if (result.refreshAt > 0) void refreshNow();
    return true;
}

async function adoptBackupSettings(fromBackup: ReturnType<typeof tvSettingsFromBackup>, legacyStartTab?: StartTab): Promise<void> {
    const before = settings.get();
    let next = applyTvToSettings(before, fromBackup, settingsChanged);
    // Open on is device-local; seed once from a legacy synced backup when this TV has no settings yet.
    if ((await kv.get(KEYS.startTabSeeded)) !== "1") {
        if (!(await kv.get(KEYS.settings)) && legacyStartTab) {
            next = { ...next, startTab: legacyStartTab };
        }
        await kv.set(KEYS.startTabSeeded, "1");
    }
    if (JSON.stringify(next) !== JSON.stringify(before)) {
        settings.set(next);
        applyAppearance({ accent: next.accent, pureBlack: next.pureBlack, calibration: calibrationOf(next) });
        await kv.set(KEYS.settings, JSON.stringify(storedSettings(next)));
        if (next.hideDeadChannels !== before.hideDeadChannels) {
            void import("./channel-health.ts").then((m) => m.refreshDeadIds());
        }
        if (next.guideOffsetMinutes !== before.guideOffsetMinutes) {
            guide.clear();
            guideVersion.set((v) => v + 1);
        }
        libraryVersion.set((v) => v + 1);
    }
}

/** Uploads SharedChannels for the playlist in use. Returns the shared helper's result. */
export async function shareChannelsNow(force = false): Promise<"shared" | "skipped" | "too_big" | "failed"> {
    const p = current();
    if (!p || !account.get().signedIn) return "skipped";
    share.set({ busy: true, result: null });
    const result = await safely(
        "SharedChannels",
        async () => {
            const channels = await kindItems("live");
            const programmes = await readGuide(p.id);
            const { gzipBytes, shareLiveFromItems } = await loadShare();
            return shareLiveFromItems({
                account: tunedAccount,
                fetch: tvFetch,
                crypto: crypto as never,
                gzip: gzipBytes,
                store: kv,
                login: p.login,
                channels,
                programmes,
                base: accountBase(),
                force,
                log,
            });
        },
        "failed" as const,
    );
    const { t } = await import("./strings.ts");
    if (result === "failed") share.set({ busy: false, result: { ok: false, text: t.shareFailed } });
    else if (result === "shared") share.set({ busy: false, result: { ok: true, text: t.sharedOk } });
    else share.set({ busy: false, result: null });
    return result;
}

/** Uploads SharedCatalog (movies + show cards) for the playlist in use. */
export async function shareCatalogNow(force = false): Promise<"shared" | "skipped" | "too_big" | "failed"> {
    const p = current();
    if (!p || !account.get().signedIn) return "skipped";
    return safely(
        "SharedCatalog",
        async () => {
            const movies = await kindItems("movie");
            const series = shows(await kindItems("series"));
            const { gzipBytes, shareCatalogFromItems } = await loadShare();
            return shareCatalogFromItems({
                account: tunedAccount,
                fetch: tvFetch,
                crypto: crypto as never,
                gzip: gzipBytes,
                store: kv,
                login: p.login,
                movies,
                shows: series,
                base: accountBase(),
                force,
                log,
            });
        },
        "failed" as const,
    );
}

/** Try again after a share failure (refresh or Settings). */
export async function retryShare(): Promise<void> {
    const { t } = await import("./strings.ts");
    share.set({ busy: true, result: null });
    const channels = await shareChannelsNow(true);
    const catalog = await shareCatalogNow(true);
    const ok = channels !== "failed" && catalog !== "failed";
    share.set({ busy: false, result: { ok, text: ok ? t.sharedOk : t.shareFailed } });
    if (ok && refresh.get().error === "share") {
        refresh.set({ running: false, step: null, startedAt: 0, error: null, finishedAt: Date.now() });
    }
}

/** Settings › Back up now: spinner, then how it ended. */
export async function backupNow(): Promise<void> {
    if (!account.get().signedIn || backup.get().busy) return;
    backup.set({ busy: true, result: null });
    share.set({ busy: true, result: null });
    const { t } = await import("./strings.ts");
    const ok = await safely("Backup", runBackupSync, false);
    backup.set({ busy: false, result: { ok: !!ok, text: ok ? t.backedUp : t.backupFailed } });
    if (!ok) share.set({ busy: false, result: { ok: false, text: t.shareFailed } });
    else if (share.get().busy) share.set({ busy: false, result: { ok: true, text: t.sharedOk } });
}

async function refreshGuide(p: SavedPlaylist): Promise<void> {
    // Each channel's guide from two hours ago, or from as far back as it keeps recordings (playlist.md › Catch-up).
    const now = Date.now();
    const recent = now - 2 * 3_600_000;
    const from = new Map<string, number>();
    const itemIds = new Map<string, string>();
    for (const i of await kindItems("live")) {
        if (!i.tvgId) continue;
        const since = Math.min(recent, i.catchUpDays > 0 ? keepFrom(now, i.catchUpDays) : recent);
        from.set(i.tvgId, Math.min(from.get(i.tvgId) ?? since, since));
        // Media-server programmes are keyed by the server's channel id; map that onto the channel's tvg id.
        const mediaId = i.url.match(/^(?:plex|jellyfin|emby):\/\/item\/([^?]+)/)?.[1];
        if (mediaId) {
            try {
                itemIds.set(decodeURIComponent(mediaId.replace(/\+/g, " ")), i.tvgId);
            } catch {
                itemIds.set(mediaId, i.tvgId);
            }
        }
    }
    if (!from.size) return;
    const days = settings.get().guideDays;
    const to = now + days * 86_400_000;
    const redact = redactor(p.login);
    refresh.set((r) => ({ ...r, step: { id: "guide", number: 1, count: 1, progress: null } }));
    await safely(
        "Guide",
        async () => {
            await clearGuide(p.id);
            if (p.login.kind === "media" && !p.guideUrl) {
                const hours = days * 24;
                const programmes = (await loadMediaGuide(tvFetch, p.login, itemIds, hours)).filter((prog) => {
                    const since = from.get(prog.channel);
                    return since !== undefined && prog.stop > since && prog.start < to;
                });
                if (programmes.length) await putProgrammes(p.id, programmes);
                log("Guide", `${programmes.length} programmes`);
                return;
            }
            const keep = (channel: string, start: number, stop: number) => {
                const since = from.get(channel);
                return since !== undefined && stop > since && start < to;
            };
            const onPiece = async (piece: { programmes: Programme[] }) => {
                if (piece.programmes.length) await putProgrammes(p.id, piece.programmes);
            };
            const urls = [p.guideUrl, ...(p.login.extraGuides ?? [])].filter((u) => !!u);
            if (!urls.length) return;
            // Extra guide links only fill gaps: skip channels already written by an earlier URL.
            const filled = new Set<string>();
            let count = 0;
            for (const url of urls) {
                const before = new Set(filled);
                count += await loadGuide(
                    tvFetch,
                    url,
                    (channel, start, stop) => !before.has(channel) && keep(channel, start, stop),
                    async (piece) => {
                        for (const prog of piece.programmes) filled.add(prog.channel);
                        await onPiece(piece);
                    },
                    {
                        redact,
                        onProgress: (progress) => refresh.set((r) => ({ ...r, step: { id: "guide", number: 1, count: 1, progress } })),
                    },
                );
            }
            log("Guide", `${count} programmes`);
        },
        undefined,
    );
    guide.clear();
    guideVersion.set((v) => v + 1);
}

// ---- The lists on the device ----

const cache = new Map<Kind, Promise<Item[]>>();

/**
 * Every country, language and `none` the playlist's lists have had (Android `seen_regions`, kept on the device), so
 * EN follows the English-speaking countries the same way on the TV as on the phone.
 */
const seenRegions = new Set<string>();

/** Every item of a kind for the playlist in use, in playlist order, read once and kept until it changes. */
export function kindItems(kind: Kind): Promise<Item[]> {
    const p = current();
    if (!p || !p.gen) return Promise.resolve([]);
    let found = cache.get(kind);
    if (!found) {
        found = safely(
            "Library",
            async () => {
                const items = await readKind(p.id, p.gen, kind);
                for (const i of items) seenRegions.add(regionKey(i.region));
                // Channels renamed or given a logo on the phone or website show that way here too (lists.md).
                const { edits } = accountLists.get();
                if (kind !== "live" || !Object.keys(edits).length) return items;
                return items.map((i) => {
                    const edited = withEdit(i, edits);
                    if (edited !== i) playlistNames.set(i.id, i.name);
                    return edited;
                });
            },
            [] as Item[],
        );
        cache.set(kind, found);
    }
    return found;
}

export interface Group {
    readonly id: string;
    readonly name: string;
    readonly count: number;
}

export const ALL = "__all";
export const FAVOURITES = "__favourites";
/** Live TV's Recent channels chip (channels watched lately), after Favourites and your lists as on Android. */
export const RECENT = "__recent";
const LIST = "__list:";

/** A renamed channel's name in the playlist, so search finds it by either name. */
const playlistNames = new Map<string, string>();
export const playlistNameOf = (item: Item): string | undefined => playlistNames.get(item.id);

/**
 * The profile whose Favourites and lists live in the account: the one picked, or the only one. Null when signed out
 * or the account has no profiles yet, and then Favourites stay on the TV.
 */
export function accountProfile(): Profile | null {
    const list = profiles.get().profiles;
    return currentProfile() ?? (list.length === 1 ? list[0] : null);
}

/** Your own lists for the profile in use; Premium, as on Android (lists.md), so none on a free account. */
export function myLists(): AccountLists["lists"][string] {
    const p = accountProfile();
    return p && account.get().premium ? (accountLists.get().lists[p.id] ?? []) : [];
}

/**
 * The groups a kind's items fall in, in playlist order, after All, Favourites, your own lists and (on Live TV) Recent.
 * Adult groups are hidden by default. Provider groups the person hid are left out; pinned ones sit first.
 */
export function groupsOf(items: Item[], recentCount = 0): Group[] {
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.group, (counts.get(i.group) ?? 0) + 1);
    const favs = items.filter((i) => favourites.get().has(i.id)).length;
    const lists = items[0]?.kind === "series" ? [] : myLists();
    const live = items[0]?.kind === "live";
    const kind = items[0]?.kind === "movie" ? KIND.movie : items[0]?.kind === "series" ? KIND.series : KIND.live;
    const { pinnedGroups, orderedGroups, hiddenGroups } = settings.get();
    const provider = orderWithPins(
        withoutHiddenGroups(
            [...counts].map(([name, count]) => ({ id: name, name, count })),
            kind,
            hiddenGroups,
            (g) => g.name,
        ),
        orderedGroups,
        pinnedGroups,
        kind,
        (g) => g.name,
    );
    return [
        { id: ALL, name: "All", count: items.length },
        ...(favs ? [{ id: FAVOURITES, name: "Favourites", count: favs }] : []),
        ...lists.map((l) => ({ id: LIST + l.id, name: l.name, count: listOnTv(l, items).length })).filter((g) => g.count > 0),
        ...(live && recentCount ? [{ id: RECENT, name: "Recent", count: recentCount }] : []),
        ...provider,
    ];
}

export function visibleItems(items: Item[]): Item[] {
    const { hideAdult, hide247, hidePlaceholders, hiddenRegions } = settings.get();
    // Settings › Countries and languages, with EN following the English-speaking countries (playlist.md › Languages).
    const regions = withoutHiddenRegions(items, hiddenRegionSet(hiddenRegions, seenRegions), (i) => i.region);
    const base = applyHiding(regions, { hideAdult, hide247 }, !!currentProfile()?.kids);
    return filterHealth(base, deadIds.get(), hidePlaceholders !== false);
}

export function inGroup(items: Item[], group: string, recentIds: readonly string[] = []): Item[] {
    if (group === ALL) return items;
    if (group === FAVOURITES) {
        // Favourites keep Settings › Order favourites order (or the account's positions), not playlist order.
        const order = new Map([...favourites.get()].map((id, at) => [id, at]));
        return items.filter((i) => order.has(i.id)).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    }
    if (group === RECENT) {
        const byId = new Map(items.map((i) => [i.id, i]));
        return recentIds.flatMap((id) => {
            const item = byId.get(id);
            return item ? [item] : [];
        });
    }
    if (group.startsWith(LIST)) {
        const list = myLists().find((l) => LIST + l.id === group);
        return list ? listOnTv(list, items) : [];
    }
    return items.filter((i) => i.group === group);
}

/** Shows from their episodes or stand-ins, one row per show. */
export function shows(items: Item[]): Item[] {
    const seen = new Map<string, Item>();
    for (const i of items) {
        const key = core.showKey(i.showName ?? i.name);
        if (!seen.has(key)) seen.set(key, i);
    }
    return [...seen.values()];
}

export async function episodesOf(show: Item): Promise<Item[]> {
    const p = current();
    if (!p) return [];
    const deferredKey = m3uShowKey(show.url);
    let episodes: Item[];
    if (deferredKey) {
        const stored = await safely("Episodes", () => readDeferred(p.id, p.gen, deferredKey), [] as Item[]);
        episodes = materializeShow(show.url, stored) ?? [];
    } else {
        const all = await kindItems("series");
        const key = core.showKey(show.showName ?? show.name);
        const own = all.filter(
            (i) =>
                core.showKey(i.showName ?? i.name) === key &&
                !i.url.startsWith("xtream-series:") &&
                !m3uShowKey(i.url) &&
                !isMediaShow(i.url),
        );
        episodes = own.length
            ? own.sort((a, b) => a.season - b.season || a.episode - b.episode)
            : await safely("Episodes", () => loadEpisodes(tvFetch, p.login, show), []);
    }
    // Pending Trakt/Simkl history import marks land once episode rows exist.
    if (episodes.length) {
        const { applyPendingForEpisodes } = await import("./history-import.ts");
        const { localEpisode } = await import("@tuned/shared/history-import");
        const { showTitleId } = await import("./browse.ts");
        const series = await kindItems("series");
        const rows = episodes.flatMap((item) => {
            if (!(item.season > 0 && item.episode > 0)) return [];
            const titleId = showTitleId(item, series, (name) => core.showKey(name));
            return [
                localEpisode(
                    item.id,
                    titleId,
                    item.showName ?? item.name,
                    item.year,
                    item.season,
                    item.episode,
                    item.androidId || undefined,
                ),
            ];
        });
        void applyPendingForEpisodes(rows);
    }
    return episodes;
}

export function search(items: Item[], query: string): Item[] {
    return searchLibrary(items, query, (id) => playlistNames.get(id));
}

/**
 * The playlist's favourites for the profile in use. Signed in to an account with profiles, Favourites are the
 * account's, as the phone and website keep them: channels and movies by Android's stream id, whole shows by
 * `StableId.show` (`showFavouriteId`). Otherwise they're kept on the TV for each playlist.
 */
export async function loadFavourites(): Promise<void> {
    const id = currentId.get();
    const raw = id ? await kv.get(KEYS.favourites(id, currentProfile()?.id)) : null;
    const kept = safelyParse(raw);
    const profile = accountProfile();
    if (!profile || !current()?.gen) return void favourites.set(new Set(kept));
    const items = [...(await kindItems("live")), ...(await kindItems("movie"))];
    const series = shows(await kindItems("series"));
    const showRows = series.map((i) => ({ id: i.id, showKey: String(core.showKey(i.showName ?? i.name)) }));
    favourites.set(new Set([...favouritesOnTv(profile, items), ...showFavouritesOnTv(profile.favourites, showRows)]));
}

function safelyParse(raw: string | null): string[] {
    try {
        const list: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
    } catch {
        return [];
    }
}

/** Stars or unstars a favourite kept on the TV when Favourites aren't the account's (signed out, or no profiles yet). */
export async function keepFavourite(itemId: string, on: boolean): Promise<void> {
    const id = currentId.get();
    if (!id) return;
    const key = KEYS.favourites(id, currentProfile()?.id);
    const kept = safelyParse(await kv.get(key));
    const next = on ? (kept.includes(itemId) ? kept : [...kept, itemId]) : kept.filter((x) => x !== itemId);
    await kv.set(key, JSON.stringify(next));
}

/** Saves a new Favourites order on the TV (when Favourites aren't the account's). */
export async function keepFavouriteOrder(ids: readonly string[]): Promise<void> {
    const id = currentId.get();
    if (!id) return;
    const key = KEYS.favourites(id, currentProfile()?.id);
    const kept = new Set(safelyParse(await kv.get(key)));
    const next = ids.filter((x) => kept.has(x));
    for (const x of kept) if (!next.includes(x)) next.push(x);
    await kv.set(key, JSON.stringify(next));
}

/**
 * Takes the profiles, lists and channel edits from the account's backup, as read or as the TV just saved it, and
 * keeps them for when the TV is offline. Edits that changed redraw the lists.
 */
/** The active profile's synced watch progress for `androidId`, if any. */
export function accountHistoryEntry(androidId: string): HistoryEntry | null {
    const p = accountProfile();
    if (!p || !androidId) return null;
    return accountHistory.get()[p.id]?.find((h) => h.itemId === androidId) ?? null;
}

export async function takeBackup(text: string, { settingsAlreadyApplied = false } = {}): Promise<void> {
    const read = profilesFromBackup(text);
    const lists = listsFromBackup(text);
    const history = historyFromBackup(text);
    const followed = followsFromBackup(text);
    const { guideFixesFromBackup } = await import("@tuned/shared/guide-fixes");
    const fixes = guideFixesFromBackup(text);
    const editsChanged = JSON.stringify(lists.edits) !== JSON.stringify(accountLists.get().edits);
    const fixesChanged = JSON.stringify(fixes) !== JSON.stringify(guideFixes.get());
    profiles.set(read);
    accountLists.set(lists);
    accountHistory.set(history);
    follows.set(followed);
    guideFixes.set(fixes);
    await kv.set(KEYS.profiles, await seal(JSON.stringify(read)));
    await kv.set(KEYS.lists, await seal(JSON.stringify(lists)));
    await kv.set(KEYS.history, await seal(JSON.stringify(history)));
    await kv.set(KEYS.follows, JSON.stringify(followed));
    await kv.set(KEYS.guideFixes, JSON.stringify(fixes));
    if (fixesChanged) {
        guide.clear();
        guideVersion.set((v) => v + 1);
    }
    try {
        const copy = syncCopyOf(parseKeepingIds(text));
        if (!settingsAlreadyApplied) {
            await adoptBackupSettings(tvSettingsFromBackup(copy?.settings), startTabFromBackup(copy?.settings));
            const { introsFromCopy } = await import("@tuned/shared/backup-sync");
            const { replaceIntros } = await import("@tuned/shared/intro");
            const { saveSeriesRules, seriesRulesFromCopy } = await import("@tuned/shared/series-rules");
            await replaceIntros(kv, introsFromCopy(copy));
            await saveSeriesRules(kv, seriesRulesFromCopy(copy));
        }
        // Extra guide links from the phone: keep them on matching playlists so the next guide refresh fills gaps.
        if (Array.isArray(copy?.playlists)) {
            const fromBackup = (await import("@tuned/shared/backup-sync")).compatiblePlaylists(copy);
            if (fromBackup.length) {
                let changed = false;
                const nextPlaylists = playlists.get().map((p) => {
                    const match = fromBackup.find((l) => samePlaylist(l, p.login));
                    if (!match) return p;
                    const extras = match.extraGuides ?? [];
                    const had = p.login.extraGuides ?? [];
                    if (extras.join("\n") === had.join("\n")) return p;
                    changed = true;
                    return { ...p, login: { ...p.login, extraGuides: extras } };
                });
                if (changed) {
                    playlists.set(nextPlaylists);
                    await savePlaylists();
                }
            }
        }
    } catch (error) {
        log("Backup", `Couldn't apply settings: ${String((error as Error)?.message ?? error)}`);
    }
    if (editsChanged) {
        cache.clear();
        playlistNames.clear();
    }
    await loadFavourites();
    libraryVersion.set((v) => v + 1);
    await import("./services.ts").then((m) => m.takeServicesFromBackup(text));
    await takeSubtitlesFromBackup(text);
}

// ---- Profiles (profiles.md) ----

export const currentProfile = (): Profile | null => profiles.get().profiles.find((p) => p.id === profileId.get()) ?? null;

/** PBKDF2 for checking a PIN against the hash the phone made, on the TV's own crypto. */
export const pbkdf2 = webPbkdf2(crypto.subtle as never);

// Signing in reads the account's profiles; signing out of it (here, or the TV removed on the website) forgets them.
let quiet = false;
account.subscribe((state) => {
    if (quiet) return;
    if (state.signedIn && !profiles.get().profiles.length) void refreshProfiles();
    if (!state.signedIn && profiles.get().profiles.length) void forgetProfiles();
});

async function forgetProfiles(): Promise<void> {
    profiles.set(NO_PROFILES);
    accountLists.set(NO_LISTS);
    accountHistory.set(NO_HISTORY);
    follows.set([]);
    guideFixes.set(NO_FIXES);
    await kv.remove(KEYS.guideFixes);
    await kv.remove(KEYS.profiles);
    await kv.remove(KEYS.lists);
    await kv.remove(KEYS.history);
    await kv.remove(KEYS.follows);
    cache.clear();
    playlistNames.clear();
    await useProfile(null);
}

/** Reads the profiles from the account's backup. Offline, the ones read last stay. */
export async function refreshProfiles(): Promise<void> {
    if (!account.get().signedIn) return;
    const text = await safely("Profiles", () => tunedAccount.backup(), null);
    if (text === null) return;
    await takeBackup(text);
    const read = profiles.get();
    if (profileId.get() && !currentProfile()) await useProfile(null);
    if (read.profiles.length > 1 && !profileId.get()) profilePicked.set(false);
    else if (read.profiles.length < 2) profilePicked.set(true);
}

/** Watches as `id` from now on: its favourites, and kids mode for a kids profile. The PIN was asked already. */
export async function useProfile(id: string | null): Promise<void> {
    if (id !== profileId.get()) lockSession.relock();
    profileId.set(id);
    profilePicked.set(true);
    if (id) await kv.set(KEYS.profile, id);
    else await kv.remove(KEYS.profile);
    await loadFavourites();
    libraryVersion.set((v) => v + 1);
}

/** Remembers the live channel just opened, for Start on the last channel and Live TV focus. */
export function rememberLastChannel(item: Item): void {
    if (item.kind !== "live") return;
    const playlist = currentId.get();
    if (!playlist) return;
    void lastChannels.save(playlist, profileId.get(), item.id).catch(() => undefined);
}

/**
 * Like a cable box: once per open, with the setting on and Who's watching answered, open the player on the last
 * visible live channel (or the first when none is stored). Returns the item when it started playback.
 */
export async function maybeStartLastChannel(play: (item: Item, list: readonly Item[]) => Promise<void>): Promise<Item | null> {
    if (didAutoStart) return null;
    const waiting = profiles.get().profiles.length > 1 && !profilePicked.get();
    if (!startsOnLastChannel({ startOnLastChannel: settings.get().startOnLastChannel, waitingForProfile: waiting })) return null;
    const playlist = current();
    if (!playlist?.gen) return null;
    didAutoStart = true;
    const all = visibleItems(await kindItems("live"));
    const saved = await lastChannels.load(playlist.id, profileId.get()).catch(() => null);
    const channel = resolveStartChannel(saved, all);
    // A locked channel waits for someone to pick it, rather than asking for the PIN as the app opens.
    if (!channel || refused(channel)) return null;
    // Open in the channel's own group so up/down walk that list, as picking it from Live TV would.
    const group = channel.group ? inGroup(all, channel.group) : all;
    const list = group.some((c) => c.id === channel.id) ? group : all;
    await play(channel, list);
    return channel;
}

// ---- Channel and group locks (profiles.md) ----

/** The parental PIN opening every lock until the app closes or the profile switches; never stored. */
export const lockSession = new LockSession();
/** Whether the PIN has opened the locks, for screens to redraw their padlocks. */
export const locksOpen = store(false);
lockSession.subscribe(() => locksOpen.set(lockSession.open));

/** A parental PIN a screen should ask for: to open the locks and watch, or to change a lock (which opens nothing). */
export interface LockAsk {
    readonly toOpen: boolean;
    readonly then: () => void;
}
export const lockAsk = store<LockAsk | null>(null);

let lockSetFrom: readonly string[] | null = null;
let lockSetNow: ReadonlySet<string> = new Set();

/** The synced `locks` setting as a set, built again only when it changes. */
export function lockSet(): ReadonlySet<string> {
    const { locks } = settings.get();
    if (locks !== lockSetFrom) {
        lockSetFrom = locks;
        lockSetNow = new Set(locks);
    }
    return lockSetNow;
}

/** Whether opening `item` needs the parental PIN first, or is refused outright on a kids profile. */
export const refused = (item: Item): boolean => lockRefused(item, lockSet(), { open: lockSession.open, kids: !!currentProfile()?.kids });

/** The padlock a channel shows: none, shut, or open while the PIN has opened the locks. */
export function lockMark(item: Item): "none" | "locked" | "open" {
    if (item.kind !== "live" || !isLocked(lockSet(), item)) return "none";
    return lockSession.open && !currentProfile()?.kids ? "open" : "locked";
}

/** Locks are changed with the parental PIN, so a kids profile, or an account with no PIN to hold them, isn't offered it. */
export const canChangeLocks = (): boolean => !currentProfile()?.kids && !!profiles.get().parentalPin;

/** Changing a lock takes the PIN unless it has opened the locks already; typing it here opens nothing. */
function changeLocks(edit: (locks: readonly string[]) => string[]): void {
    if (currentProfile()?.kids) return;
    const save = () => void saveSettings({ locks: edit(settings.get().locks) });
    if (lockSession.open || !profiles.get().parentalPin) return save();
    lockAsk.set({ toOpen: false, then: save });
}

export function setChannelLocked(item: Item, locked: boolean): void {
    if (item.androidId) changeLocks((locks) => setChannelLock(locks, item.androidId, locked));
}

export function setGroupLocked(group: string, locked: boolean): void {
    changeLocks((locks) => setGroupLock(locks, group, locked));
}

/** Settings › Remove every channel lock. */
export function clearLocks(): void {
    changeLocks(() => []);
}

// ---- The guide ----

const guide = new Map<string, Promise<Map<string, Programme[]>>>();

function guideFor(listId: string): Promise<Map<string, Programme[]>> {
    let found = guide.get(listId);
    if (!found) {
        found = safely(
            "Guide",
            async () => {
                const byChannel = new Map<string, Programme[]>();
                for (const p of await readGuide(listId)) {
                    const list = byChannel.get(p.channel) ?? [];
                    list.push(p);
                    byChannel.set(p.channel, list);
                }
                for (const list of byChannel.values()) list.sort((a, b) => a.start - b.start);
                return byChannel;
            },
            new Map(),
        );
        guide.set(listId, found);
    }
    return found;
}

/** What's on a channel now and next, from the guide on the device (with account guide fixes applied). */
export async function nowNext(item: Item, now = Date.now()): Promise<{ now: Programme | null; next: Programme | null }> {
    return pickNowNext(await programmes(item), now);
}

/**
 * Every channel's programmes by playlist guide id, sorted, with remaps and offsets from the account applied so the
 * grid, search, mini guide and reminders all see the same times as the phone.
 */
export async function guideByChannel(): Promise<Map<string, Programme[]>> {
    const id = currentId.get();
    if (!id) return new Map();
    const raw = await guideFor(id);
    const live = await kindItems("live");
    const fixes = guideFixes.get();
    const whole = settings.get().guideOffsetMinutes;
    if (!Object.keys(fixes).length && !whole) return raw;
    const out = new Map<string, Programme[]>();
    for (const item of live) {
        const key = item.tvgId?.trim();
        if (!key || out.has(key)) continue;
        out.set(key, programmesForChannel(item, raw, fixes, whole));
    }
    // Keep unmapped guide ids (remap picker / search) so a hand-picked entry is still findable.
    for (const [key, list] of raw)
        if (!out.has(key)) out.set(key, whole ? programmesForChannel({ androidId: "", tvgId: key }, raw, NO_FIXES, whole) : list);
    return out;
}

export async function programmes(item: Item): Promise<Programme[]> {
    const id = currentId.get();
    if (!id) return [];
    return programmesForChannel(item, await guideFor(id), guideFixes.get(), settings.get().guideOffsetMinutes);
}

/** Saves a per-channel guide fix to the Tuned account and applies it here at once. */
export async function saveGuideFix(change: GuideFixChange): Promise<GuideFixProblem | null> {
    const { pushGuideFixChange } = await import("@tuned/shared/guide-fixes");
    const problem = await pushGuideFixChange(tunedAccount, change);
    if (problem) return problem;
    const next = { ...guideFixes.get() };
    if (change.op === "clear" || (!change.guideId && change.offsetMinutes === 0)) delete next[change.itemId];
    else
        next[change.itemId] = {
            itemId: change.itemId,
            guideId: change.guideId,
            offsetMinutes: change.offsetMinutes,
            playlistTvgId: change.playlistTvgId,
        };
    guideFixes.set(next);
    await kv.set(KEYS.guideFixes, JSON.stringify(next));
    guide.clear();
    guideVersion.set((v) => v + 1);
    return null;
}

export const nameOf = playlistName;
export { redactor };
