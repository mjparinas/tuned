// Channel lists, VOD catalogues and backups can exceed D1's 2 MB row limit, so their contents live in R2
// (binding `BLOBS`). The D1 `data` column holds `r2:<key>`, or the bytes themselves when R2 isn't bound.
import { workerBindings } from "./runtime.mjs";

const REF = "r2:";

export const blobKey = (kind, ...parts) => [kind, ...parts.map((p) => encodeURIComponent(String(p)))].join("/");

export const isBlobRef = (data) => typeof data === "string" && data.startsWith(REF);

function bucket() {
    return workerBindings().BLOBS ?? null;
}

/** Stores `data` and returns what the D1 row should keep. */
export async function putBlob(kind, parts, data) {
    const blobs = bucket();
    if (!blobs) return data;
    const key = blobKey(kind, ...parts);
    await blobs.put(key, data);
    return `${REF}${key}`;
}

/** The stored bytes: from R2 when `data` is a key, otherwise the inline copy. */
export async function getBlob(data) {
    if (!isBlobRef(data)) return data ?? null;
    const blobs = bucket();
    if (!blobs) return null;
    const object = await blobs.get(data.slice(REF.length));
    return object ? object.text() : null;
}

export async function dropBlob(data) {
    if (!isBlobRef(data)) return;
    const blobs = bucket();
    if (blobs) await blobs.delete(data.slice(REF.length));
}

/** Deletes every R2 object under `kind/account/…`. */
export async function dropAccountBlobs(kind, accountId) {
    const blobs = bucket();
    if (!blobs) return;
    const prefix = `${kind}/${encodeURIComponent(String(accountId))}/`;
    let cursor;
    do {
        const page = await blobs.list({ prefix, cursor });
        if (page.objects?.length) await blobs.delete(page.objects.map((o) => o.key));
        cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
}
