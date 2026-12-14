// Pure Live TV filtering for channel health (dead channels + empty event slots). Kept apart from the scan runner so
// `app.ts` can use it without pulling `@tuned/shared/channel-scan` into the first-paint chunk (Chromium 69 size budget).
import type { Item } from "@tuned/shared";
import { radioChannel, sportyChannel } from "@tuned/shared/events";
import { searchText } from "@tuned/shared/search";
import { store } from "./state.ts";

/** Same rule as `@tuned/shared/channel-scan` `isPlaceholder` / Android Placeholders — inlined so the scan module stays lazy. */
function isPlaceholder(name: string): boolean {
    const text = ` ${searchText(name)}`;
    return text.includes(" no event") || text.includes(" no live event");
}

/** Item ids hidden by scans (or play failure) while Hide channels that keep failing is on. */
export const deadIds = store<Set<string>>(new Set());

export function filterHealth(items: readonly Item[], dead: ReadonlySet<string>, hidePlaceholders: boolean): Item[] {
    return items.filter((item) => {
        if (item.kind !== "live") return true;
        if (hidePlaceholders && isPlaceholder(item.name)) return false;
        if (dead.has(item.id) && !sportyChannel(item.name, item.group) && !radioChannel(item.name, item.group)) return false;
        return true;
    });
}
