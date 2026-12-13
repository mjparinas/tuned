// Play sources for a film: quality copies in the open playlist, then the same title on other on-device catalogues
// (docs/decisions/playlist.md › Unified library). Never opens a stream.
import type { Item } from "@tuned/shared";
import { playlistName } from "@tuned/shared";
import { localFilmSources, mergeFilmSources, otherPlaylistFilmSources, type LibrarySource } from "@tuned/shared/library-copies";
import { currentId, kindItems, playlists, type SavedPlaylist } from "./app.ts";
import { readKind } from "./db.ts";
import { log } from "./log.ts";

export type { LibrarySource };

const nameOf = (i: Item) => i.name;
const yearOf = (i: Item) => i.year;
const orderOf = (i: Item) => i.order;
const idOf = (i: Item) => i.id;

/** Every playable copy of `item`, active playlist first, then other signed-in playlists that already have a catalogue. */
export async function filmSources(item: Item): Promise<LibrarySource[]> {
    const movies = await kindItems("movie");
    const active = playlists.get().find((p) => p.id === currentId.get());
    const label = active ? playlistName(active.login) : "";
    const local = localFilmSources(item, movies, nameOf, yearOf, orderOf, idOf, label);
    const others: LibrarySource[] = [];
    for (const p of playlists.get()) {
        if (p.id === active?.id || p.gen <= 0) continue;
        try {
            const rows = await readKind(p.id, p.gen, "movie");
            others.push(...otherPlaylistFilmSources(item, rows, nameOf, yearOf, idOf, p.id, playlistName(p.login)));
        } catch (e) {
            log("LibrarySources", `Couldn't look up other playlist: ${String((e as Error)?.message ?? e)}`);
        }
    }
    return mergeFilmSources(local, others);
}

export function playlistOf(id: string): SavedPlaylist | undefined {
    return playlists.get().find((p) => p.id === id);
}
