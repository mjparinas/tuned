// Local M3U playlist files on a TV: validate like Android's AddPlaylistViewModel.copyIn, keep a stable copy under a
// storage id so refreshes never need the USB stick or picker path (onboarding.md › Files are copied into the app).
import type { KeyValueStore } from "./platform.ts";

/** Bytes of the head Android peeks before deciding the file looks like an M3U. */
export const M3U_PEEK = 4096;

/** True when the text starts like an M3U playlist (`#EXTM3U` or `#EXTINF`), as Android refuses anything else. */
export function looksLikeM3u(text: string): boolean {
    const head = text.slice(0, M3U_PEEK);
    return head.includes("#EXTM3U") || head.includes("#EXTINF");
}

/** A fresh id for the stored copy (`playlists/<id>.m3u` on Android; a kv key on the TVs). */
export function newPlaylistFileId(): string {
    const crypto = (globalThis as unknown as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
    if (typeof crypto?.getRandomValues === "function") {
        return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b: number) => b.toString(16).padStart(2, "0")).join("");
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The guide link named on an `#EXTM3U` line (`x-tvg-url`, `url-tvg` or `tvg-url`), matching Android's
 * `PlaylistLink.headerGuide`: the first http(s) entry when several are comma-separated.
 */
export function headerGuide(line: string): string {
    const trimmed = line.trim();
    if (!trimmed.toUpperCase().startsWith("#EXTM3U")) return "";
    const match = /(x-tvg-url|url-tvg|tvg-url)=["']([^"']+)["']/i.exec(trimmed);
    if (!match) return "";
    for (const part of match[2].split(",")) {
        const url = part.trim();
        if (/^https?:\/\//i.test(url)) return url;
    }
    return "";
}

/** A basename for the optional playlist name when the person leaves Name blank. */
export function fileBaseName(name: string): string {
    const base = name
        .replace(/^.*[/\\]/, "")
        .replace(/\.(m3u8?|txt)$/i, "")
        .trim();
    return base || "Playlist";
}

export class BadPlaylistFile extends Error {
    constructor() {
        super("bad playlist file");
        this.name = "BadPlaylistFile";
    }
}

export const defaultPlaylistFileKey = (id: string) => `playlist.file.${id}`;

/** Validates the text and stores a copy; returns the storage id used in the file login. */
export async function storePlaylistFile(
    store: KeyValueStore,
    text: string,
    keyOf: (id: string) => string = defaultPlaylistFileKey,
): Promise<string> {
    if (!looksLikeM3u(text)) throw new BadPlaylistFile();
    const id = newPlaylistFileId();
    await store.set(keyOf(id), text);
    return id;
}

export async function readPlaylistFile(
    store: KeyValueStore,
    id: string,
    keyOf: (id: string) => string = defaultPlaylistFileKey,
): Promise<string> {
    const text = await store.get(keyOf(id));
    if (!text) throw new Error("The playlist file is missing from this TV");
    return text;
}

export async function removePlaylistFile(
    store: KeyValueStore,
    id: string,
    keyOf: (id: string) => string = defaultPlaylistFileKey,
): Promise<void> {
    await store.remove(keyOf(id));
}
