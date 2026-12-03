// One Stalker portal signed in with a MAC (`stalker.ts`). Calls are async over the app's `fetch`. The portal's token
// is kept for the session and fetched again when the portal stops taking it. Twin of Android's `data/StalkerPortal`.
import type { AbortSignalLike, Fetch } from "./platform.ts";
import {
    apiCandidates,
    deviceId,
    direct,
    logo,
    millis,
    normalizePortal,
    parse,
    redact,
    requestHeaders,
    serial,
    signature,
    type Season,
    type StalkerChannel,
    type StalkerLink,
    type VodItem,
    address as streamAddress,
} from "./stalker.ts";

const MAX_SMALL = 512 * 1024;
const MAX_PAGES = 1_000;
const LIBRARY_LIMIT = 200_000;

export type Digest = (data: Uint8Array) => Promise<ArrayBuffer>;

/** WebCrypto's SHA-256 when available (Tizen, Node, modern browsers). */
export async function defaultDigest(data: Uint8Array): Promise<ArrayBuffer> {
    const crypto = (globalThis as { crypto?: { subtle?: { digest(a: string, d: Uint8Array): Promise<ArrayBuffer> } } }).crypto;
    const subtle = crypto?.subtle;
    if (!subtle?.digest) throw new Error("SHA-256 is not available on this TV");
    return subtle.digest("SHA-256", data);
}

export class StalkerError extends Error {
    readonly reason: "login" | "unreachable" | "server";

    constructor(reason: StalkerError["reason"], message: string) {
        super(message);
        this.name = "StalkerError";
        this.reason = reason;
    }
}

/** Same shape as XMLTV's Programme, so Tizen can putProgrammes without a remap. */
export interface PortalProgramme {
    readonly channel: string;
    readonly start: number;
    readonly stop: number;
    readonly title: string;
    readonly desc: string | null;
    readonly categories: string[];
}

type Json = Record<string, unknown>;

function text(o: Json | null | undefined, key: string): string | null {
    const v = o?.[key];
    return typeof v === "string" ? v : typeof v === "number" ? String(v) : null;
}

function jsOf(body: string): unknown {
    try {
        const root = JSON.parse(body) as { js?: unknown };
        return root?.js ?? null;
    } catch {
        return null;
    }
}

function numbers(value: unknown): number[] {
    if (!Array.isArray(value)) return [];
    return value.map((n) => (typeof n === "number" ? n : Number.parseInt(String(n), 10))).filter((n) => Number.isFinite(n));
}

function buildUrl(api: string, params: Record<string, string>): string {
    const q = Object.entries({ ...params, JsHttpRequest: "1-xml" })
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join("&");
    return `${api}${api.includes("?") ? "&" : "?"}${q}`;
}

export class StalkerPortal {
    private api: string | null = null;
    private token: string | null = null;
    private readonly fetch: Fetch;
    readonly portal: string;
    readonly mac: string;
    private readonly digest: Digest;
    private readonly signal: AbortSignalLike | undefined;

    constructor(fetch: Fetch, portal: string, mac: string, digest: Digest = defaultDigest, signal?: AbortSignalLike) {
        this.fetch = fetch;
        this.portal = portal;
        this.mac = mac;
        this.digest = digest;
        this.signal = signal;
    }

    /** Scrub this portal's secrets from a message. */
    redact(text: string): string {
        return redact(text, this.portal, this.mac);
    }

    /** Shakes hands and sends the box's profile. False when the portal turns the MAC away. */
    async signIn(): Promise<boolean> {
        this.token = null;
        for (const candidate of this.candidates()) {
            let found: string | null = null;
            try {
                found = await this.handshake(candidate);
            } catch {
                found = null;
            }
            if (found) {
                this.api = candidate;
                this.token = found;
                break;
            }
        }
        if (!this.api || !this.token) return false;
        // Some portals only turn the token on once the box has sent its profile.
        try {
            const profile = (await this.rawCall(this.api, this.token, {
                type: "stb",
                action: "get_profile",
                ...(await this.profileParams()),
            })) as Json | null;
            return text(profile, "blocked") !== "1";
        } catch {
            return true;
        }
    }

    /** Every live channel, with its genre's name, in the portal's order. */
    async channels(): Promise<StalkerChannel[]> {
        const genresRaw = await this.call({ type: "itv", action: "get_genres" });
        const genres = new Map<string, string>();
        if (Array.isArray(genresRaw)) {
            for (const item of genresRaw) {
                const o = item as Json;
                const id = text(o, "id");
                if (id) genres.set(id, text(o, "title") ?? "");
            }
        }
        const answer = await this.call({ type: "itv", action: "get_all_channels" });
        const list = Array.isArray(answer) ? answer : ((answer as Json)?.data as unknown[]);
        if (!Array.isArray(list)) return [];
        const out: StalkerChannel[] = [];
        for (const item of list) {
            const o = item as Json;
            const id = text(o, "id");
            const name = text(o, "name")?.trim();
            const cmd = text(o, "cmd")?.trim();
            if (!id || !name || !cmd) continue;
            out.push({
                id,
                name,
                cmd,
                logo: logo(this.portal, text(o, "logo")),
                genre: genres.get(text(o, "tv_genre_id") ?? "") ?? "",
                xmltvId: text(o, "xmltv_id"),
                adult: text(o, "censored") === "1",
            });
        }
        return out;
    }

    /** A library section's categories (`vod` or `series`), without the portal's "All" entry. */
    async categories(type: string): Promise<Array<{ id: string; title: string }>> {
        const answer = await this.call({ type, action: "get_categories" });
        if (!Array.isArray(answer)) return [];
        const out: Array<{ id: string; title: string }> = [];
        for (const item of answer) {
            const o = item as Json;
            const id = text(o, "id");
            if (!id || id === "*") continue;
            out.push({ id, title: text(o, "title") ?? "" });
        }
        return out;
    }

    /**
     * Every film or show in one category, a page at a time, up to [limit]. Stops at the last page, an empty page, or a
     * portal that sends the same page again.
     */
    async library(type: string, category: string, each: (item: VodItem) => void | Promise<void>, limit = LIBRARY_LIMIT): Promise<void> {
        let page = 1;
        let sent = 0;
        let lastFirst: string | null = null;
        while (sent < limit && page <= MAX_PAGES) {
            const answer = (await this.call({
                type,
                action: "get_ordered_list",
                category,
                genre: "*",
                sortby: "added",
                p: String(page),
            })) as Json | null;
            if (!answer) return;
            const items = (Array.isArray(answer.data) ? answer.data : [])
                .map((e) => this.vodItem(e as Json))
                .filter((x): x is VodItem => x != null);
            if (!items.length || items[0].id === lastFirst) return;
            lastFirst = items[0].id;
            for (const item of items.slice(0, limit - sent)) {
                await each(item);
                sent++;
            }
            const total = Number.parseInt(text(answer, "total_items") ?? "", 10);
            const perPage = Number.parseInt(text(answer, "max_page_items") ?? "", 10) || items.length;
            if (!Number.isFinite(total) || page * perPage >= total) return;
            page++;
        }
    }

    /** A show's seasons (`movie_id` with season 0). */
    async seasons(type: string, showId: string): Promise<Season[]> {
        const answer = (await this.call({
            type,
            action: "get_ordered_list",
            movie_id: showId,
            season_id: "0",
            episode_id: "0",
            p: "1",
        })) as Json | null;
        if (!answer || !Array.isArray(answer.data)) return [];
        const out: Season[] = [];
        for (const e of answer.data) {
            const o = e as Json;
            const cmd = text(o, "cmd")?.trim();
            if (!cmd) continue;
            const episodes = numbers(o.series);
            if (!episodes.length) continue;
            out.push({ id: text(o, "id") ?? "", name: text(o, "name") ?? "", cmd, episodes });
        }
        return out;
    }

    /** The stream to open for a channel's command, fresh from the portal. */
    async streamFor(link: StalkerLink): Promise<string> {
        try {
            const answer = await this.call({
                type: link.type,
                action: "create_link",
                cmd: link.cmd,
                series: link.series ?? "",
                forced_storage: "undefined",
                disable_ad: "0",
                download: "0",
            });
            const cmd =
                typeof answer === "string"
                    ? answer
                    : (text(answer as Json, "cmd") ?? (typeof (answer as Json)?.cmd === "string" ? String((answer as Json).cmd) : null));
            const url = cmd ? streamAddress(cmd) : null;
            if (url) return url;
        } catch (error) {
            const fallback = direct(link.cmd);
            if (fallback) return fallback;
            throw error;
        }
        const fallback = direct(link.cmd);
        if (fallback) return fallback;
        throw new StalkerError("server", "The portal gave no stream for this channel");
    }

    /** Resolve a stored `stalker://` link, or return [url] unchanged. */
    async resolve(url: string): Promise<string> {
        const parsed = parse(url);
        if (!parsed) return url;
        return this.streamFor(parsed);
    }

    /** The guide for the next [hours], each programme filed under the channel's portal id. */
    async guide(hours: number, each: (p: PortalProgramme) => void | Promise<void>): Promise<void> {
        const answer = (await this.call({ type: "itv", action: "get_epg_info", period: String(hours) })) as Json | null;
        const data = answer?.data;
        if (!data || typeof data !== "object") return;
        for (const [channel, list] of Object.entries(data as Record<string, unknown>)) {
            if (!Array.isArray(list)) continue;
            for (const item of list) {
                const o = item as Json;
                const start = Number.parseInt(text(o, "start_timestamp") ?? "", 10);
                const stop = Number.parseInt(text(o, "stop_timestamp") ?? "", 10);
                const title = text(o, "name")?.trim();
                if (!Number.isFinite(start) || !Number.isFinite(stop) || !title) continue;
                await each({
                    channel,
                    start: millis(start),
                    stop: millis(stop),
                    title,
                    desc: text(o, "descr")?.trim() || null,
                    categories: [],
                });
            }
        }
    }

    private vodItem(o: Json): VodItem | null {
        const id = text(o, "id")?.trim();
        const name = text(o, "name")?.trim();
        if (!id || !name) return null;
        const episodes = numbers(o.series);
        const isSeries = text(o, "is_series") === "1" || text(o, "is_series") === "true" || episodes.length > 0;
        return {
            id,
            name,
            cmd: text(o, "cmd") ?? "",
            logo: logo(this.portal, text(o, "screenshot_uri") ?? text(o, "cover_big")),
            isSeries,
            episodes,
            adult: text(o, "censored") === "1",
        };
    }

    private candidates(): string[] {
        const preferred = this.api ? [this.api] : [];
        return [...preferred, ...apiCandidates(this.portal).filter((c) => c !== this.api)];
    }

    private async handshake(candidate: string): Promise<string | null> {
        const body = await this.getText(
            buildUrl(candidate, { type: "stb", action: "handshake", token: "", prehash: "0" }),
            requestHeaders(this.portal, this.mac),
        );
        if (body == null) return null;
        const token = text(jsOf(body) as Json, "token")?.trim();
        return token || null;
    }

    private async profileParams(): Promise<Record<string, string>> {
        const sn = await serial(this.mac, this.digest);
        const id = await deviceId(this.mac, this.digest);
        const sig = await signature(this.mac, this.digest);
        return {
            hd: "1",
            ver: "ImageDescription: 0.2.18-r23-250; PORTAL version: 5.6.1; API Version: JS API version: 343",
            num_banks: "2",
            sn,
            stb_type: "MAG250",
            image_version: "218",
            video_out: "hdmi",
            device_id: id,
            device_id2: id,
            signature: sig,
            auth_second_step: "1",
            hw_version: "1.7-BD-00",
            not_valid_token: "0",
            api_signature: "262",
            prehash: "",
        };
    }

    private async call(params: Record<string, string>): Promise<unknown> {
        return this.withSession(async (api, token) => {
            const js = await this.rawCall(api, token, params);
            return js;
        });
    }

    private async withSession<T>(block: (api: string, token: string) => Promise<T | null>): Promise<T> {
        for (let round = 0; round < 2; round++) {
            if (round > 0 || !this.token || !this.api) {
                const ok = await this.signInQuietly();
                if (!ok) throw new StalkerError("login", "The portal didn't accept this MAC address");
            }
            const api = this.api;
            const token = this.token;
            if (!api || !token) continue;
            try {
                const answer = await block(api, token);
                if (answer != null) return answer;
            } catch (error) {
                if (error instanceof StalkerError && error.reason === "login") continue;
                throw error;
            }
        }
        throw new StalkerError("login", "The portal didn't accept this MAC address");
    }

    private async signInQuietly(): Promise<boolean> {
        try {
            return await this.signIn();
        } catch {
            return false;
        }
    }

    private async rawCall(api: string, token: string, params: Record<string, string>): Promise<unknown> {
        const body = await this.getText(buildUrl(api, params), requestHeaders(this.portal, this.mac, token));
        if (body == null) return null;
        if (/authorization failed/i.test(body.trim())) return null;
        return jsOf(body.slice(0, MAX_SMALL));
    }

    private async getText(url: string, headers: Record<string, string>): Promise<string | null> {
        let response;
        try {
            response = await this.fetch(url, { headers, signal: this.signal });
        } catch (error) {
            throw new StalkerError("unreachable", this.redact(`Couldn't reach the portal: ${String((error as Error)?.message ?? error)}`));
        }
        if (response.status === 401 || response.status === 403) return null;
        if (!response.ok) throw new StalkerError("server", `The portal answered ${response.status}`);
        return response.text();
    }
}

/** Session cache: reuse one portal while the same portal + MAC stay signed in. */
export class StalkerLinks {
    private current: StalkerPortal | null = null;
    private readonly fetch: Fetch;
    private readonly login: () => { portal: string; mac: string } | null;
    private readonly digest: Digest;

    constructor(fetch: Fetch, login: () => { portal: string; mac: string } | null, digest: Digest = defaultDigest) {
        this.fetch = fetch;
        this.login = login;
        this.digest = digest;
    }

    portalFor(portal: string, mac: string): StalkerPortal {
        if (this.current?.portal === portal && this.current.mac === mac) return this.current;
        this.current = new StalkerPortal(this.fetch, normalizePortal(portal), mac, this.digest);
        return this.current;
    }

    async resolve(url: string): Promise<string> {
        const parsed = parse(url);
        if (!parsed) return url;
        const signedIn = this.login();
        if (!signedIn) throw new StalkerError("login", "Not signed in to this portal");
        return this.portalFor(signedIn.portal, signedIn.mac).streamFor(parsed);
    }
}
