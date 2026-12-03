// The Tuned account on a TV (docs/decisions/tizen.md): the TV signs in by showing a code that a phone or the website
// answers (the relay in devices/lib/tv.mjs), never by typing a Google password with a remote. Premium on a TV comes
// only from the account (Melvin, 2026-11-26, as on Fire TV): there is no purchase on the TV.
import { b64, hex, unb64, utf8Decode } from "./bytes.ts";
import { checkDigits, displayCode, newKeys, openBox, unpack, type TvKeys } from "./handoff.ts";
import { fromHandoff, handoffAccountLink, type PlaylistLogin } from "./login.ts";
import type { CryptoLike, Fetch, Gunzip, KeyValueStore, Log } from "./platform.ts";

export const ACCOUNT_BASE = "https://www.tunedplayer.com";

/** How a TV build names itself to the account, for the device list and the admin's counts. */
export interface DeviceInfo {
    readonly kind: "tv";
    readonly build: "tizen" | "vega";
    /** "Samsung TV", "Fire TV": what the account's device list shows. */
    readonly name: string;
}

export interface AccountDeps {
    readonly fetch: Fetch;
    readonly store: KeyValueStore;
    readonly crypto: CryptoLike;
    readonly gunzip: Gunzip;
    readonly device: DeviceInfo;
    readonly base?: string;
    readonly log?: Log;
}

/** What the TV knows about its account. `premium` is the last answer from the server, kept for when it's offline. */
export interface AccountState {
    readonly signedIn: boolean;
    readonly email: string;
    readonly premium: boolean;
    /**
     * The seat's last answer, so a screen can say why Premium is off: "full" (every seat on the account is taken, so
     * another device must give one back) or "none" (the account has no Premium). Absent until the server has answered.
     */
    readonly seat?: "active" | "full" | "none";
    /** When the server last answered, epoch milliseconds; 0 for never. */
    readonly checkedAt: number;
}

export const SIGNED_OUT: AccountState = { signedIn: false, email: "", premium: false, checkedAt: 0 };

const KEYS = { device: "account.device", token: "account.token", state: "account.state" };

/** One code on the screen: what to show, and the secret only this TV polls with. */
export interface SignInCode {
    readonly code: string;
    /** "K7QF-29MD". */
    readonly display: string;
    /** The QR code's link: tunedplayer.com/tv#CODE.KEY. The page there can send a playlist or sign the TV in. */
    readonly link: string;
    /** Shown beside the code; the phone shows the same four digits when the code was typed. */
    readonly digits: string;
    readonly expiresAt: number;
    readonly secret: string;
    readonly keys: TvKeys;
}

/** What one poll of the relay found. */
export type Taken =
    | { readonly kind: "waiting" }
    /** The code ran out or was used: make a new one. */
    | { readonly kind: "gone" }
    | { readonly kind: "unreachable" }
    /** The phone sent playlists (and maybe signed the TV in to the account too). */
    | { readonly kind: "playlists"; readonly playlists: PlaylistLogin[]; readonly signedIn: boolean }
    /** The website or phone signed the TV in to the account. */
    | { readonly kind: "signed in"; readonly state: AccountState };

export class TunedAccount {
    private readonly deps: AccountDeps;
    private readonly base: string;

    constructor(deps: AccountDeps) {
        this.deps = deps;
        this.base = (deps.base ?? ACCOUNT_BASE).replace(/\/+$/, "");
    }

    private log(message: string): void {
        this.deps.log?.("Account", message);
    }

    /** This TV's id for the account's device list: 32 random hex digits, made once. */
    async deviceId(): Promise<string> {
        const kept = await this.deps.store.get(KEYS.device);
        if (kept && /^[0-9a-f]{32,64}$/.test(kept)) return kept;
        const id = hex(this.deps.crypto.getRandomValues(new Uint8Array(16)));
        await this.deps.store.set(KEYS.device, id);
        return id;
    }

    async state(): Promise<AccountState> {
        try {
            const raw = await this.deps.store.get(KEYS.state);
            return raw ? { ...SIGNED_OUT, ...(JSON.parse(raw) as Partial<AccountState>) } : SIGNED_OUT;
        } catch {
            return SIGNED_OUT;
        }
    }

    private async post(path: string, body: unknown, token?: string): Promise<{ status: number; json: Record<string, unknown> } | null> {
        try {
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (token) headers.Authorization = `Bearer ${token}`;
            const response = await this.deps.fetch(`${this.base}/${path}`, { method: "POST", headers, body: JSON.stringify(body) });
            const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
            return { status: response.status, json: json ?? {} };
        } catch (error) {
            this.log(`Couldn't reach ${path}: ${String((error as Error)?.message ?? error)}`);
            return null;
        }
    }

    /** A new code for the screen, or null when the relay can't be reached (the screen says so, with Try again). */
    async newCode(): Promise<SignInCode | null> {
        const keys = await newKeys(this.deps.crypto);
        const reply = await this.post("api/tv/code", { key: b64(keys.publicKey) });
        const code = reply?.json.code;
        const secret = reply?.json.secret;
        if (reply?.json.status !== "ok" || typeof code !== "string" || typeof secret !== "string") return null;
        const seconds = typeof reply.json.seconds === "number" ? reply.json.seconds : 600;
        return {
            code,
            display: displayCode(code),
            link: `${this.base}/tv#${code}.${b64(keys.publicKey)}`,
            digits: await checkDigits(keys.publicKey, this.deps.crypto),
            expiresAt: Date.now() + seconds * 1000,
            secret,
            keys,
        };
    }

    /** Asks the relay once whether the phone or website has answered [code]. Call every few seconds while it shows. */
    async take(code: SignInCode): Promise<Taken> {
        if (Date.now() > code.expiresAt) return { kind: "gone" };
        const reply = await this.post("api/tv/take", { code: code.code, secret: code.secret });
        if (!reply) return { kind: "unreachable" };
        const { status, box, link } = reply.json;
        if (status === "waiting") return { kind: "waiting" };
        if (status === "not found") return { kind: "gone" };
        if (status !== "ok") return { kind: "unreachable" };
        let signedIn = false;
        if (typeof link === "string") signedIn = (await this.signIn(link)).signedIn;
        if (typeof box === "string") {
            try {
                const payload = await openBox(unb64(box), code.code, code.keys, this.deps.crypto);
                const json = await unpack(payload, this.deps.gunzip);
                const sealedLink = handoffAccountLink(json);
                if (sealedLink && !signedIn) signedIn = (await this.signIn(sealedLink)).signedIn;
                return { kind: "playlists", playlists: fromHandoff(json), signedIn };
            } catch (error) {
                this.log(`A box from the phone didn't open: ${(error as Error)?.name ?? "error"}`);
                return { kind: "gone" };
            }
        }
        return signedIn ? { kind: "signed in", state: await this.state() } : { kind: "gone" };
    }

    /** Swaps a one-time link code for this TV's own token, then reads the account. */
    async signIn(link: string): Promise<AccountState> {
        const reply = await this.post("api/auth/token", { link, device: await this.deviceId(), ...this.deps.device });
        const token = reply?.json.token;
        if (reply?.json.status !== "ok" || typeof token !== "string") return this.state();
        await this.deps.store.set(KEYS.token, token);
        await this.save({ signedIn: true, email: String(reply.json.email ?? ""), premium: false, checkedAt: 0 });
        return this.refresh();
    }

    /**
     * Asks the account for this TV's Premium seat, as the Fire TV builds do (accounts.md › seats): `POST
     * /api/account/seat {use: true}` takes one of the account's seats. "active" unlocks Premium; "full" (every seat
     * taken) and "none" (no Premium on the account) lock it. Offline or on any other answer, the last answer stands, so
     * a TV that can't reach the server keeps what it had; only a clear "signed out" (the device was removed on the
     * website) signs it out.
     */
    async refresh(): Promise<AccountState> {
        const token = await this.deps.store.get(KEYS.token);
        const kept = await this.state();
        if (!token) return kept.signedIn ? this.signOutLocally() : kept;
        try {
            const response = await this.deps.fetch(`${this.base}/api/account/seat`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ use: true, purchases: [] }),
            });
            if (response.status === 401) return this.signOutLocally();
            if (!response.ok) return kept;
            const answer = (await response.json()) as { email?: unknown; seat?: unknown };
            if (answer.seat !== "active" && answer.seat !== "full" && answer.seat !== "none") return kept;
            return this.save({
                signedIn: true,
                email: String(answer.email ?? kept.email),
                premium: answer.seat === "active",
                seat: answer.seat,
                checkedAt: Date.now(),
            });
        } catch (error) {
            this.log(`Couldn't check the account: ${String((error as Error)?.message ?? error)}`);
            return kept;
        }
    }

    /** This device's bearer token, or null when signed out. For channel-list and catalog calls. */
    async token(): Promise<string | null> {
        return (await this.deps.store.get(KEYS.token)) || null;
    }

    /**
     * The account's shared channel list for a playlist (`GET /api/account/channels`), as ChannelShare JSON text, or
     * null when there is none or the server can't be asked. Used to fill Live TV when the provider download fails.
     */
    async channelList(playlistId: string): Promise<string | null> {
        const token = await this.token();
        if (!token) return null;
        try {
            const response = await this.deps.fetch(`${this.base}/api/account/channels?playlist=${encodeURIComponent(playlistId)}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (response.status === 404) return null;
            if (!response.ok) {
                this.log(`The channel list answered ${response.status}`);
                return null;
            }
            const text = await response.text();
            if (text.trimStart().startsWith("{")) return text;
            try {
                const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
                return utf8Decode(await this.deps.gunzip(bytes));
            } catch {
                return null;
            }
        } catch (error) {
            this.log(`Couldn't read the channel list: ${String((error as Error)?.message ?? error)}`);
            return null;
        }
    }

    /**
     * Saves a playlist's channel list (gzipped ChannelShare JSON) in the account. Returns whether it stuck.
     */
    async shareChannels(gzipped: Uint8Array): Promise<boolean> {
        const token = await this.token();
        if (!token) return false;
        try {
            const response = await this.deps.fetch(`${this.base}/api/account/channels`, {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/gzip",
                    "Content-Length": String(gzipped.byteLength),
                },
                body: gzipped,
            });
            if (!response.ok) this.log(`Sharing channels answered ${response.status}`);
            return response.ok;
        } catch (error) {
            this.log(`Couldn't share channels: ${String((error as Error)?.message ?? error)}`);
            return false;
        }
    }

    /**
     * Saves a playlist's movies and show cards (gzipped CatalogShare JSON) in the account. Returns whether it stuck.
     */
    async shareCatalog(gzipped: Uint8Array): Promise<boolean> {
        const token = await this.token();
        if (!token) return false;
        try {
            const response = await this.deps.fetch(`${this.base}/api/account/catalog`, {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/gzip",
                    "Content-Length": String(gzipped.byteLength),
                },
                body: gzipped,
            });
            if (!response.ok) this.log(`Sharing catalog answered ${response.status}`);
            return response.ok;
        } catch (error) {
            this.log(`Couldn't share catalog: ${String((error as Error)?.message ?? error)}`);
            return false;
        }
    }

    /**
     * The account's backup, Android's sync copy as JSON text (`GET /api/backup`), for its profiles; null when signed
     * out, when there's none yet, or when the server can't be reached (the TV keeps what it read last).
     */
    async backup(): Promise<string | null> {
        const token = await this.deps.store.get(KEYS.token);
        if (!token) return null;
        try {
            const response = await this.deps.fetch(`${this.base}/api/backup`, { headers: { Authorization: `Bearer ${token}` } });
            if (!response.ok) {
                if (response.status !== 404) this.log(`The backup answered ${response.status}`);
                return response.status === 404 ? "{}" : null;
            }
            return await response.text();
        } catch (error) {
            this.log(`Couldn't read the backup: ${String((error as Error)?.message ?? error)}`);
            return null;
        }
    }

    /**
     * The backup with its version, for changing it (`@tuned/shared/lists`): "none" when the account has none yet, null
     * when signed out or the server can't be reached.
     */
    async backupToChange(): Promise<{ text: string; version: number } | "none" | null> {
        const token = await this.deps.store.get(KEYS.token);
        if (!token) return null;
        try {
            const response = await this.deps.fetch(`${this.base}/api/backup`, { headers: { Authorization: `Bearer ${token}` } });
            if (response.status === 404) return "none";
            if (!response.ok) {
                this.log(`The backup answered ${response.status}`);
                return null;
            }
            const version = Number(response.headers.get("X-Backup-Version") ?? response.headers.get("ETag")?.replace(/\D/g, "") ?? "");
            if (!Number.isInteger(version) || version < 0) return null;
            return { text: await response.text(), version };
        } catch (error) {
            this.log(`Couldn't read the backup: ${String((error as Error)?.message ?? error)}`);
            return null;
        }
    }

    /**
     * Saves `text` as the backup on top of `version`, as the app's upload does (`PUT /api/backup`, If-Match): "conflict"
     * when another device saved since, so the change is made again on the newer copy.
     */
    async saveBackup(text: string, version: number): Promise<"ok" | "conflict" | "failed"> {
        const token = await this.deps.store.get(KEYS.token);
        if (!token) return "failed";
        try {
            const response = await this.deps.fetch(`${this.base}/api/backup`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "If-Match": `"${version}"` },
                body: text,
            });
            if (response.status === 409) return "conflict";
            if (!response.ok) this.log(`Saving the backup answered ${response.status}`);
            return response.ok ? "ok" : "failed";
        } catch (error) {
            this.log(`Couldn't save the backup: ${String((error as Error)?.message ?? error)}`);
            return "failed";
        }
    }

    /** Signs this TV out of the account, on the server too when it can be reached. */
    async signOut(): Promise<AccountState> {
        const token = await this.deps.store.get(KEYS.token);
        if (token) await this.post("api/auth/signout", {}, token);
        return this.signOutLocally();
    }

    private async signOutLocally(): Promise<AccountState> {
        await this.deps.store.remove(KEYS.token);
        await this.deps.store.remove(KEYS.state);
        return SIGNED_OUT;
    }

    private async save(state: AccountState): Promise<AccountState> {
        await this.deps.store.set(KEYS.state, JSON.stringify(state));
        return state;
    }
}
