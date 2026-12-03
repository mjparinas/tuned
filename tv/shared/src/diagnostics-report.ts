// Send to Tuned from a TV's App log (docs/decisions/diagnostics.md › Report from Logs): nothing to type — the remote's
// OK alone sends the scrubbed log and non-identifying device details to POST /api/report. Never includes a playlist
// login. `@tuned/shared/diagnostics-report`.
import { ACCOUNT_BASE } from "./account.ts";
import type { Fetch } from "./platform.ts";

const LOG_CHARS = 150_000;
const DETAILS_CHARS = 40_000;
const WHAT_CHARS = 4_000;

export interface DeviceReportBits {
    /** Tuned version string, such as "2.40.0". */
    readonly version: string;
    /** "tizen" or "vega". */
    readonly build: string;
    /** "Samsung TV", "Fire TV Stick", … */
    readonly deviceName: string;
    /** OS / platform line when known. */
    readonly platform?: string;
    /** Language tag the UI is using. */
    readonly language?: string;
    /** Whether a Tuned account is signed in (never the email). */
    readonly accountSignedIn: boolean;
    readonly premium: boolean;
    /** Playlist counts only — never servers or logins. */
    readonly playlists?: number;
    readonly liveChannels?: number;
    readonly movies?: number;
    readonly shows?: number;
}

export interface ReportPayload {
    readonly install: string | null;
    readonly device: { readonly build: string; readonly kind: "tv" };
    readonly what: string;
    readonly crash: string;
    readonly log: string;
    readonly contact: string;
    readonly details: string;
}

/** Builds the JSON body Android's ProblemReport.sendLogsToTuned posts. */
export function buildLogsReport(opts: {
    logLines: readonly string[];
    details: DeviceReportBits;
    install?: string | null;
    what?: string;
}): ReportPayload {
    const details = formatDetails(opts.details).slice(0, DETAILS_CHARS);
    const log = opts.logLines.join("\n").slice(-LOG_CHARS);
    return {
        install: opts.install ?? null,
        device: { build: opts.details.build, kind: "tv" },
        what: (opts.what ?? "").trim().slice(0, WHAT_CHARS),
        crash: "",
        log,
        contact: "",
        details,
    };
}

export function formatDetails(d: DeviceReportBits): string {
    const lines = [
        "=== Tuned ===",
        `Version: ${d.version}`,
        `Build: ${d.build}`,
        `Premium: ${d.premium ? "yes" : "no"}`,
        `Account signed in: ${d.accountSignedIn ? "yes" : "no"}`,
        "",
        "=== Device ===",
        `Name: ${d.deviceName}`,
        d.platform ? `Platform: ${d.platform}` : null,
        d.language ? `Language: ${d.language}` : null,
        "",
        "=== Playlists ===",
        typeof d.playlists === "number" ? `Playlists: ${d.playlists}` : null,
        typeof d.liveChannels === "number" ? `Live channels: ${d.liveChannels}` : null,
        typeof d.movies === "number" ? `Movies: ${d.movies}` : null,
        typeof d.shows === "number" ? `Shows: ${d.shows}` : null,
    ];
    return lines.filter((l) => l !== null).join("\n");
}

/**
 * Posts a logs report to Tuned. Returns whether it arrived. A report needs words, a crash, details or a log
 * (devices/lib/admin/public.mjs).
 */
export async function sendLogsToTuned(
    fetch: Fetch,
    opts: {
        logLines: readonly string[];
        details: DeviceReportBits;
        install?: string | null;
        base?: string;
        what?: string;
    },
): Promise<boolean> {
    const site = (opts.base ?? ACCOUNT_BASE).replace(/\/+$/, "");
    if (!site) return false;
    const body = buildLogsReport(opts);
    if (!body.what && !body.crash && !body.details && !body.log) return false;
    try {
        const response = await fetch(`${site}/api/report`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        return response.ok;
    } catch {
        return false;
    }
}
