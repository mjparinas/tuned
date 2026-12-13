// Channel lock padlock: kept apart from Live TV so Search, the guide and the mini guide can show it without pulling
// the Live TV list into the first-paint chunk (scripts/check-build.mjs).
import type { Item } from "@tuned/shared";
import { lockMark } from "../app.ts";
import { t } from "../strings.ts";

/** A locked channel's state in words, for a screen reader; "" when it isn't locked. */
export function lockWords(item: Item): string {
    const mark = lockMark(item);
    return mark === "none" ? "" : mark === "locked" ? t.lockLocked : t.lockOpen;
}

/** The padlock beside a locked channel, shut or open while the PIN has opened the locks. */
export function LockBadge(props: { item: Item }) {
    const mark = lockMark(props.item);
    if (mark === "none") return null;
    return (
        <span class="lock" aria-label={lockWords(props.item)}>
            {mark === "locked" ? "🔒" : "🔓"}
        </span>
    );
}
