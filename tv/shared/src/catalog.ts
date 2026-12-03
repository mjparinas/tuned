// What a playlist holds once it's read: channels, movies and shows as plain objects a TV app can keep (IndexedDB on
// Tizen), built from tv/core's entries so sorting, regions and links match Android's.
import type { Entry } from "./core.ts";
import { hashText, type Item, type Kind } from "./item.ts";

export type { Item, Kind };
export { hashText };

export function toItem(entry: Entry, number = 0, extra: Partial<Pick<Item, "catchUpDays" | "catchUp">> = {}): Item {
    const kind: Kind = entry.kind === "movie" || entry.kind === "series" ? entry.kind : "live";
    return {
        id: `${kind[0]}${hashText(entry.url)}`,
        kind,
        name: entry.name,
        url: entry.url,
        group: entry.group,
        tvgId: entry.tvgId ?? null,
        logo: entry.logo ?? null,
        region: entry.region ?? null,
        adult: entry.adult,
        showName: entry.showName ?? null,
        season: entry.season,
        episode: entry.episode,
        order: entry.order,
        added: entry.added,
        year: entry.year ?? null,
        rating: entry.rating ?? null,
        catchUpDays: extra.catchUpDays ?? entry.catchUpDays,
        catchUp: extra.catchUp !== undefined ? extra.catchUp : (entry.catchUp ?? null),
        number,
        androidId: entry.stableId,
    };
}

/** Numbers live channels 1 up as they arrive, across batches. */
export class ChannelNumbers {
    private next = 1;

    number(entry: Entry): number {
        return entry.kind === "live" ? this.next++ : 0;
    }
}
