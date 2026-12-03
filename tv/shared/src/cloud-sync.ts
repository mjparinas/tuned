// The rules of one Tuned-account backup run (docs/decisions/accounts.md), as Android's `core/CloudSync`: what a TV
// does when its local sync copy and the account's backup differ. Plain TypeScript so both Tizen and Vega share it.
import { utf8Encode } from "./bytes.ts";
import type { CryptoLike } from "./platform.ts";

export type SyncStep = "nothing" | "pull" | "push";

/**
 * What one run does, from three fingerprints of the synced copy: `local` (this device now), `synced` (what this device
 * last sent or took, null before the first run) and `remote` (what the backup holds, null when there is none). Only one
 * side changed: it wins. Both changed: the newer change wins, `remoteChangedAt` against `localChangedAt`.
 */
export function decide(
    local: string,
    synced: string | null | undefined,
    remote: string | null | undefined,
    remoteChangedAt = 0,
    localChangedAt = 0,
): SyncStep {
    if (remote == null) return "push";
    if (local === remote) return "nothing";
    // First run on this device with a backup already there: take it rather than overwrite another device's.
    if (synced == null) return "pull";
    const localChanged = local !== synced;
    const remoteChanged = remote !== synced;
    if (localChanged && !remoteChanged) return "push";
    if (!localChanged) return "pull";
    return remoteChangedAt > localChangedAt ? "pull" : "push";
}

/**
 * The backup's version from the server's answer: its own `X-Backup-Version` header first, then the ETag. Vercel
 * compresses the answer and so turns the ETag `"5"` into the weak `W/"5"`.
 */
export function backupVersion(header: string | null | undefined, etag: string | null | undefined): number | null {
    for (const value of [header, etag]) {
        const digits = value?.trim().replace(/^W\//i, "").replace(/^"|"$/g, "");
        if (digits && digits.length >= 1 && digits.length <= 9 && /^\d+$/.test(digits)) return Number(digits);
    }
    return null;
}

/** A fingerprint of the synced copy (SHA-256 hex), stored with the backup to tell whether it changed. */
export async function fingerprint(plain: string | Uint8Array, crypto: CryptoLike): Promise<string> {
    const bytes = typeof plain === "string" ? utf8Encode(plain) : plain;
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
