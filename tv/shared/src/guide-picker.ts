// Remap-picker helpers for guide fixes. Kept out of guide-apply.ts so the TV first-paint chunk does not carry them.
import { isFixed } from "./guide-apply.ts";

/** Guide-channel rows for the remap picker: from XMLTV channel tags and/or live items. */
export interface GuideChannelChoice {
    readonly id: string;
    readonly name: string;
}

/** Search guide channel choices the way Android's GuideFixDialog does (name or id contains the query). */
export function searchGuideChannels(choices: readonly GuideChannelChoice[], query: string, limit = 40): GuideChannelChoice[] {
    const q = query.trim().toLowerCase();
    if (!q) return choices.slice(0, limit);
    const out: GuideChannelChoice[] = [];
    for (const c of choices) {
        if (c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)) {
            out.push(c);
            if (out.length >= limit) break;
        }
    }
    return out;
}

/** Builds remap choices from live items and any raw guide ids already on the device. */
export function guideChannelChoices(
    live: readonly { readonly name: string; readonly tvgId: string | null | undefined }[],
    guideIds: Iterable<string> = [],
): GuideChannelChoice[] {
    const byId = new Map<string, string>();
    for (const item of live) {
        const id = item.tvgId?.trim();
        if (!id || isFixed(id)) continue;
        if (!byId.has(id)) byId.set(id, item.name);
    }
    for (const id of guideIds) {
        const trimmed = id.trim();
        if (!trimmed || isFixed(trimmed) || byId.has(trimmed)) continue;
        byId.set(trimmed, trimmed);
    }
    return [...byId.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
