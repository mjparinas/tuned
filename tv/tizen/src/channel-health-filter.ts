// Pure Live TV filtering for channel health (dead channels + empty event slots). Kept apart from the scan runner so
// `app.ts` can use it without a circular import.
import type { Item } from "@tuned/shared";
import { isPlaceholder } from "@tuned/shared/channel-scan";
import { sportyChannel } from "@tuned/shared/events";
import { store } from "./state.ts";

/** Item ids hidden by scans (or play failure) while Hide channels that keep failing is on. */
export const deadIds = store<Set<string>>(new Set());

export function filterHealth(items: readonly Item[], dead: ReadonlySet<string>, hidePlaceholders: boolean): Item[] {
    return items.filter((item) => {
        if (item.kind !== "live") return true;
        if (hidePlaceholders && isPlaceholder(item.name)) return false;
        if (dead.has(item.id) && !sportyChannel(item.name, item.group)) return false;
        return true;
    });
}
