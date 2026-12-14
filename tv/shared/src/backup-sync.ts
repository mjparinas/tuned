// One Tuned-account backup round-trip for the TV apps (docs/decisions/accounts.md): pull and apply the backup, join
// settings and compatible playlists with what is on the device, and push local changes the same way Android's
// CloudSyncRepository does. Profiles, lists and history already flow through `@tuned/shared/lists`; this module covers
// the full copy join, TV settings, and playlist keep/skip for source types that stay device-only (local files).
import { backupVersion, decide, fingerprint, type SyncStep } from "./cloud-sync.ts";
import { mergeCopy, PARTIAL, sameCopy } from "./copy-merge.ts";
import { fromHandoff, mediaMarker, type PlaylistLogin } from "./login.ts";
import { parseKeepingIds, stringifyKeepingIds, type BackupAccess } from "./lists.ts";
import type { CryptoLike, KeyValueStore, Log } from "./platform.ts";
import {
    encodeTvSettings,
    joinTvSettings,
    mergeSettingsIntoCopy,
    refreshRequestedAt,
    startTabFromBackup,
    tvSettingsFromBackup,
    type StartTab,
    type TvSettings,
} from "./settings-sync.ts";
import { seriesRulesFromCopy, type SeriesRule } from "./series-rules.ts";

const KEYS = {
    synced: "backup.synced",
    noticed: "backup.noticed",
    changedAt: "backup.changedAt",
    lastSync: "backup.lastSync",
    base: "backup.base",
};

type Obj = { [key: string]: unknown };

export type BackupRunResult =
    | {
          readonly ok: true;
          readonly step: SyncStep;
          readonly copyText: string | null;
          readonly settings: Partial<TvSettings>;
          /**
           * Open on from a backup that still carries the old synced `start_tab`. Device-local now; each TV seeds once
           * when it has no local settings yet ([startTabFromBackup]).
           */
          readonly legacyStartTab?: StartTab;
          /** Learned Skip-intro offsets from the joined copy (Android `copy.intros`). */
          readonly intros: Record<string, string>;
          /** Series recording rules from the joined copy (Android `copy.seriesRules`). */
          readonly seriesRules: readonly SeriesRule[];
          readonly refreshAt: number;
      }
    | { readonly ok: false; readonly problem: "offline" | "signed out" | "conflict" | "paused" };

export interface BackupSyncDeps {
    readonly account: BackupAccess & { backup?(): Promise<string | null> };
    readonly store: KeyValueStore;
    readonly crypto: CryptoLike;
    /** This TV's settings right now (only keys this TV exposes; omitted keys pass through untouched). */
    readonly settings: () => Partial<TvSettings>;
    /** Playlists this TV can open, as Android sync-copy rows (server/username/password/playlistUrl/guideUrl/name). */
    readonly playlists: () => Obj[];
    /** Learned intros on this TV (showKey → `startMs:endMs`), as Android's IntroStore. */
    readonly intros?: () => Record<string, string> | Promise<Record<string, string>>;
    /** Series recording rules on this TV (Android `SeriesRuleStore`). */
    readonly seriesRules?: () => readonly SeriesRule[] | Promise<readonly SeriesRule[]>;
    /** Settings keys the person changed since this run took its snapshot (skip restoring those). */
    readonly changedSince?: () => ReadonlySet<string>;
    readonly log?: Log;
    readonly now?: () => number;
    readonly random?: (bytes: Uint8Array) => Uint8Array;
}

function asObj(v: unknown): Obj | null {
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null;
}

/** The sync copy inside a backup envelope, or the object itself when it is already a copy. */
export function syncCopyOf(parsed: unknown): Obj | null {
    const root = asObj(parsed);
    if (!root) return null;
    const copy = asObj(root.copy);
    return copy ?? root;
}

/** Playlists a TV can open from a backup: Xtream, M3U links, MAC portals and media servers; local files are skipped. */
export function compatiblePlaylists(copy: Obj | null | undefined): PlaylistLogin[] {
    if (!copy) return [];
    return fromHandoff(JSON.stringify({ playlists: copy.playlists ?? [] }));
}

/** Whether the copy holds at least one network playlist a TV can open. */
export function hasCompatiblePlaylists(copy: Obj | null | undefined): boolean {
    return compatiblePlaylists(copy).length > 0;
}

/** A saved playlist's identity, as Android `Credentials.samePlaylist` / CopyMerge: server, username and link. */
export function playlistKey(p: Obj): string {
    return ["server", "username", "playlistUrl"].map((k) => (typeof p[k] === "string" ? (p[k] as string) : "")).join("\n");
}

/**
 * Joins this TV's openable playlists onto the backup's list without dropping local file playlists a TV did not send —
 * a mixed backup keeps those entries in order.
 */
export function keepMixedPlaylists(local: Obj[], remote: unknown): Obj[] {
    const remoteList = Array.isArray(remote) ? remote.filter((p): p is Obj => !!p && typeof p === "object" && !Array.isArray(p)) : [];
    if (!local.length) return remoteList;
    const byKey = new Map(remoteList.map((p) => [playlistKey(p), p] as const));
    for (const p of local) {
        const key = playlistKey(p);
        const previous = byKey.get(key);
        // Extra guide links are edited on the phone/website; a TV push must not wipe them (tv.md › Watch-first admin).
        const extras = Array.isArray(p.extraGuides)
            ? p.extraGuides
            : previous && Array.isArray(previous.extraGuides)
              ? previous.extraGuides
              : undefined;
        byKey.set(key, extras !== undefined ? { ...p, extraGuides: extras } : p);
    }
    const order = [...new Set([...remoteList.map(playlistKey), ...local.map(playlistKey)])];
    return order.map((k) => byKey.get(k)!);
}

function withExtraGuides(row: Obj, login: PlaylistLogin): Obj {
    return login.extraGuides?.length ? { ...row, extraGuides: [...login.extraGuides] } : row;
}

export function playlistRows(logins: PlaylistLogin[]): Obj[] {
    // Local file playlists stay on this device and never join the account backup (onboarding.md / tv-parity.md).
    return logins.flatMap((l) => {
        if (l.kind === "xtream") {
            return [
                withExtraGuides(
                    { server: l.server, username: l.username, password: l.password, playlistUrl: "", guideUrl: "", name: l.name },
                    l,
                ),
            ];
        }
        if (l.kind === "m3u") {
            return [withExtraGuides({ server: "", username: "", password: "", playlistUrl: l.url, guideUrl: l.guideUrl, name: l.name }, l)];
        }
        if (l.kind === "stalker") {
            return [
                withExtraGuides(
                    {
                        server: l.portal,
                        username: l.mac,
                        password: "",
                        playlistUrl: "stalker:",
                        guideUrl: l.guideUrl,
                        name: l.name,
                    },
                    l,
                ),
            ];
        }
        if (l.kind === "media") {
            return [
                withExtraGuides(
                    {
                        server: l.server,
                        username: l.username,
                        password: l.password,
                        playlistUrl: mediaMarker(l.product),
                        guideUrl: l.guideUrl,
                        name: l.name,
                    },
                    l,
                ),
            ];
        }
        return [];
    });
}

/**
 * Builds this TV's sync-copy fragment for joining: its openable playlists and TV settings, plus any profiles already
 * known from the last pull so a push never wipes them. Phone-only playlist kinds already on the remote stay.
 * Learned intros follow Android's IntroStore map: this device's rows go in, and a still-empty TV keeps the remote's.
 */
export function buildLocalCopy(deps: {
    settings: Partial<TvSettings>;
    playlists: Obj[];
    remoteCopy: Obj | null;
    intros?: Record<string, string>;
    seriesRules?: readonly SeriesRule[];
}): Obj {
    const remoteProfiles = Array.isArray(deps.remoteCopy?.profiles) ? deps.remoteCopy!.profiles : undefined;
    const remoteSettings = asObj(deps.remoteCopy?.settings);
    const settings = mergeSettingsIntoCopy(remoteSettings ?? undefined, deps.settings);
    const out: Obj = {
        version: 2,
        playlists: keepMixedPlaylists(deps.playlists, deps.remoteCopy?.playlists),
        settings,
    };
    if (remoteProfiles) out.profiles = remoteProfiles;
    const localIntros = deps.intros ?? {};
    if (Object.keys(localIntros).length) out.intros = localIntros;
    else if (deps.remoteCopy?.intros !== undefined) out.intros = deps.remoteCopy.intros;
    const localRules = deps.seriesRules ?? [];
    if (localRules.length) out.seriesRules = localRules;
    else if (deps.remoteCopy?.seriesRules !== undefined) out.seriesRules = deps.remoteCopy.seriesRules;
    // Carry through every other top-level field from the remote copy (guideFixes, subtitles, channelEdits,
    // favourites, watchLater, lists, trakt, simkl, accounts, or future Android fields) so a TV push never drops them.
    if (deps.remoteCopy) {
        const owned = new Set(["version", "playlists", "settings", "profiles", "intros", "seriesRules", PARTIAL]);
        for (const [key, value] of Object.entries(deps.remoteCopy)) {
            if (!owned.has(key) && value !== undefined) out[key] = value;
        }
    }
    return out;
}

/** Show-key → encoded intro from a sync copy (or empty when the copy has none yet). */
export function introsFromCopy(copy: Obj | null | undefined): Record<string, string> {
    const raw = asObj(copy?.intros);
    if (!raw) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
        if (typeof value === "string" && value.includes(":")) out[key] = value;
    }
    return out;
}

async function loadBase(store: KeyValueStore): Promise<Obj> {
    try {
        const raw = await store.get(KEYS.base);
        if (!raw) return {};
        const parsed = parseKeepingIds(raw);
        return asObj(parsed) ?? {};
    } catch {
        return {};
    }
}

async function saveBase(store: KeyValueStore, copy: Obj): Promise<void> {
    await store.set(KEYS.base, stringifyKeepingIds(copy));
}

async function markSynced(store: KeyValueStore, fp: string, now: number): Promise<void> {
    await store.set(KEYS.synced, fp);
    await store.set(KEYS.lastSync, String(now));
    await store.remove(KEYS.noticed);
}

/** Clears the last-agreed base when signing out of Tuned (the backup itself stays on the server). */
export async function forgetBackupSync(store: KeyValueStore): Promise<void> {
    await Promise.all(Object.values(KEYS).map((k) => store.remove(k)));
}

export async function lastBackupSyncAt(store: KeyValueStore): Promise<number> {
    const raw = await store.get(KEYS.lastSync);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
}

/**
 * One backup run: takes the other device's copy, sends this one's, or does nothing. Applies joined TV settings. Never
 * overwrites a backup that has playlists with a copy that has none. Never creates the account's first backup with no
 * playlists.
 */
export async function runBackupSync(deps: BackupSyncDeps): Promise<BackupRunResult> {
    const now = deps.now ?? Date.now;
    const log = deps.log;
    const settingsSnap = deps.settings();
    const playlistsSnap = deps.playlists();
    const introsSnap = (await deps.intros?.()) ?? {};
    const seriesSnap = [...((await deps.seriesRules?.()) ?? [])];
    try {
        const found = await deps.account.backupToChange();
        if (found === null) return { ok: false, problem: "offline" };
        if (found === "none") {
            if (!playlistsSnap.length) {
                log?.("Backup", "No playlist on this device yet; waiting to start the backup");
                return {
                    ok: true,
                    step: "nothing",
                    copyText: null,
                    settings: settingsSnap,
                    intros: introsSnap,
                    seriesRules: seriesSnap,
                    refreshAt: 0,
                    legacyStartTab: undefined,
                };
            }
            const local = buildLocalCopy({
                settings: settingsSnap,
                playlists: playlistsSnap,
                remoteCopy: null,
                intros: introsSnap,
                seriesRules: seriesSnap,
            });
            const plain = stringifyKeepingIds(local);
            const fp = await fingerprint(plain, deps.crypto);
            const text = stringifyKeepingIds({ fingerprint: fp, changedAt: now(), copy: local });
            const saved = await deps.account.saveBackup(text, 0);
            if (saved === "conflict") return { ok: false, problem: "conflict" };
            if (saved !== "ok") return { ok: false, problem: "offline" };
            await markSynced(deps.store, fp, now());
            await saveBase(deps.store, local);
            return {
                ok: true,
                step: "push",
                copyText: text,
                settings: settingsSnap,
                intros: introsFromCopy(local),
                seriesRules: seriesRulesFromCopy(local),
                refreshAt: 0,
                legacyStartTab: undefined,
            };
        }

        let parsed: unknown;
        try {
            parsed = parseKeepingIds(found.text);
        } catch {
            return { ok: false, problem: "offline" };
        }
        const envelope = asObj(parsed) ?? {};
        const remoteCopy = syncCopyOf(parsed);
        if (!remoteCopy) return { ok: false, problem: "offline" };

        const local = buildLocalCopy({
            settings: settingsSnap,
            playlists: playlistsSnap,
            remoteCopy,
            intros: introsSnap,
            seriesRules: seriesSnap,
        });
        const localPlain = stringifyKeepingIds(local);
        const localFp = await fingerprint(localPlain, deps.crypto);
        const remotePlain = stringifyKeepingIds(remoteCopy);
        const remoteFp =
            typeof envelope.fingerprint === "string" && envelope.fingerprint
                ? envelope.fingerprint
                : await fingerprint(remotePlain, deps.crypto);
        const remoteChangedAt = typeof envelope.changedAt === "number" ? envelope.changedAt : 0;
        const synced = (await deps.store.get(KEYS.synced)) || null;
        if (localFp !== synced) {
            const noticed = await deps.store.get(KEYS.noticed);
            if (noticed !== localFp) {
                await deps.store.set(KEYS.noticed, localFp);
                await deps.store.set(KEYS.changedAt, String(now()));
            }
        }
        const localChangedAt = Number((await deps.store.get(KEYS.changedAt)) || 0) || 0;
        let step = decide(localFp, synced, remoteFp, remoteChangedAt, localChangedAt);

        // Never overwrite a backup that has playlists with a copy that has none.
        if (step === "push" && !hasCompatiblePlaylists(local) && hasCompatiblePlaylists(remoteCopy)) step = "pull";
        if (step === "push" && localFp !== synced && remoteFp !== synced) {
            // Both sides changed: join rather than replace.
            return joinAndMaybePush(
                deps,
                local,
                remoteCopy,
                found.version,
                envelope,
                localFp,
                remoteFp,
                remoteChangedAt,
                localChangedAt,
                settingsSnap,
                now,
            );
        }

        if (step === "nothing") {
            await markSynced(deps.store, localFp, now());
            await saveBase(deps.store, local);
            const joinedSettings = joinTvSettings(
                settingsSnap,
                tvSettingsFromBackup(remoteCopy.settings),
                deps.changedSince?.() ?? new Set(),
            );
            return {
                ok: true,
                step,
                copyText: found.text,
                settings: joinedSettings,
                intros: introsFromCopy(remoteCopy),
                seriesRules: seriesRulesFromCopy(remoteCopy),
                refreshAt: refreshRequestedAt(remoteCopy.settings),
                legacyStartTab: startTabFromBackup(remoteCopy.settings),
            };
        }

        if (step === "pull") {
            return joinAndMaybePush(
                deps,
                local,
                remoteCopy,
                found.version,
                envelope,
                localFp,
                remoteFp,
                remoteChangedAt,
                localChangedAt,
                settingsSnap,
                now,
            );
        }

        // PUSH: local alone changed.
        const random = deps.random ?? ((b: Uint8Array) => deps.crypto.getRandomValues(b));
        const hex = Array.from(random(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join("");
        const text = stringifyKeepingIds({ fingerprint: `tv-${hex}`, changedAt: now(), copy: local });
        const saved = await deps.account.saveBackup(text, found.version);
        if (saved === "conflict") {
            log?.("Backup", "Another device saved the backup first; the next run joins it");
            return { ok: false, problem: "conflict" };
        }
        if (saved !== "ok") return { ok: false, problem: "offline" };
        await markSynced(deps.store, localFp, now());
        await saveBase(deps.store, local);
        return {
            ok: true,
            step: "push",
            copyText: text,
            settings: settingsSnap,
            intros: introsFromCopy(local),
            seriesRules: seriesRulesFromCopy(local),
            refreshAt: refreshRequestedAt(remoteCopy.settings),
            legacyStartTab: startTabFromBackup(remoteCopy.settings),
        };
    } catch (error) {
        log?.("Backup", `Backup run failed: ${String((error as Error)?.message ?? error)}`);
        return { ok: false, problem: "offline" };
    }
}

async function joinAndMaybePush(
    deps: BackupSyncDeps,
    local: Obj,
    remote: Obj,
    version: number,
    envelope: Obj,
    localFp: string,
    remoteFp: string,
    remoteChangedAt: number,
    localChangedAt: number,
    settingsSnap: Partial<TvSettings>,
    now: () => number,
): Promise<BackupRunResult> {
    const base = await loadBase(deps.store);
    const localChanged = localFp !== (await deps.store.get(KEYS.synced));
    const partial = remote[PARTIAL] === true;
    const agreed = !localChanged || partial || Object.keys(base).length === 0 ? {} : base;
    const remoteWins = !localChanged || remoteChangedAt >= localChangedAt || Object.keys(agreed).length === 0;
    const merged = mergeCopy(agreed as never, local as never, remote as never, remoteWins) as Obj;
    // Keep TV settings from the join, then re-apply keys changed during the run.
    const mergedSettings = joinTvSettings(settingsSnap, tvSettingsFromBackup(merged.settings), deps.changedSince?.() ?? new Set());
    merged.settings = mergeSettingsIntoCopy(asObj(merged.settings) ?? undefined, mergedSettings);

    const mergedPlain = stringifyKeepingIds(merged);
    const mergedFp = await fingerprint(mergedPlain, deps.crypto);
    const needsPush = localChanged && !sameCopy(merged as never, remote as never);

    let copyText: string | null = null;
    if (needsPush) {
        const random = deps.random ?? ((b: Uint8Array) => deps.crypto.getRandomValues(b));
        const hex = Array.from(random(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join("");
        const text = stringifyKeepingIds({
            ...("fingerprint" in envelope || "changedAt" in envelope ? { fingerprint: `tv-${hex}`, changedAt: now() } : {}),
            fingerprint: `tv-${hex}`,
            changedAt: now(),
            copy: merged,
        });
        const saved = await deps.account.saveBackup(text, version);
        if (saved === "conflict") return { ok: false, problem: "conflict" };
        if (saved !== "ok") return { ok: false, problem: "offline" };
        copyText = text;
    } else {
        copyText =
            typeof envelope.fingerprint === "string"
                ? stringifyKeepingIds({ fingerprint: envelope.fingerprint, changedAt: remoteChangedAt, copy: merged })
                : stringifyKeepingIds({ copy: merged });
    }

    await markSynced(deps.store, needsPush ? mergedFp : remoteFp, now());
    await saveBase(deps.store, merged);
    return {
        ok: true,
        step: needsPush ? "push" : "pull",
        copyText,
        settings: mergedSettings,
        intros: introsFromCopy(merged),
        seriesRules: seriesRulesFromCopy(merged),
        refreshAt: refreshRequestedAt(merged.settings),
        legacyStartTab: startTabFromBackup(merged.settings),
    };
}

/**
 * Welcome-screen restore: takes the backup as it is, never sending this fresh device's empty copy over it. Returns the
 * openable playlists and TV settings, or why it didn't restore.
 */
export async function restoreFromBackup(deps: Pick<BackupSyncDeps, "account" | "store" | "crypto" | "log" | "now">): Promise<
    | {
          readonly ok: true;
          readonly playlists: PlaylistLogin[];
          readonly settings: Partial<TvSettings>;
          readonly legacyStartTab?: StartTab;
          readonly intros: Record<string, string>;
          readonly seriesRules: readonly SeriesRule[];
          readonly copyText: string;
          readonly refreshAt: number;
      }
    | { readonly ok: false; readonly problem: "nothing saved" | "no playlist" | "offline" }
> {
    const found = await deps.account.backupToChange();
    if (found === null) return { ok: false, problem: "offline" };
    if (found === "none") return { ok: false, problem: "nothing saved" };
    let parsed: unknown;
    try {
        parsed = parseKeepingIds(found.text);
    } catch {
        return { ok: false, problem: "nothing saved" };
    }
    const copy = syncCopyOf(parsed);
    if (!copy) return { ok: false, problem: "nothing saved" };
    const playlists = compatiblePlaylists(copy);
    if (!playlists.length) return { ok: false, problem: "no playlist" };
    const plain = stringifyKeepingIds(copy);
    const fp = await fingerprint(plain, deps.crypto);
    const now = (deps.now ?? Date.now)();
    await markSynced(deps.store, fp, now);
    await saveBase(deps.store, copy);
    return {
        ok: true,
        playlists,
        settings: tvSettingsFromBackup(copy.settings),
        legacyStartTab: startTabFromBackup(copy.settings),
        intros: introsFromCopy(copy),
        seriesRules: seriesRulesFromCopy(copy),
        copyText: found.text,
        refreshAt: refreshRequestedAt(copy.settings),
    };
}

/** Re-exports used by apps that wire the sync UI. */
export { backupVersion, decide, fingerprint, encodeTvSettings, tvSettingsFromBackup, joinTvSettings };
