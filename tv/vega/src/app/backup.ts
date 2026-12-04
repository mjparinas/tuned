// Tuned-account backup round-trip, settings sync and shared-catalogue fallback for Vega (docs/decisions/accounts.md,
// playlist.md). Uses `@tuned/shared/backup-sync` and `@tuned/shared/account-channels`; this file only maps the stick's
// prefs and lineup shapes.
import {
    canShareChannels,
    fillFromAccountChannels,
    hideLogin,
    readChannelShare,
    uploadSharedChannels,
    type ShareChannelsResult,
    type SharedChannelsCopy,
    type SharedProgramme,
} from "@tuned/shared/account-channels";
import { ACCOUNT_BASE, type TunedAccount } from "@tuned/shared/account";
import {
    canShareCatalog,
    uploadSharedCatalog,
    type CatalogMovie,
    type CatalogShow,
    type ShareCatalogResult,
} from "@tuned/shared/catalog-share";
import { forgetBackupSync, lastBackupSyncAt, playlistRows, runBackupSync, type BackupRunResult } from "@tuned/shared/backup-sync";
import type { PlaylistLogin } from "@tuned/shared/login";
import type { CryptoLike, Fetch, Gunzip, Gzip, KeyValueStore, Log } from "@tuned/shared/platform";
import { pickPlayerPrefs, type PlayerPrefs } from "@tuned/shared/player-prefs";
import { joinTvSettings, type TvSettings } from "@tuned/shared/settings-sync";
import { smallSettings, type SmallSettings } from "@tuned/shared/small-settings";
import type { Accent } from "@tuned/shared/tv-calibrate";
import type { Category, Channel, GuideProgramme, Library, Lineup, Login, Title } from "../core/models";
import type { SortOrder } from "@tuned/shared/sort";

/** The prefs slice backup sync cares about (avoids importing the whole AppModel). */
export interface SyncPrefs extends PlayerPrefs, SmallSettings {
    hide247: boolean;
    sortMovies: SortOrder;
    sortShows: SortOrder;
    liveGrid: boolean;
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

export function prefsToTvSettings(prefs: SyncPrefs): TvSettings {
    return {
        hide247: prefs.hide247,
        sortMovies: prefs.sortMovies,
        sortShows: prefs.sortShows,
        liveGrid: prefs.liveGrid,
        channelNumbers: prefs.channelNumbers,
        tuneWaitS: prefs.tuneWaitS,
        pinnedGroups: prefs.pinnedGroups,
        hiddenGroups: prefs.hiddenGroups,
        hiddenRegions: prefs.hiddenRegions,
        startOnLastChannel: prefs.startOnLastChannel,
        autoReconnect: prefs.autoReconnect,
        backupCopies: prefs.backupCopies,
        autoPlayNext: prefs.autoPlayNext,
        skipIntroMs: prefs.skipIntroMs,
        autoSubtitles: prefs.autoSubtitles,
        accent: prefs.accent,
        pureBlack: prefs.pureBlack,
        guideOffsetMinutes: prefs.guideOffsetMinutes,
        ...pickPlayerPrefs(prefs),
        ...smallSettings(prefs),
    };
}

export function applyTvSettings<T extends SyncPrefs>(prefs: T, fromBackup: Partial<TvSettings>, changedSince?: ReadonlySet<string>): T {
    const joined = joinTvSettings(prefsToTvSettings(prefs), fromBackup, changedSince);
    return {
        ...prefs,
        hide247: joined.hide247,
        sortMovies: joined.sortMovies,
        sortShows: joined.sortShows,
        liveGrid: joined.liveGrid,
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

export function loginRows(logins: Login[]): ReturnType<typeof playlistRows> {
    const shared: PlaylistLogin[] = [];
    for (const login of logins) {
        if (login.kind === "xtream") {
            shared.push({
                kind: "xtream",
                server: login.server,
                username: login.username,
                password: login.password,
                name: login.name ?? "",
            });
        } else if (login.kind === "stalker") {
            shared.push({
                kind: "stalker",
                portal: login.portal,
                mac: login.mac,
                guideUrl: login.guideUrl ?? "",
                name: login.name ?? "",
            });
        } else if (login.kind === "link") {
            // File playlists stay on this stick and are never pushed in the account backup.
            shared.push({
                kind: "m3u",
                url: login.playlistUrl,
                guideUrl: login.guideUrl ?? "",
                name: login.name ?? "",
            });
        }
    }
    return playlistRows(shared);
}

export async function syncAccountBackup(deps: {
    account: TunedAccount;
    store: KeyValueStore;
    crypto: CryptoLike;
    prefs: SyncPrefs;
    playlists: Login[];
    intros?: () => Record<string, string> | Promise<Record<string, string>>;
    changedSince?: ReadonlySet<string>;
    log?: Log;
}): Promise<BackupRunResult> {
    return runBackupSync({
        account: deps.account,
        store: deps.store,
        crypto: deps.crypto,
        settings: () => prefsToTvSettings(deps.prefs),
        playlists: () => loginRows(deps.playlists),
        intros: deps.intros,
        changedSince: () => deps.changedSince ?? new Set(),
        log: deps.log,
    });
}

export { forgetBackupSync, lastBackupSyncAt };

function shareLoginOf(login: Login) {
    if (login.kind === "xtream") {
        return { kind: "xtream" as const, server: login.server, username: login.username, password: login.password };
    }
    if (login.kind === "link") {
        return { kind: "link" as const, url: login.playlistUrl };
    }
    return null;
}

/** Live channels after a successful refresh (guide from in-memory cache when present). */
export async function shareLiveFromLineup(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gzip: Gzip;
    store: KeyValueStore;
    login: Login;
    lineup: Lineup;
    /** In-memory guide: Vega's list rows use `end`, the grid uses `stop`. */
    guide?: Record<string, readonly { start: number; stop?: number; end?: number; title: string }[]>;
    site?: string;
    force?: boolean;
    log?: Log;
}): Promise<ShareChannelsResult> {
    if (!canShareChannels(deps.login.kind === "link" ? "link" : deps.login.kind)) return "skipped";
    const shareLogin = shareLoginOf(deps.login);
    if (!shareLogin) return "skipped";
    const username = deps.login.kind === "xtream" ? deps.login.username : "";
    const password = deps.login.kind === "xtream" ? deps.login.password : "";
    const categories = new Map(deps.lineup.categories.map((c) => [c.id, c.name]));
    const guideRows = [];
    for (const channel of deps.lineup.channels) {
        const guideId = channel.guideId ?? channel.id;
        for (const p of deps.guide?.[channel.id] ?? []) {
            const stop = p.stop ?? p.end;
            if (stop == null) continue;
            guideRows.push({ channelId: guideId, start: p.start, stop, title: p.title, genre: 0 });
        }
    }
    return uploadSharedChannels({
        access: {
            fetch: deps.fetch,
            base: deps.site ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            log: deps.log,
        },
        crypto: deps.crypto,
        gzip: deps.gzip,
        store: deps.store,
        login: shareLogin,
        channels: deps.lineup.channels.map((c) => ({
            name: c.name,
            group: categories.get(c.categoryId) ?? c.categoryId,
            logo: c.logo ?? null,
            tvgId: c.guideId ?? null,
            number: c.number,
            url: hideLogin(c.url, username, password),
            region: null,
            adult: false,
            androidId: /^-?\d+$/.test(c.id) ? c.id : "0",
        })),
        guide: guideRows,
        force: deps.force,
    });
}

function titleMovies(library: Library | null | undefined, login: Login): CatalogMovie[] {
    if (!library) return [];
    const username = login.kind === "xtream" ? login.username : "";
    const password = login.kind === "xtream" ? login.password : "";
    const categories = new Map(library.movieCategories.map((c) => [c.id, c.name]));
    return library.movies.map((m: Title) => ({
        name: m.name,
        group: categories.get(m.categoryId) ?? m.categoryId,
        logo: m.poster,
        url: hideLogin(m.url ?? "", username, password),
        region: null,
        adult: false,
        androidId: /^-?\d+$/.test(m.id.replace(/^m/, "")) ? m.id.replace(/^m/, "") : "0",
        year: m.year,
        added: m.added ?? 0,
        rating: m.rating,
    }));
}

function titleShows(library: Library | null | undefined): CatalogShow[] {
    if (!library) return [];
    const categories = new Map(library.showCategories.map((c) => [c.id, c.name]));
    return library.shows.map((s: Title) => ({
        name: s.name,
        group: categories.get(s.categoryId) ?? s.categoryId,
        cover: s.poster,
        region: null,
        adult: false,
        androidId: /^-?\d+$/.test(s.id.replace(/^s/, "")) ? s.id.replace(/^s/, "") : "0",
        year: s.year,
        added: s.added ?? 0,
        rating: s.rating,
        episodeHint: s.episodes?.length ?? library.deferredEpisodes?.[s.id]?.length ?? 0,
    }));
}

/** Movies and show cards with the backup run. */
export async function shareCatalogFromLibrary(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gzip: Gzip;
    store: KeyValueStore;
    login: Login;
    library: Library | null | undefined;
    site?: string;
    force?: boolean;
    log?: Log;
}): Promise<ShareCatalogResult> {
    const kind = deps.login.kind === "link" ? "link" : deps.login.kind;
    if (!canShareCatalog(kind)) return "skipped";
    const shareLogin = shareLoginOf(deps.login);
    if (!shareLogin) return "skipped";
    return uploadSharedCatalog({
        access: {
            fetch: deps.fetch,
            base: deps.site ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            log: deps.log,
        },
        crypto: deps.crypto,
        gzip: deps.gzip,
        store: deps.store,
        login: shareLogin,
        movies: titleMovies(deps.library, deps.login),
        shows: titleShows(deps.library),
        force: deps.force,
    });
}

/** Live TV from the account's shared catalogue as a Vega lineup. */
export function lineupFromShared(copy: SharedChannelsCopy): Lineup {
    const groups = new Map<string, Category>();
    const channels: Channel[] = [];
    copy.channels.forEach((c, i) => {
        const categoryId = c.group || "all";
        if (!groups.has(categoryId)) groups.set(categoryId, { id: categoryId, name: c.group || "All" });
        channels.push({
            id: c.androidId || `acct-${i}`,
            name: c.name,
            number: c.number || i + 1,
            categoryId,
            logo: c.logo,
            url: c.url,
            guideId: c.tvgId ?? undefined,
        });
    });
    return {
        categories: [...groups.values()],
        channels,
        savedAt: copy.savedAt || Date.now(),
    };
}

/** Guide rows keyed by channel id for the grid / now-and-next. */
export function guideFromShared(copy: SharedChannelsCopy, channels: readonly Channel[]): Record<string, GuideProgramme[]> {
    const byTvg = new Map<string, string>();
    for (const c of channels) {
        if (c.guideId) byTvg.set(c.guideId, c.id);
    }
    const out: Record<string, GuideProgramme[]> = {};
    const add = (id: string, p: SharedProgramme) => {
        const list = out[id] ?? (out[id] = []);
        list.push({ start: p.start, stop: p.stop, title: p.title, desc: null });
    };
    for (const p of copy.guide) {
        const channelId = byTvg.get(p.channelId) ?? channels.find((c) => c.id === p.channelId)?.id;
        if (channelId) add(channelId, p);
    }
    for (const list of Object.values(out)) list.sort((a, b) => a.start - b.start);
    return out;
}

export async function fillLineupFromAccount(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gunzip: Gunzip;
    login: Login;
    site?: string;
    log?: Log;
}): Promise<{ lineup: Lineup; guide: Record<string, GuideProgramme[]>; fromAccount: true } | null> {
    // Local files, MAC portals and media servers have no share id on the account; catalogue fallback is for Xtream and M3U links only.
    if (deps.login.kind === "file" || deps.login.kind === "stalker" || deps.login.kind === "media") return null;
    const shareLogin =
        deps.login.kind === "xtream"
            ? { kind: "xtream" as const, server: deps.login.server, username: deps.login.username, password: deps.login.password }
            : { kind: "link" as const, url: deps.login.playlistUrl };
    const copy = await fillFromAccountChannels(
        {
            fetch: deps.fetch,
            base: deps.site ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            gunzip: deps.gunzip,
            log: deps.log,
        },
        deps.crypto,
        shareLogin,
    );
    if (!copy) {
        // Fallback path that uses TunedAccount.channelList directly when fetch wrapper isn't enough.
        return null;
    }
    const lineup = lineupFromShared(copy);
    return { lineup, guide: guideFromShared(copy, lineup.channels), fromAccount: true };
}

/** Parses ChannelShare text already fetched through the account. */
export function lineupFromChannelText(text: string, login: Login): { lineup: Lineup; guide: Record<string, GuideProgramme[]> } | null {
    const username = login.kind === "xtream" ? login.username : "";
    const password = login.kind === "xtream" ? login.password : "";
    const copy = readChannelShare(text, username, password);
    if (!copy || !copy.channels.length) return null;
    const lineup = lineupFromShared(copy);
    return { lineup, guide: guideFromShared(copy, lineup.channels) };
}
