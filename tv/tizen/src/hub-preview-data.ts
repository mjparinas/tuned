// Pure Smart Hub Personal Preview JSON helpers (no Tizen APIs). Used by hub-preview.ts and its tests.
import type { Item } from "@tuned/shared";

export const HUB_FALLBACK_ART = "https://www.tunedplayer.com/apple-touch-icon.png";
export const HUB_MAX_TILES = 20;

export type HubTile = {
    readonly title: string;
    readonly subtitle?: string;
    readonly image_url: string;
    readonly image_ratio: "16by9" | "2by3" | "1by1";
    readonly action_data: string;
    readonly is_playable: boolean;
};

export type HubPreview = {
    readonly sections: ReadonlyArray<{
        readonly title: string;
        readonly tiles: readonly HubTile[];
    }>;
};

export type HubAction = {
    readonly id: string;
    readonly kind: "live" | "movie" | "series";
};

/** Builds the Smart Hub JSON from Continue watching and favourite live channels. */
export function buildHubPreview(args: {
    readonly continueWatching: readonly Item[];
    readonly favourites: readonly Item[];
    readonly continueTitle: string;
    readonly favouritesTitle: string;
}): HubPreview {
    const sections: HubPreview["sections"][number][] = [];
    const continueTiles = args.continueWatching
        .slice(0, HUB_MAX_TILES)
        .map((item) => tileFor(item, item.kind === "series" ? "series" : "movie"));
    if (continueTiles.length) sections.push({ title: args.continueTitle, tiles: continueTiles });
    const favTiles = args.favourites.slice(0, HUB_MAX_TILES).map((item) => tileFor(item, "live"));
    if (favTiles.length) sections.push({ title: args.favouritesTitle, tiles: favTiles });
    return { sections };
}

function tileFor(item: Item, kind: HubAction["kind"]): HubTile {
    const title = item.kind === "series" ? (item.showName ?? item.name) : item.name;
    return {
        title,
        subtitle: item.kind === "series" && item.showName ? item.name : undefined,
        image_url: item.logo || HUB_FALLBACK_ART,
        image_ratio: kind === "live" ? "16by9" : "2by3",
        action_data: JSON.stringify({ id: item.id, kind } satisfies HubAction),
        is_playable: true,
    };
}

/** Parses Samsung's PAYLOAD app-control value into a HubAction. */
export function parseHubPayload(raw: unknown): HubAction | null {
    try {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        const values = (parsed as { values?: string })?.values;
        const decoded = typeof values === "string" ? JSON.parse(decodeURIComponent(values)) : parsed;
        const id = (decoded as HubAction)?.id;
        const kind = (decoded as HubAction)?.kind;
        if (typeof id !== "string" || !id) return null;
        if (kind !== "live" && kind !== "movie" && kind !== "series") return null;
        return { id, kind };
    } catch {
        return null;
    }
}
