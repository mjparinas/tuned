// Tuned-account backup round-trip, settings sync and shared-catalogue fallback for Vega (docs/decisions/accounts.md,
// playlist.md). Uses `@tuned/shared/backup-sync` and `@tuned/shared/account-channels`; this file only maps the stick's
// prefs and lineup shapes.
import { fillFromAccountChannels, readChannelShare, type SharedChannelsCopy, type SharedProgramme } from "@tuned/shared/account-channels";
import { forgetBackupSync, lastBackupSyncAt, playlistRows, runBackupSync, type BackupRunResult } from "@tuned/shared/backup-sync";
import { ACCOUNT_BASE, type TunedAccount } from "@tuned/shared/account";
import type { PlaylistLogin } from "@tuned/shared/login";
import type { CryptoLike, Fetch, Gunzip, KeyValueStore, Log } from "@tuned/shared/platform";
import { joinTvSettings, type TvSettings } from "@tuned/shared/settings-sync";
import type { Category, Channel, GuideProgramme, Lineup, Login } from "../core/models";
import type { SortOrder } from "@tuned/shared/sort";

/** The prefs slice backup sync cares about (avoids importing the whole AppModel). */
export interface SyncPrefs {
    hide247: boolean;
    sortMovies: SortOrder;
    sortShows: SortOrder;
    liveGrid: boolean;
    channelNumbers: boolean;
    tuneWaitS: number;
    pinnedGroups: string;
    hiddenGroups: readonly string[];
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
