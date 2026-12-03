// A catalogue row and its stable id hash, with no tuned-core import so Vega's typecheck can use them
// (mediaserver, favourites keys, and anything else that must not pull playlist/core).

export type Kind = "live" | "movie" | "series";

export interface Item {
    /** Stable across refreshes: the section and a hash of the link, so favourites and positions survive. */
    readonly id: string;
    readonly kind: Kind;
    readonly name: string;
    readonly url: string;
    readonly group: string;
    readonly tvgId: string | null;
    readonly logo: string | null;
    readonly region: string | null;
    readonly adult: boolean;
    readonly showName: string | null;
    readonly season: number;
    readonly episode: number;
    readonly order: number;
    readonly added: number;
    readonly year: number | null;
    readonly rating: number | null;
    readonly catchUpDays: number;
    /** How the channel's recordings are reached (`guide.ts` `decodeCatchUp`): "xc" for an Xtream server, or a playlist's own. */
    readonly catchUp: string | null;
    /** Live channels are numbered from 1 in playlist order, as on Android (Settings › Channel numbers). */
    readonly number: number;
    /** Android's id for the same stream (`StableId`, decimal text), which the account's backup keeps favourites by. */
    readonly androidId: string;
}

/** FNV-1a, 52 bits: short, fast and stable, so an id never carries the link (and its login) itself. */
export function hashText(text: string): string {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
        h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
    }
    return (h1.toString(36) + h2.toString(36)).slice(0, 12);
}
