// Channels and Live TV groups locked behind the parental PIN (Melvin, 2026-12-05; docs/decisions/profiles.md), as
// Android's `core/Locks`: one synced set (`locks` in the account's settings) of `c:<Android stable id>` keys for
// channels and `g:0:<group>` keys for Live TV groups, the form hidden groups use. The id stays text, so a 64-bit id
// is never a JavaScript number. A locked channel stays in the lists with a padlock; opening it takes the PIN, which
// opens every lock until the app closes or the profile switches (`LockSession`, in memory only). A kids profile never
// opens one. Adult categories keep their own rule; a lock is in addition. `@tuned/shared/locks`.
import { KIND, groupKey } from "./pinned-groups.ts";

const CHANNEL = "c:";
const CHANNEL_KEY = /^c:-?\d+$/;
const LIVE_GROUP = groupKey(KIND.live, "");

/** `c:-6917529027641081857` for the channel Android knows by that id (`Item.androidId`). */
export const channelLockKey = (androidId: string): string => `${CHANNEL}${androidId}`;

/** `g:0:UK Sports` for Live TV's "UK Sports" group. */
export const groupLockKey = (group: string): string => groupKey(KIND.live, group);

export const isLockKey = (key: string): boolean => CHANNEL_KEY.test(key) || (key.startsWith(LIVE_GROUP) && key.length > LIVE_GROUP.length);

/** The account's `locks` set as the backup holds it, with anything that isn't a lock key left out. */
export function locksFromWire(raw: unknown): string[] | undefined {
    return Array.isArray(raw) ? raw.map(String).filter(isLockKey) : undefined;
}

/** What a lock is checked against: the channel's Android id (none for a channel the playlist no longer has) and its group's name. */
export interface Lockable {
    readonly androidId: string | null | undefined;
    readonly group: string;
}

/** Whether a live channel is locked, by itself or through its group. */
export function isLocked(locks: ReadonlySet<string>, channel: Lockable): boolean {
    if (!locks.size) return false;
    return (!!channel.androidId && locks.has(channelLockKey(channel.androidId))) || locks.has(groupLockKey(channel.group));
}

/** Whether a locked channel is refused right now: until the PIN opens the locks, and always on a kids profile. */
export const blocks = (locked: boolean, open: boolean, kids: boolean): boolean => locked && (!open || kids);

export function setChannelLock(locks: readonly string[], androidId: string, locked: boolean): string[] {
    return setKey(locks, channelLockKey(androidId), locked);
}

export function setGroupLock(locks: readonly string[], group: string, locked: boolean): string[] {
    return setKey(locks, groupLockKey(group), locked);
}

function setKey(locks: readonly string[], key: string, locked: boolean): string[] {
    const rest = locks.filter((k) => k !== key);
    return locked ? [...rest, key] : rest;
}

export const isChannelLocked = (locks: ReadonlySet<string>, androidId: string | null | undefined): boolean =>
    !!androidId && locks.has(channelLockKey(androidId));

export const isGroupLocked = (locks: ReadonlySet<string>, group: string): boolean => locks.has(groupLockKey(group));

/**
 * Channel up and down: the next item from `from`, `by` at a time and wrapping round, that isn't refused. Null when
 * every other one is, so the player stays where it is.
 */
export function stepPast<T>(list: readonly T[], from: number, by: 1 | -1, refused: (item: T) => boolean): T | null {
    const n = list.length;
    for (let i = 1; i < n; i++) {
        const item = list[(((from + by * i) % n) + n) % n]!;
        if (!refused(item)) return item;
    }
    return null;
}

/**
 * The unlock: the PIN opens every lock until the app closes, the profile switches, or `relock`. Kept in memory only,
 * never stored, so a TV that restarts starts locked.
 */
export class LockSession {
    private opened = false;
    private readonly listeners = new Set<() => void>();

    get open(): boolean {
        return this.opened;
    }

    unlock(): void {
        this.set(true);
    }

    relock(): void {
        this.set(false);
    }

    /** Tells `fn` whenever the locks open or shut; returns how to stop. */
    subscribe(fn: () => void): () => void {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    private set(open: boolean): void {
        if (this.opened === open) return;
        this.opened = open;
        for (const fn of this.listeners) fn();
    }
}
