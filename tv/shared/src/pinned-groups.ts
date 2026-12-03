// Groups pinned to the front of a tab's chip row, and the keys for hidden groups — matching Android's
// `core/PinnedGroups` and `core/HiddenGroups` (docs/decisions/playlist.md). Kept as `g:<kind>:<group>` keys so Live TV,
// Movies and Shows can each pin or hide a group of the same name. `@tuned/shared/pinned-groups`.

/** Android `ContentKind` codes: Live TV, Movies, Shows. */
export const KIND = { live: 0, movie: 1, series: 2 } as const;
export type KindCode = (typeof KIND)[keyof typeof KIND];

const PREFIX = "g:";

/** `g:0:UK Sports` for Live TV's "UK Sports" group. */
export function groupKey(kind: KindCode | number, group: string): string {
    return `${PREFIX}${kind}:${group}`;
}

export function isGroupKey(key: string): boolean {
    return key.startsWith(PREFIX);
}

/** At most five pins per tab; pinning a sixth lets go of that tab's oldest. */
export const PINNED_MAX = 5;

export function decodePins(stored: string): string[] {
    return stored.split("\n").filter((k) => k.length > 0);
}

export function encodePins(keys: readonly string[]): string {
    return keys.join("\n");
}

export function isPinned(stored: string, kind: KindCode | number, group: string): boolean {
    return decodePins(stored).includes(groupKey(kind, group));
}

/** Pins `group` to the end of `kind`'s pins, or unpins it if it already is. Returns the new stored value. */
export function togglePin(stored: string, kind: KindCode | number, group: string): string {
    const key = groupKey(kind, group);
    const keys = decodePins(stored);
    if (keys.includes(key)) return encodePins(keys.filter((k) => k !== key));
    const kindPrefix = groupKey(kind, "");
    const sameKind = keys.filter((k) => k.startsWith(kindPrefix));
    const dropped = sameKind.length >= PINNED_MAX ? new Set(sameKind.slice(0, sameKind.length - PINNED_MAX + 1)) : new Set<string>();
    return encodePins([...keys.filter((k) => !dropped.has(k)), key]);
}

/** `groups` with `kind`'s pinned ones first, in pin order, then the rest as they were. */
export function orderPinned<T>(groups: readonly T[], stored: string, kind: KindCode | number, name: (item: T) => string): T[] {
    const pins = decodePins(stored);
    if (!pins.length) return [...groups];
    const rank = new Map(pins.map((key, i) => [key, i]));
    const pinned: T[] = [];
    const rest: T[] = [];
    for (const g of groups) {
        if (rank.has(groupKey(kind, name(g)))) pinned.push(g);
        else rest.push(g);
    }
    pinned.sort((a, b) => (rank.get(groupKey(kind, name(a))) ?? 0) - (rank.get(groupKey(kind, name(b))) ?? 0));
    return [...pinned, ...rest];
}

/** Drops provider groups whose key is in `hidden` (the account's `hidden_groups` set). */
export function withoutHiddenGroups<T>(
    groups: readonly T[],
    kind: KindCode | number,
    hidden: ReadonlySet<string> | readonly string[],
    name: (item: T) => string,
): T[] {
    const set = hidden instanceof Set ? hidden : new Set(hidden);
    if (!set.size) return [...groups];
    return groups.filter((g) => !set.has(groupKey(kind, name(g))));
}

/** Adds a group to the hidden set. */
export function hideGroup(hidden: readonly string[], kind: KindCode | number, group: string): string[] {
    const key = groupKey(kind, group);
    return hidden.includes(key) ? [...hidden] : [...hidden, key];
}

/** Removes a group from the hidden set. */
export function unhideGroup(hidden: readonly string[], kind: KindCode | number, group: string): string[] {
    const key = groupKey(kind, group);
    return hidden.filter((k) => k !== key);
}
