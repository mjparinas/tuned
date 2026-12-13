// Shared TMDB / MDBList metadata between accounts (docs/decisions/player.md): the TV asks Tuned's cache before
// scraping TMDB, and contributes what it fetched. Keys match Android Room (`movie|<name>` / `tv|<name>`). Uses the
// Tuned account's bearer token; signed-out TVs keep the local-only path. `@tuned/shared/metadata-cache`.
import { ACCOUNT_BASE } from "./account.ts";
import type { Fetch } from "./platform.ts";

export const METADATA_MAX_BATCH = 200;

/** Someone in the cast, as shared between devices. */
export interface SharedPerson {
    name: string;
    character?: string | null;
    photo?: string | null;
    id?: number | null;
}

/** One shared-cache row (lookup answer / contribute body), matching Android's SharedMetadata.Row. */
export interface SharedMetaRow {
    key: string;
    found: boolean;
    fetchedAt: number;
    tmdbId?: number;
    title?: string;
    year?: string | null;
    overview?: string | null;
    rating?: number | null;
    poster?: string | null;
    backdrop?: string | null;
    genres?: string[];
    genreIds?: number[];
    tomatoMeter?: number | null;
    popcornMeter?: number | null;
    imdbRating?: number | null;
    imdbVotes?: number | null;
    scoresFetchedAt?: number | null;
    cast?: SharedPerson[];
    runtime?: string | null;
    trailer?: string | null;
    logo?: string | null;
    certification?: string | null;
}

export type SharedLookupResult = { ok: true; rows: SharedMetaRow[] } | { ok: false; rateLimited: true } | { ok: false; off: true };

export interface MetadataCacheDeps {
    readonly fetch: Fetch;
    /** The device's Tuned account token, or null when signed out. */
    readonly token: () => Promise<string | null>;
    readonly base?: string;
    readonly log?: (message: string) => void;
}

/** Room / shared-cache key for a playlist title. */
export function metadataCacheKey(name: string, tv: boolean): string {
    return `${tv ? "tv" : "movie"}|${name}`;
}

/** Enough for a details page without asking TMDB again (Android's SharedMetadata.Row.hasDetails). */
export function rowHasDetails(row: SharedMetaRow): boolean {
    return row.found && (row.cast?.length ?? 0) > 0;
}

/**
 * Minutes from a shared runtime string ("1h 52m", "48m", "2h"), or null when unknown. Matches Android/core's
 * `Tmdb.runtime` formatting so a TV details page can show the same length.
 */
export function parseRuntime(text: string | null | undefined): number | null {
    if (!text) return null;
    const trimmed = text.trim();
    const both = /^(\d+)\s*h\s*(\d+)\s*m$/i.exec(trimmed);
    if (both) return Number(both[1]) * 60 + Number(both[2]);
    const hours = /^(\d+)\s*h$/i.exec(trimmed);
    if (hours) return Number(hours[1]) * 60;
    const mins = /^(\d+)\s*m$/i.exec(trimmed);
    if (mins) return Number(mins[1]);
    return null;
}

export class MetadataCache {
    private readonly fetch: Fetch;
    private readonly token: () => Promise<string | null>;
    private readonly base: string;
    private readonly log: (message: string) => void;

    constructor(deps: MetadataCacheDeps) {
        this.fetch = deps.fetch;
        this.token = deps.token;
        this.base = (deps.base ?? ACCOUNT_BASE).replace(/\/+$/, "");
        this.log = deps.log ?? (() => undefined);
    }

    /** Shared TMDB rows for [keys]. Empty rows when none are known; rateLimited / off when the server says so. */
    async lookup(keys: string[]): Promise<SharedLookupResult> {
        if (!keys.length) return { ok: true, rows: [] };
        const token = await this.token();
        if (!token) return { ok: true, rows: [] };
        try {
            const response = await this.fetch(`${this.base}/api/metadata/lookup`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ keys: keys.slice(0, METADATA_MAX_BATCH) }),
            });
            if (response.status === 404) return { ok: false, off: true };
            if (response.status === 429) return { ok: false, rateLimited: true };
            if (!response.ok) {
                this.log(`Metadata lookup answered ${response.status}`);
                return { ok: true, rows: [] };
            }
            const body = (await response.json()) as { status?: string; rows?: SharedMetaRow[] };
            if (body.status !== "ok" || !Array.isArray(body.rows)) return { ok: true, rows: [] };
            return { ok: true, rows: body.rows.filter((r) => r && typeof r.key === "string") };
        } catch (error) {
            this.log(`Couldn't look up metadata: ${String((error as Error)?.message ?? error)}`);
            return { ok: true, rows: [] };
        }
    }

    /** Shares rows this TV already fetched. Best-effort; failures are logged and ignored. */
    async contribute(rows: SharedMetaRow[]): Promise<void> {
        if (!rows.length) return;
        const token = await this.token();
        if (!token) return;
        try {
            const response = await this.fetch(`${this.base}/api/metadata/contribute`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ rows: rows.slice(0, METADATA_MAX_BATCH) }),
            });
            if (response.status === 404 || response.status === 429) return;
            if (!response.ok) this.log(`Metadata contribute answered ${response.status}`);
        } catch (error) {
            this.log(`Couldn't contribute metadata: ${String((error as Error)?.message ?? error)}`);
        }
    }
}
