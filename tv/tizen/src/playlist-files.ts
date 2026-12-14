// Local M3U copies on the Samsung TV: thin adapter over `@tuned/shared/file-playlist` plus browser FileReader.
import {
    BadPlaylistFile,
    readPlaylistFile as sharedRead,
    removePlaylistFile as sharedRemove,
    storePlaylistFile as sharedStore,
} from "@tuned/shared/file-playlist";
import type { KeyValueStore } from "@tuned/shared/platform";
import { kv } from "./db.ts";

export { BadPlaylistFile };

/** Validates the text and stores a copy; returns the storage id used in the file login. */
export function storePlaylistFile(text: string, store: KeyValueStore = kv): Promise<string> {
    return sharedStore(store, text);
}

export function readPlaylistFile(id: string, store: KeyValueStore = kv): Promise<string> {
    return sharedRead(store, id);
}

export function removePlaylistFile(id: string, store: KeyValueStore = kv): Promise<void> {
    return sharedRemove(store, id);
}

/** Reads a browser/`<input type="file">` pick as text (UTF-8). */
export function readPickedFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the file"));
        reader.readAsText(file);
    });
}
