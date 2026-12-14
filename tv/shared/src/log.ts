// Shared in-memory log and scrubber for the TV apps (docs/decisions/diagnostics.md, security.md).
// Aligned with Android's `:core/LogScrubber.kt`: strips Xtream stream paths, URL userinfo, secret query/key params,
// Bearer tokens, and any runtime-registered login secrets. Pure TypeScript with no tuned-core import. `@tuned/shared/log`.

const MASK = "•••";
const DEFAULT_MAX_LINES = 300;

const STREAM_PATH = /(\/(?:live|movie|series|timeshift)\/)[^/\s?#]+\/[^/\s?#]+\//gi;
const USER_INFO = /(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi;
const SECRET_PARAM = /(\b(?:username|user|password|pass|pwd|token|auth|api_key|apikey|key|access_token|mac)=)[^&\s#"']*/gi;
const BEARER = /(\bBearer\s+)[A-Za-z0-9._~+/=-]+/gi;

/** Strips logins, credentials, tokens and known secrets from text before logging. */
export function scrubLog(text: string, secrets?: Iterable<string>): string {
    let out = String(text);
    if (!out) return out;
    if (secrets) {
        for (const secret of secrets) {
            if (secret) out = out.split(secret).join(MASK);
        }
    }
    return out
        .replace(STREAM_PATH, `$1${MASK}/${MASK}/`)
        .replace(USER_INFO, `$1${MASK}@`)
        .replace(SECRET_PARAM, `$1${MASK}`)
        .replace(BEARER, `$1${MASK}`);
}

export type LogLevel = "I" | "W" | "E";

export interface AppLoggerOptions {
    maxLines?: number;
    formatLine?: (level: LogLevel, tag: string, scrubbed: string, now: Date) => string;
    onLine?: (level: LogLevel, line: string) => void;
}

function defaultFormatLine(level: LogLevel, tag: string, scrubbed: string, now: Date): string {
    return `${now.toISOString()} ${level} ${tag} ${scrubbed}`;
}

function formatError(error: unknown): string {
    if (error instanceof Error) return `: ${error.name}: ${error.message}`;
    if (error !== undefined) return `: ${String(error)}`;
    return "";
}

/**
 * Ring-buffered, secret-scrubbing app logger. Nothing here may throw: logging is the last thing that can fail.
 */
export class AppLogger {
    private readonly maxLines: number;
    private readonly formatLine: (level: LogLevel, tag: string, scrubbed: string, now: Date) => string;
    private readonly onLine?: (level: LogLevel, line: string) => void;
    private readonly buffer: string[] = [];
    private readonly secrets = new Set<string>();

    constructor(options: AppLoggerOptions = {}) {
        this.maxLines = options.maxLines ?? DEFAULT_MAX_LINES;
        this.formatLine = options.formatLine ?? defaultFormatLine;
        this.onLine = options.onLine;
    }

    /** A login to keep out of every line from now on, as typed and as it appears in a link. */
    addSecret(value: string | undefined | null): void {
        if (!value || value.length < 2) return;
        this.secrets.add(value);
        try {
            this.secrets.add(encodeURIComponent(value));
        } catch {
            // A lone surrogate can't be encoded; the raw value is still scrubbed.
        }
    }

    clearSecrets(): void {
        this.secrets.clear();
    }

    scrub(text: string): string {
        return scrubLog(text, this.secrets);
    }

    write(level: LogLevel, tag: string, message: string, error?: unknown): void {
        try {
            const scrubbed = this.scrub(message + formatError(error));
            const line = this.formatLine(level, tag, scrubbed, new Date());
            this.buffer.push(line);
            if (this.buffer.length > this.maxLines) {
                this.buffer.splice(0, this.buffer.length - this.maxLines);
            }
            this.onLine?.(level, line);
        } catch {
            // Nothing left to tell.
        }
    }

    info(tag: string, message: string): void {
        this.write("I", tag, message);
    }

    warn(tag: string, message: string, error?: unknown): void {
        this.write("W", tag, message, error);
    }

    error(tag: string, message: string, error?: unknown): void {
        this.write("E", tag, message, error);
    }

    lines(): readonly string[] {
        return [...this.buffer];
    }

    /** Runs `work`, logging and returning `fallback` when it throws, so a failure is never silent and never a crash. */
    async attempt<T>(tag: string, fallback: T, work: () => Promise<T>): Promise<T> {
        try {
            return await work();
        } catch (error) {
            this.error(tag, "failed", error);
            return fallback;
        }
    }

    /** Fire and forget, safely: the failure is logged and `onError` resets anything left busy. */
    launchSafely(tag: string, work: () => Promise<unknown>, onError?: (error: unknown) => void): void {
        work().catch((error) => {
            this.error(tag, "failed", error);
            try {
                onError?.(error);
            } catch (inner) {
                this.error(tag, "onError failed", inner);
            }
        });
    }
}
