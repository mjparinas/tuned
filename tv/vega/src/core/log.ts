// The app's log (docs/decisions/diagnostics.md): backed by `@tuned/shared/log`'s AppLogger, scrubbed of logins and
// kept in memory (the last 300 lines) for Report a problem.
import { AppLogger } from "@tuned/shared/log";

const logger = new AppLogger({
    onLine: (level, line) => {
        if (level === "E") console.warn(line);
    },
});

export const addSecret = (value: string | undefined | null): void => logger.addSecret(value);
export const clearSecrets = (): void => logger.clearSecrets();
export const scrub = (text: string): string => logger.scrub(text);

export const log = {
    info: (tag: string, message: string) => logger.info(tag, message),
    warn: (tag: string, message: string, error?: unknown) => logger.warn(tag, message, error),
    error: (tag: string, message: string, error?: unknown) => logger.error(tag, message, error),
    lines: (): readonly string[] => logger.lines(),
};

export const attempt = <T>(tag: string, fallback: T, work: () => Promise<T>): Promise<T> => logger.attempt(tag, fallback, work);

export const launchSafely = (tag: string, work: () => Promise<unknown>, onError?: (error: unknown) => void): void =>
    logger.launchSafely(tag, work, onError);
