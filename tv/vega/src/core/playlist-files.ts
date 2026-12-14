// Local M3U copies on the stick: thin adapter over `@tuned/shared/file-playlist` using Vega's `tuned:` key prefix.
import {
    BadPlaylistFile,
    readPlaylistFile as sharedRead,
    removePlaylistFile as sharedRemove,
    storePlaylistFile as sharedStore,
} from "@tuned/shared/file-playlist";
import type { KeyValueStore } from "@tuned/shared/platform";
import type { Store } from "./storage";
import { PREFIX } from "./storage";

export { BadPlaylistFile };

export const playlistFileKey = (id: string) => `${PREFIX}playlist-file:${id}`;

const asKv = (store: Store): KeyValueStore => ({
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
    remove: (k) => store.remove([k]),
});

/** Validates and stores a copy; returns the storage id used in the file login. */
export function storePlaylistFile(store: Store, text: string): Promise<string> {
    return sharedStore(asKv(store), text, playlistFileKey);
}

export function readPlaylistFile(store: Store, id: string): Promise<string> {
    return sharedRead(asKv(store), id, playlistFileKey);
}

export function removePlaylistFile(store: Store, id: string): Promise<void> {
    return sharedRemove(asKv(store), id, playlistFileKey);
}
