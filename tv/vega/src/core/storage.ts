// What the stick keeps, over an async string store (on the stick, Amazon's AsyncStorage in the app's private /data;
// in tests, a Map). Every key starts with "tuned:", so signing out clears all of it at once (AGENTS.md: a new store of
// data must be cleared on sign-out). The lineup is split into chunks so no single value gets large. Each saved playlist
// keeps its own catalogue under its id (the first playlist's id is "current", so older sticks keep reading the keys
// they already had); switching paints from that copy at once (docs/decisions/tv-parity.md).
import { copiesToDrop, copiesToKeep } from "@tuned/shared/playlist-switch";
import type { Episode, Library, Lineup, Login, Title } from "./models";

export interface Store {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(keys: string[]): Promise<void>;
    keys(): Promise<string[]>;
}

export const PREFIX = "tuned:";
const CHUNK = 2000;
/** First playlist id: its catalogue stays on the unscoped keys sticks already had. */
export const FIRST_PLAYLIST = "current";

export const KEYS = {
    login: `${PREFIX}login`,
    lineupHead: (id: string) => (id === FIRST_PLAYLIST ? `${PREFIX}lineup` : `${PREFIX}lineup.${id}`),
    lineupChunk: (id: string, i: number) => (id === FIRST_PLAYLIST ? `${PREFIX}lineup:${i}` : `${PREFIX}lineup.${id}:${i}`),
    lastChannel: (id: string) => (id === FIRST_PLAYLIST ? `${PREFIX}lastChannel` : `${PREFIX}lastChannel.${id}`),
    libraryHead: (id: string) => (id === FIRST_PLAYLIST ? `${PREFIX}library` : `${PREFIX}library.${id}`),
    libraryChunk: (id: string, part: "m" | "s", i: number) =>
        id === FIRST_PLAYLIST ? `${PREFIX}library:${part}:${i}` : `${PREFIX}library.${id}:${part}:${i}`,
    /** One show's M3U episodes, read when that show is opened. */
    deferred: (id: string, showId: string) =>
        id === FIRST_PLAYLIST ? `${PREFIX}deferred:${encodeURIComponent(showId)}` : `${PREFIX}deferred.${id}:${encodeURIComponent(showId)}`,
    deferredPrefix: (id: string) => (id === FIRST_PLAYLIST ? `${PREFIX}deferred:` : `${PREFIX}deferred.${id}:`),
    positions: `${PREFIX}positions`,
    /** Every playlist on the stick, and which one is open (`login` above is always the open one's). */
    playlists: `${PREFIX}playlists`,
    playlist: `${PREFIX}playlist`,
    /** Playlist ids with a catalogue, newest opened first — used to prune beyond PLAYLIST_COPIES_KEEP. */
    catalogueOrder: `${PREFIX}catalogueOrder`,
} as const;

/** A playlist kept on the stick. The first one's id is "current", so what it kept before there were several stays. */
export interface SavedPlaylist {
    id: string;
    login: Login;
}

/** How many movies and episodes keep where they were left; the oldest go first. */
const POSITIONS = 300;

async function readJson<T>(store: Store, key: string): Promise<T | null> {
    const raw = await store.get(key);
    if (!raw) return null;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return null;
    }
}

function lineupChunkPrefix(id: string): string {
    return `${KEYS.lineupHead(id)}:`;
}

function libraryChunkPattern(id: string): RegExp {
    return id === FIRST_PLAYLIST ? /^tuned:library:([ms]):(\d+)$/ : new RegExp(`^tuned:library\\.${escapeRe(id)}:([ms]):(\\d+)$`);
}

function escapeRe(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function storage(store: Store) {
    return {
        loadLogin: () => readJson<Login>(store, KEYS.login),
        saveLogin: (login: Login) => store.set(KEYS.login, JSON.stringify(login)),

        async loadLineup(playlistId: string = FIRST_PLAYLIST): Promise<Lineup | null> {
            type Head = Pick<Lineup, "categories" | "savedAt" | "timezone" | "guideUrl"> & { chunks: number };
            const head = await readJson<Head>(store, KEYS.lineupHead(playlistId));
            if (!head) return null;
            const channels: Lineup["channels"] = [];
            for (let i = 0; i < head.chunks; i++) {
                const chunk = await readJson<Lineup["channels"]>(store, KEYS.lineupChunk(playlistId, i));
                if (!chunk) return null;
                channels.push(...chunk);
            }
            return {
                categories: head.categories,
                channels,
                savedAt: head.savedAt,
                ...(head.timezone ? { timezone: head.timezone } : {}),
                ...(head.guideUrl ? { guideUrl: head.guideUrl } : {}),
            };
        },

        async saveLineup(lineup: Lineup, playlistId: string = FIRST_PLAYLIST): Promise<void> {
            const chunks = Math.ceil(lineup.channels.length / CHUNK);
            for (let i = 0; i < chunks; i++) {
                await store.set(KEYS.lineupChunk(playlistId, i), JSON.stringify(lineup.channels.slice(i * CHUNK, (i + 1) * CHUNK)));
            }
            // The head goes last, so a stick that stops halfway keeps reading the old lineup's head and chunks.
            await store.set(
                KEYS.lineupHead(playlistId),
                JSON.stringify({
                    categories: lineup.categories,
                    chunks,
                    savedAt: lineup.savedAt,
                    timezone: lineup.timezone ?? null,
                    guideUrl: lineup.guideUrl,
                }),
            );
            const prefix = lineupChunkPrefix(playlistId);
            const stale = (await store.keys()).filter((k) => k.startsWith(prefix) && Number(k.slice(prefix.length)) >= chunks);
            if (stale.length) await store.remove(stale);
            await touchCatalogue(store, playlistId);
        },

        async loadLibrary(playlistId: string = FIRST_PLAYLIST): Promise<Library | null> {
            type Head = Omit<Library, "movies" | "shows"> & { movieChunks: number; showChunks: number };
            const head = await readJson<Head>(store, KEYS.libraryHead(playlistId));
            if (!head) return null;
            const read = async (part: "m" | "s", chunks: number) => {
                const out: Title[] = [];
                for (let i = 0; i < chunks; i++) {
                    const chunk = await readJson<Title[]>(store, KEYS.libraryChunk(playlistId, part, i));
                    if (!chunk) return null;
                    out.push(...chunk);
                }
                return out;
            };
            const movies = await read("m", head.movieChunks);
            const shows = await read("s", head.showChunks);
            if (!movies || !shows) return null;
            return { movieCategories: head.movieCategories, showCategories: head.showCategories, movies, shows, savedAt: head.savedAt };
        },

        async saveLibrary(library: Library, playlistId: string = FIRST_PLAYLIST): Promise<void> {
            const write = async (part: "m" | "s", titles: Title[]) => {
                const chunks = Math.ceil(titles.length / CHUNK);
                for (let i = 0; i < chunks; i++) {
                    await store.set(KEYS.libraryChunk(playlistId, part, i), JSON.stringify(titles.slice(i * CHUNK, (i + 1) * CHUNK)));
                }
                return chunks;
            };
            const movieChunks = await write("m", library.movies);
            const showChunks = await write("s", library.shows);
            await store.set(
                KEYS.libraryHead(playlistId),
                JSON.stringify({
                    movieCategories: library.movieCategories,
                    showCategories: library.showCategories,
                    movieChunks,
                    showChunks,
                    savedAt: library.savedAt,
                }),
            );
            const pattern = libraryChunkPattern(playlistId);
            const stale = (await store.keys()).filter((k) => {
                const m = pattern.exec(k);
                return !!m && Number(m[2]) >= (m[1] === "m" ? movieChunks : showChunks);
            });
            if (stale.length) await store.remove(stale);
            await touchCatalogue(store, playlistId);
        },

        async saveDeferred(byShow: Record<string, Episode[]>, playlistId: string = FIRST_PLAYLIST): Promise<void> {
            const next = new Set<string>();
            for (const [id, episodes] of Object.entries(byShow)) {
                const key = KEYS.deferred(playlistId, id);
                next.add(key);
                await store.set(key, JSON.stringify(episodes));
            }
            const prefix = KEYS.deferredPrefix(playlistId);
            const stale = (await store.keys()).filter((k) => k.startsWith(prefix) && !next.has(k));
            if (stale.length) await store.remove(stale);
        },

        async loadDeferred(showId: string, playlistId: string = FIRST_PLAYLIST): Promise<Episode[]> {
            const parsed = await readJson<Episode[]>(store, KEYS.deferred(playlistId, showId));
            return Array.isArray(parsed) ? parsed : [];
        },

        /** Where each movie and episode was left, in seconds. */
        loadPositions: async () => (await readJson<Record<string, number>>(store, KEYS.positions)) ?? {},
        async savePosition(id: string, seconds: number): Promise<Record<string, number>> {
            const all = (await readJson<Record<string, number>>(store, KEYS.positions)) ?? {};
            delete all[id];
            if (seconds > 0) all[id] = Math.round(seconds);
            const keys = Object.keys(all);
            for (const old of keys.slice(0, Math.max(0, keys.length - POSITIONS))) delete all[old];
            await store.set(KEYS.positions, JSON.stringify(all));
            return all;
        },

        loadPlaylists: async () => (await readJson<SavedPlaylist[]>(store, KEYS.playlists)) ?? [],
        savePlaylists: (list: SavedPlaylist[]) => store.set(KEYS.playlists, JSON.stringify(list)),
        loadPlaylistId: () => store.get(KEYS.playlist),
        savePlaylistId: (id: string) => store.set(KEYS.playlist, id),

        /** Drops one playlist's channels, movies, deferred episodes and last channel (remove, or prune). */
        async forgetCatalogue(playlistId: string): Promise<void> {
            const gone = await catalogueKeys(store, playlistId);
            if (gone.length) await store.remove(gone);
            const order = ((await readJson<string[]>(store, KEYS.catalogueOrder)) ?? []).filter((id) => id !== playlistId);
            await store.set(KEYS.catalogueOrder, JSON.stringify(order));
        },

        /** Ids that still have a Live TV catalogue head on the stick. */
        async listCatalogueIds(): Promise<string[]> {
            const keys = await store.keys();
            const ids = new Set<string>();
            if (keys.includes(KEYS.lineupHead(FIRST_PLAYLIST))) ids.add(FIRST_PLAYLIST);
            for (const k of keys) {
                const m = /^tuned:lineup\.([^:]+)$/.exec(k);
                if (m) ids.add(m[1]);
            }
            return [...ids];
        },

        /** Mark this playlist as most recently opened and drop older catalogues beyond KEEP. */
        async touchCatalogue(playlistId: string): Promise<void> {
            await touchCatalogue(store, playlistId);
        },

        /** @deprecated Prefer LastChannels in AppModel; kept for older tests that write the legacy key. */
        loadLastChannel: () => store.get(`${PREFIX}lastChannel`),
        saveLastChannel: (id: string) => store.set(`${PREFIX}lastChannel`, id),

        /** Back to how it was installed: everything Tuned kept. */
        async reset(): Promise<void> {
            const mine = (await store.keys()).filter((k) => k.startsWith(PREFIX));
            if (mine.length) await store.remove(mine);
        },
    };
}

export type Storage = ReturnType<typeof storage>;

async function catalogueKeys(store: Store, playlistId: string): Promise<string[]> {
    const head = KEYS.lineupHead(playlistId);
    const library = KEYS.libraryHead(playlistId);
    const last = KEYS.lastChannel(playlistId);
    const deferred = KEYS.deferredPrefix(playlistId);
    const lineupChunks = lineupChunkPrefix(playlistId);
    const guideHead = `${PREFIX}guideIndex.${playlistId}`;
    const guideShards = `${guideHead}:`;
    return (await store.keys()).filter(
        (k) =>
            k === head ||
            k === library ||
            k === last ||
            k === guideHead ||
            k.startsWith(guideShards) ||
            k.startsWith(lineupChunks) ||
            k.startsWith(deferred) ||
            (playlistId === FIRST_PLAYLIST ? /^tuned:library:[ms]:\d+$/.test(k) : k.startsWith(`${PREFIX}library.${playlistId}:`)),
    );
}

async function touchCatalogue(store: Store, playlistId: string): Promise<void> {
    const prev = (await readJson<string[]>(store, KEYS.catalogueOrder)) ?? [];
    const order = [playlistId, ...prev.filter((id) => id !== playlistId)];
    await store.set(KEYS.catalogueOrder, JSON.stringify(order));
    const cached = await storage(store).listCatalogueIds();
    const keep = copiesToKeep(order);
    const drop = copiesToDrop(cached, keep);
    for (const id of drop) {
        const gone = await catalogueKeys(store, id);
        if (gone.length) await store.remove(gone);
    }
    if (drop.length) {
        const next = order.filter((id) => !drop.includes(id));
        await store.set(KEYS.catalogueOrder, JSON.stringify(next));
    }
}

/** A store in memory, for tests and the browser preview. */
export function memoryStore(seed: Record<string, string> = {}): Store {
    const map = new Map(Object.entries(seed));
    return {
        get: async (k) => map.get(k) ?? null,
        set: async (k, v) => void map.set(k, v),
        remove: async (keys) => keys.forEach((k) => map.delete(k)),
        keys: async () => [...map.keys()],
    };
}
