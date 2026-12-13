// Free reorder of every category chip on Live TV, Movies and Shows — matching Android's `core/OrderedGroups`
// (docs/decisions/playlist.md). Pinned groups still sit first; this order applies to the rest. New groups after a
// refresh append in provider order. Kept as `g:<kind>:<group>` keys. `@tuned/shared/ordered-groups`.

import { groupKey, isPinned, orderPinned, type KindCode } from "./pinned-groups.ts";

export function decodeOrdered(stored: string): string[] {
    return stored.split("\n").filter((k) => k.length > 0);
}

export function encodeOrdered(keys: readonly string[]): string {
    return keys.join("\n");
}

/** Keys for `kind` only, in stored order. */
export function ofKind(stored: string, kind: KindCode | number): string[] {
    const prefix = groupKey(kind, "");
    return decodeOrdered(stored).filter((k) => k.startsWith(prefix));
}

/**
 * Replaces `kind`'s keys with `groupNames` in that order, leaving other tabs alone. Empty names are dropped;
 * duplicates keep the first.
 */
export function replaceKind(stored: string, kind: KindCode | number, groupNames: readonly string[]): string {
    const prefix = groupKey(kind, "");
    const others = decodeOrdered(stored).filter((k) => !k.startsWith(prefix));
    const seen = new Set<string>();
    const next: string[] = [];
    for (const raw of groupNames) {
        const name = raw.trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        next.push(groupKey(kind, name));
    }
    return encodeOrdered([...others, ...next]);
}

/**
 * `groups` in custom order for `kind`; names not in the store keep their relative order at the end.
 */
export function orderGroups<T>(groups: readonly T[], stored: string, kind: KindCode | number, name: (item: T) => string): T[] {
    const keys = ofKind(stored, kind);
    if (!keys.length) return [...groups];
    const rank = new Map(keys.map((key, i) => [key, i]));
    return [...groups]
        .map((g, index) => ({ g, index }))
        .sort((a, b) => {
            const ra = rank.get(groupKey(kind, name(a.g))) ?? Number.MAX_SAFE_INTEGER;
            const rb = rank.get(groupKey(kind, name(b.g))) ?? Number.MAX_SAFE_INTEGER;
            return ra !== rb ? ra - rb : a.index - b.index;
        })
        .map((x) => x.g);
}

/** Pinned groups first (pin order), then the rest in custom order. What the chip row shows. */
export function orderWithPins<T>(
    groups: readonly T[],
    orderedStored: string,
    pinnedStored: string,
    kind: KindCode | number,
    name: (item: T) => string,
): T[] {
    return orderPinned(orderGroups(groups, orderedStored, kind, name), pinnedStored, kind, name);
}

/**
 * Moves an unpinned group at `from` by `by` among the displayed list. Pinned rows stay first; only the unpinned block
 * is rewritten into `orderedStored`.
 */
export function moveUnpinned(
    orderedStored: string,
    pinnedStored: string,
    kind: KindCode | number,
    displayedNames: readonly string[],
    from: number,
    by: number,
): string {
    const names = [...displayedNames];
    const to = from + by;
    if (from < 0 || from >= names.length || to < 0 || to >= names.length) return orderedStored;
    if (isPinned(pinnedStored, kind, names[from]!) || isPinned(pinnedStored, kind, names[to]!)) return orderedStored;
    const [moved] = names.splice(from, 1);
    if (moved === undefined) return orderedStored;
    names.splice(to, 0, moved);
    const unpinned = names.filter((n) => !isPinned(pinnedStored, kind, n));
    return replaceKind(orderedStored, kind, unpinned);
}
