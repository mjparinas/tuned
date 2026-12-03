// Tuned-account backup round-trip, settings sync and shared-catalogue fallback for Tizen (docs/decisions/accounts.md,
// playlist.md). Shared logic lives in `@tuned/shared`; this file maps the TV's settings and Item shapes.
import {
    canShareChannels,
    fillFromAccountChannels,
    hideLogin,
    readChannelShare,
    shareIdForLogin,
    uploadSharedChannels,
    type ShareChannelsResult,
    type SharedChannelsCopy,
} from "@tuned/shared/account-channels";
import { ACCOUNT_BASE, type TunedAccount } from "@tuned/shared/account";
import {
    canShareCatalog,
    uploadSharedCatalog,
    type CatalogMovie,
    type CatalogShow,
    type ShareCatalogResult,
} from "@tuned/shared/catalog-share";
import { forgetBackupSync, playlistRows, runBackupSync, type BackupRunResult } from "@tuned/shared/backup-sync";
import { hashText, type Item, type Programme } from "@tuned/shared";
import type { PlaylistLogin } from "@tuned/shared/login";
import type { CryptoLike, Fetch, Gunzip, Gzip, KeyValueStore, Log } from "@tuned/shared/platform";
import { joinTvSettings, type TvSettings } from "@tuned/shared/settings-sync";
import type { SortOrder } from "@tuned/shared/sort";

export interface SyncSettings {
    hide247: boolean;
    sortMovies: SortOrder;
    sortShows: SortOrder;
    guideGrid: boolean;
    channelNumbers: boolean;
    tuneWaitS: number;
    startOnLastChannel: boolean;
    autoReconnect: boolean;
    backupCopies: boolean;
    autoPlayNext: boolean;
    skipIntroMs: number;
    autoSubtitles: boolean;
}

export function settingsToTv(s: SyncSettings): TvSettings {
    return {
        hide247: s.hide247,
        sortMovies: s.sortMovies,
        sortShows: s.sortShows,
        liveGrid: s.guideGrid,
        channelNumbers: s.channelNumbers,
        tuneWaitS: s.tuneWaitS,
        startOnLastChannel: s.startOnLastChannel,
        autoReconnect: s.autoReconnect,
        backupCopies: s.backupCopies,
        autoPlayNext: s.autoPlayNext,
        skipIntroMs: s.skipIntroMs,
        autoSubtitles: s.autoSubtitles,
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
        startOnLastChannel: joined.startOnLastChannel,
        autoReconnect: joined.autoReconnect,
        backupCopies: joined.backupCopies,
        autoPlayNext: joined.autoPlayNext,
        skipIntroMs: joined.skipIntroMs,
        autoSubtitles: joined.autoSubtitles,
    };
}

export async function syncAccountBackup(deps: {
    account: TunedAccount;
    store: KeyValueStore;
    crypto: CryptoLike;
    settings: SyncSettings;
    playlists: PlaylistLogin[];
    changedSince?: ReadonlySet<string>;
    log?: Log;
}): Promise<BackupRunResult> {
    return runBackupSync({
        account: deps.account,
        store: deps.store,
        crypto: deps.crypto,
        settings: () => settingsToTv(deps.settings),
        playlists: () => playlistRows(deps.playlists),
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

function shareLoginOf(login: PlaylistLogin) {
    if (login.kind === "xtream") {
        return { kind: "xtream" as const, server: login.server, username: login.username, password: login.password };
    }
    if (login.kind === "m3u") {
        return { kind: "m3u" as const, url: login.url };
    }
    return null;
}

function hideFor(login: PlaylistLogin, url: string): string {
    if (login.kind === "xtream") return hideLogin(url, login.username, login.password);
    return url;
}

/** Live channels (+ guide) after a successful refresh, matching Android SharedChannels. */
export async function shareLiveFromItems(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gzip: Gzip;
    store: KeyValueStore;
    login: PlaylistLogin;
    channels: readonly Item[];
    programmes: readonly Programme[];
    base?: string;
    force?: boolean;
    log?: Log;
}): Promise<ShareChannelsResult> {
    if (!canShareChannels(deps.login.kind)) return "skipped";
    const shareLogin = shareLoginOf(deps.login);
    if (!shareLogin) return "skipped";
    const username = deps.login.kind === "xtream" ? deps.login.username : "";
    const password = deps.login.kind === "xtream" ? deps.login.password : "";
    const live = deps.channels.filter((c) => c.kind === "live");
    return uploadSharedChannels({
        access: {
            fetch: deps.fetch,
            base: deps.base ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            log: deps.log,
        },
        crypto: deps.crypto,
        gzip: deps.gzip,
        store: deps.store,
        login: shareLogin,
        channels: live.map((c) => ({
            name: c.name,
            group: c.group,
            logo: c.logo,
            tvgId: c.tvgId,
            number: c.number,
            url: hideLogin(c.url, username, password),
            region: c.region,
            adult: c.adult,
            androidId: c.androidId,
        })),
        guide: deps.programmes.map((p) => ({
            channelId: p.channel,
            start: p.start,
            stop: p.stop,
            title: p.title,
            genre: 0,
        })),
        force: deps.force,
    });
}

/** Movies and show cards with the backup run, matching Android SharedCatalog. */
export async function shareCatalogFromItems(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gzip: Gzip;
    store: KeyValueStore;
    login: PlaylistLogin;
    movies: readonly Item[];
    shows: readonly Item[];
    base?: string;
    force?: boolean;
    log?: Log;
}): Promise<ShareCatalogResult> {
    if (!canShareCatalog(deps.login.kind)) return "skipped";
    const shareLogin = shareLoginOf(deps.login);
    // File playlists can share VOD on Android; Tizen file logins aren't ShareLogin-shaped — skip.
    if (!shareLogin && deps.login.kind !== "file") return "skipped";
    if (!shareLogin) return "skipped";
    const movies: CatalogMovie[] = deps.movies
        .filter((m) => m.kind === "movie")
        .map((m) => ({
            name: m.name,
            group: m.group,
            logo: m.logo,
            url: hideFor(deps.login, m.url),
            region: m.region,
            adult: m.adult,
            androidId: m.androidId,
            year: m.year,
            added: m.added,
            rating: m.rating,
        }));
    const shows: CatalogShow[] = deps.shows.map((s) => ({
        name: s.showName ?? s.name,
        group: s.group,
        cover: s.logo,
        region: s.region,
        adult: s.adult,
        androidId: s.androidId,
        year: s.year,
        added: s.added,
        rating: s.rating,
        episodeHint: 0,
    }));
    return uploadSharedCatalog({
        access: {
            fetch: deps.fetch,
            base: deps.base ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            log: deps.log,
        },
        crypto: deps.crypto,
        gzip: deps.gzip,
        store: deps.store,
        login: shareLogin,
        movies,
        shows,
        force: deps.force,
    });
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
