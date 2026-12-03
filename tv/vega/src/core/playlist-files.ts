// Local M3U copies on the stick: validated text under tuned:playlist-file:<id>, so refreshes never need a vanished
// path. Vega's app sandbox has no system file picker and no USB browse (docs/decisions/tv-parity.md); the form pastes
// the playlist text (or a sandbox path when Kepler's file system can read it), then Tuned keeps the copy.
import { looksLikeM3u, newPlaylistFileId } from "@tuned/shared/file-playlist";
import type { Store } from "./storage";
import { PREFIX } from "./storage";

export const playlistFileKey = (id: string) => `${PREFIX}playlist-file:${id}`;

export class BadPlaylistFile extends Error {
    constructor() {
        super("bad playlist file");
        this.name = "BadPlaylistFile";
    }
}

/** Validates and stores a copy; returns the storage id used in the file login. */
export async function storePlaylistFile(store: Store, text: string): Promise<string> {
    if (!looksLikeM3u(text)) throw new BadPlaylistFile();
    const id = newPlaylistFileId();
    await store.set(playlistFileKey(id), text);
    return id;
}

export async function readPlaylistFile(store: Store, id: string): Promise<string> {
    const text = await store.get(playlistFileKey(id));
    if (!text) throw new Error("The playlist file is missing from this TV");
    return text;
}

export async function removePlaylistFile(store: Store, id: string): Promise<void> {
    await store.remove([playlistFileKey(id)]);
}
