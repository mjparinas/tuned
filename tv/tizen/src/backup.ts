// Tuned-account backup round-trip, settings sync and shared-catalogue fallback for Tizen (docs/decisions/accounts.md,
// playlist.md). Shared logic lives in `@tuned/shared`; this file maps the TV's settings and Item shapes.
import type { SharedChannelsCopy } from "@tuned/shared/account-channels";
import { ACCOUNT_BASE, type TunedAccount } from "@tuned/shared/account";
import { forgetBackupSync, playlistRows, runBackupSync, type BackupRunResult } from "@tuned/shared/backup-sync";
import { hashText, type Item, type Programme } from "@tuned/shared";
import type { PlaylistLogin } from "@tuned/shared/login";
import type { CryptoLike, Fetch, Gunzip, KeyValueStore, Log } from "@tuned/shared/platform";
import { pickPlayerPrefs, type PlayerPrefs } from "@tuned/shared/player-prefs";
import { joinTvSettings, type TvSettings } from "@tuned/shared/settings-sync";
import { smallSettings, type SmallSettings } from "@tuned/shared/small-settings";
import type { Accent } from "@tuned/shared/tv-calibrate";
import type { SortOrder } from "@tuned/shared/sort";

export interface SyncSettings extends PlayerPrefs, SmallSettings {
    hide247: boolean;
    sortMovies: SortOrder;
    sortShows: SortOrder;
    guideGrid: boolean;
    channelNumbers: boolean;
    tuneWaitS: number;
    pinnedGroups: string;
    hiddenGroups: readonly string[];
    hiddenRegions: readonly string[];
    startOnLastChannel: boolean;
    autoReconnect: boolean;
    backupCopies: boolean;
    autoPlayNext: boolean;
    skipIntroMs: number;
    autoSubtitles: boolean;
    accent: Accent;
    pureBlack: boolean;
    guideOffsetMinutes: number;
}

export function settingsToTv(s: SyncSettings): TvSettings {
    return {
        hide247: s.hide247,
        sortMovies: s.sortMovies,
        sortShows: s.sortShows,
        liveGrid: s.guideGrid,
        channelNumbers: s.channelNumbers,
        tuneWaitS: s.tuneWaitS,
        pinnedGroups: s.pinnedGroups,
        hiddenGroups: s.hiddenGroups,
        hiddenRegions: s.hiddenRegions,
        startOnLastChannel: s.startOnLastChannel,
        autoReconnect: s.autoReconnect,
        backupCopies: s.backupCopies,
        autoPlayNext: s.autoPlayNext,
        skipIntroMs: s.skipIntroMs,
        autoSubtitles: s.autoSubtitles,
        accent: s.accent,
        pureBlack: s.pureBlack,
        guideOffsetMinutes: s.guideOffsetMinutes,
        ...pickPlayerPrefs(s),
        ...smallSettings(s),
    };
}

export function applyTvToSettings<T extends SyncSettings>(
    local: T,
    fromBackup: Partial<TvSettings>,
    changedSince?: ReadonlySet<string>,
): T {
    const joined = joinTvSettings(settingsToTv(local), fromBackup, changedSince);
    return {
        ...local,
        hide247: joined.hide247,
        sortMovies: joined.sortMovies,
        sortShows: joined.sortShows,
        guideGrid: joined.liveGrid,
        channelNumbers: joined.channelNumbers,
        tuneWaitS: joined.tuneWaitS,
        pinnedGroups: joined.pinnedGroups,
        hiddenGroups: [...joined.hiddenGroups],
        hiddenRegions: [...joined.hiddenRegions],
        startOnLastChannel: joined.startOnLastChannel,
        autoReconnect: joined.autoReconnect,
        backupCopies: joined.backupCopies,
        autoPlayNext: joined.autoPlayNext,
        skipIntroMs: joined.skipIntroMs,
        autoSubtitles: joined.autoSubtitles,
        accent: joined.accent,
        pureBlack: joined.pureBlack,
        guideOffsetMinutes: joined.guideOffsetMinutes,
        ...pickPlayerPrefs(joined),
        ...smallSettings(joined),
    };
}

export async function syncAccountBackup(deps: {
    account: TunedAccount;
    store: KeyValueStore;
    crypto: CryptoLike;
    settings: SyncSettings;
    playlists: PlaylistLogin[];
    intros?: () => Record<string, string> | Promise<Record<string, string>>;
    changedSince?: ReadonlySet<string>;
    log?: Log;
}): Promise<BackupRunResult> {
    return runBackupSync({
        account: deps.account,
        store: deps.store,
        crypto: deps.crypto,
        settings: () => settingsToTv(deps.settings),
        playlists: () => playlistRows(deps.playlists),
        intros: deps.intros,
        changedSince: () => deps.changedSince ?? new Set(),
        log: deps.log,
    });
}

export { forgetBackupSync };

export function itemsFromShared(copy: SharedChannelsCopy): Item[] {
    return copy.channels.map((c, order) => ({
        id: `l${hashText(c.url)}`,
        kind: "live" as const,
        name: c.name,
        url: c.url,
        group: c.group,
        tvgId: c.tvgId,
        logo: c.logo,
        region: c.region,
        adult: c.adult,
        showName: null,
        season: 0,
        episode: 0,
        order,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: c.number || order + 1,
        androidId: c.androidId || "0",
    }));
}

export function programmesFromShared(copy: SharedChannelsCopy): Programme[] {
    return copy.guide.map((p) => ({
        channel: p.channelId,
        start: p.start,
        stop: p.stop,
        title: p.title,
        desc: null,
        categories: [],
    }));
}

export async function fillItemsFromAccount(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gunzip: Gunzip;
    login: PlaylistLogin;
    base?: string;
    log?: Log;
}): Promise<{ items: Item[]; programmes: Programme[] } | null> {
    // Local files, MAC portals and media servers never join the account catalogue; fallback is for Xtream and M3U links only.
    if (deps.login.kind === "file" || deps.login.kind === "stalker" || deps.login.kind === "media") return null;
    // Lazy: keep SharedChannels parse/upload helpers out of the first-paint chunk (check-build.mjs).
    const { fillFromAccountChannels, readChannelShare, shareIdForLogin } = await import("@tuned/shared/account-channels");
    const shareLogin =
        deps.login.kind === "xtream"
            ? { kind: "xtream" as const, server: deps.login.server, username: deps.login.username, password: deps.login.password }
            : { kind: "m3u" as const, url: deps.login.url };
    let copy = await fillFromAccountChannels(
        {
            fetch: deps.fetch,
            base: deps.base ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            gunzip: deps.gunzip,
            log: deps.log,
        },
        deps.crypto,
        shareLogin,
    );
    if (!copy) {
        const id = await shareIdForLogin(deps.crypto, shareLogin);
        const text = await deps.account.channelList(id);
        if (!text) return null;
        const username = deps.login.kind === "xtream" ? deps.login.username : "";
        const password = deps.login.kind === "xtream" ? deps.login.password : "";
        copy = readChannelShare(text, username, password);
    }
    if (!copy || !copy.channels.length) return null;
    return { items: itemsFromShared(copy), programmes: programmesFromShared(copy) };
}
