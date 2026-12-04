// Guide fixes for the TV apps (playlist.md › Guide fixes): the TypeScript twin of core/GuideFixes.kt and the account
// backup's `guideFixes` / `guide_offset_minutes`. Apply/offset helpers live in guide-apply.ts so first paint stays
// light; this file is the backup read/write and re-exports the apply API (`@tuned/shared/guide-fixes`).

import { idText, idValue, parseKeepingIds, stringifyKeepingIds, type BackupAccess } from "./lists.ts";
import { NO_FIXES, isFixed, type GuideFix, type GuideFixMap } from "./guide-apply.ts";

export {
    PREFIX,
    OFFSETS,
    MINUTE_MS,
    NO_FIXES,
    fixedId,
    isFixed,
    label,
    isOffset,
    sourceGuideId,
    totalOffsetMinutes,
    shiftProgrammes,
    programmesForChannel,
    fixedGuideByChannel,
    type GuideFix,
    type GuideFixMap,
} from "./guide-apply.ts";
export { searchGuideChannels, guideChannelChoices, type GuideChannelChoice } from "./guide-picker.ts";

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);

/** The sync copy inside the backup (`{fingerprint, changedAt, copy}`), or the copy itself. */
function copyOf(whole: unknown): Row | null {
    if (!whole || typeof whole !== "object") return null;
    const w = whole as Row;
    return w.copy && typeof w.copy === "object" ? (w.copy as Row) : w;
}

function fixFromRow(row: Row): GuideFix | null {
    const itemId = idText(row.itemId);
    if (!itemId) return null;
    const guideId = typeof row.guideId === "string" && row.guideId.trim() && !isFixed(row.guideId) ? row.guideId.trim() : null;
    const offsetMinutes = typeof row.offsetMinutes === "number" && Number.isFinite(row.offsetMinutes) ? Math.trunc(row.offsetMinutes) : 0;
    const playlistTvgId =
        typeof row.playlistTvgId === "string" && row.playlistTvgId.trim() && !isFixed(row.playlistTvgId) ? row.playlistTvgId.trim() : null;
    if (!guideId && offsetMinutes === 0) return null;
    return { itemId, guideId, offsetMinutes, playlistTvgId };
}

/** Per-channel guide fixes from the account backup; empty when none or unreadable. */
export function guideFixesFromBackup(text: string | null): GuideFixMap {
    let copy: Row | null;
    try {
        copy = text ? copyOf(parseKeepingIds(text)) : null;
    } catch {
        copy = null;
    }
    if (!copy) return NO_FIXES;
    return guideFixesFromCopy(copy);
}

/** Per-channel fixes from an opened sync copy (`copy.guideFixes`). */
export function guideFixesFromCopy(copy: Row | null | undefined): GuideFixMap {
    if (!copy) return NO_FIXES;
    const out: Record<string, GuideFix> = {};
    for (const row of rows(copy.guideFixes)) {
        const fix = fixFromRow(row);
        if (fix) out[fix.itemId] = fix;
    }
    return out;
}

/** A change the TV makes to the account's `guideFixes` list. */
export type GuideFixChange =
    | {
          readonly op: "set";
          readonly itemId: string;
          readonly guideId: string | null;
          readonly offsetMinutes: number;
          readonly playlistTvgId: string | null;
      }
    | { readonly op: "clear"; readonly itemId: string };

/** Why a guide-fix write didn't stick. */
export type GuideFixProblem = "offline" | "busy" | "gone";

/** Puts [change] on an opened sync copy's `guideFixes` (Android `SyncCopyRepository`). */
export function applyGuideFixChange(copy: Row, change: GuideFixChange): void {
    const list = rows(copy.guideFixes);
    const rest = list.filter((r) => idText(r.itemId) !== change.itemId);
    if (change.op === "clear") {
        copy.guideFixes = rest;
        return;
    }
    if (!change.guideId && change.offsetMinutes === 0) {
        copy.guideFixes = rest;
        return;
    }
    copy.guideFixes = [
        ...rest,
        {
            itemId: idValue(change.itemId),
            guideId: change.guideId,
            offsetMinutes: change.offsetMinutes,
            playlistTvgId: change.playlistTvgId,
        },
    ].sort((a, b) => {
        const left = idText(a.itemId) ?? "";
        const right = idText(b.itemId) ?? "";
        return left < right ? -1 : left > right ? 1 : 0;
    });
}

/**
 * Saves a per-channel fix on the account backup (optimistic concurrency, same as lists). Returns null on success.
 */
export async function pushGuideFixChange(account: BackupAccess, change: GuideFixChange, attempts = 3): Promise<GuideFixProblem | null> {
    for (let i = 0; i < attempts; i++) {
        const found = await account.backupToChange();
        if (found === null) return "offline";
        if (found === "none") return "gone";
        let opened: unknown;
        try {
            opened = parseKeepingIds(found.text);
        } catch {
            return "gone";
        }
        const copy = copyOf(opened);
        if (!copy) return "gone";
        applyGuideFixChange(copy, change);
        const root = opened && typeof opened === "object" && !Array.isArray(opened) ? (opened as Row) : null;
        // Prefer the envelope shape the device already had (`{fingerprint, changedAt, copy}`).
        const payload =
            root && (root.copy !== undefined || root.fingerprint !== undefined || root.changedAt !== undefined)
                ? stringifyKeepingIds({ ...root, copy })
                : stringifyKeepingIds({ fingerprint: "", changedAt: Date.now(), copy });
        const saved = await account.saveBackup(payload, found.version);
        if (saved === "ok") return null;
        if (saved === "conflict") continue;
        return "offline";
    }
    return "busy";
}

/** Extra XMLTV links on a playlist row from the backup / handoff (Android `Credentials.extraGuides`). */
export function extraGuidesOf(row: unknown): string[] {
    if (!row || typeof row !== "object") return [];
    const raw = (row as Row).extraGuides;
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const value of raw) {
        if (typeof value !== "string") continue;
        const link = value.trim();
        if (!link || seen.has(link)) continue;
        seen.add(link);
        out.push(link);
    }
    return out;
}
