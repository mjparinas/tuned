// Local M3U copies on the Samsung TV: validated text kept under a stable kv key so refreshes never need the USB path
// the person picked (onboarding.md › Files are copied into the app). Cleared with the playlist or on sign-out.
import { looksLikeM3u, newPlaylistFileId } from "@tuned/shared";
import type { KeyValueStore } from "@tuned/shared";
import { kv } from "./db.ts";

const key = (id: string) => `playlist.file.${id}`;

export class BadPlaylistFile extends Error {
    constructor() {
        super("bad playlist file");
        this.name = "BadPlaylistFile";
    }
}

/** Validates the text and stores a copy; returns the storage id used in the file login. */
export async function storePlaylistFile(text: string, store: KeyValueStore = kv): Promise<string> {
    if (!looksLikeM3u(text)) throw new BadPlaylistFile();
    const id = newPlaylistFileId();
    await store.set(key(id), text);
    return id;
}

export async function readPlaylistFile(id: string, store: KeyValueStore = kv): Promise<string> {
    const text = await store.get(key(id));
    if (!text) throw new Error("The playlist file is missing from this TV");
    return text;
}

export async function removePlaylistFile(id: string, store: KeyValueStore = kv): Promise<void> {
    await store.remove(key(id));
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
