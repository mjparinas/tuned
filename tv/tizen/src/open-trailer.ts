// Opens a YouTube trailer on Samsung TVs (docs/decisions/tizen.md): stop any IPTV stream, then hand the id to
// YouTube's app (or the watch URL in the browser harness). Kept separate from trailer.ts so helper tests stay plain.
import { log } from "./log.ts";
import { stop } from "./player/controller.ts";
import { onTv } from "./tizen.ts";
import { type OpenTrailerResult, watchUrl, youtubeId, youtubePayload, YOUTUBE_APP_IDS } from "./trailer.ts";

type AppControlCtor = new (
    operation: string,
    uri: string | null,
    mime: string | null,
    category: string | null,
    data: unknown[] | null,
) => unknown;

type AppControlDataCtor = new (key: string, value: string[]) => unknown;

function application(): {
    launchAppControl(appControl: unknown, id: string | null, successCallback?: () => void, errorCallback?: (error: unknown) => void): void;
    launch(id: string, successCallback?: () => void, errorCallback?: (error: unknown) => void): void;
} | null {
    return window.tizen?.application ?? null;
}

function constructors(): { ApplicationControl: AppControlCtor; ApplicationControlData: AppControlDataCtor } | null {
    const tizen = window.tizen as
        | (NonNullable<typeof window.tizen> & {
              ApplicationControl?: AppControlCtor;
              ApplicationControlData?: AppControlDataCtor;
          })
        | undefined;
    if (!tizen?.ApplicationControl || !tizen.ApplicationControlData) return null;
    return { ApplicationControl: tizen.ApplicationControl, ApplicationControlData: tizen.ApplicationControlData };
}

function launchAppControl(appControl: unknown, id: string | null): Promise<boolean> {
    const app = application();
    if (!app) return Promise.resolve(false);
    return new Promise((resolve) => {
        try {
            app.launchAppControl(
                appControl,
                id,
                () => resolve(true),
                (error) => {
                    log("Trailer", `launchAppControl failed: ${String((error as Error)?.message ?? error)}`);
                    resolve(false);
                },
            );
        } catch (error) {
            log("Trailer", `launchAppControl threw: ${String((error as Error)?.message ?? error)}`);
            resolve(false);
        }
    });
}

function launchApp(id: string): Promise<boolean> {
    const app = application();
    if (!app) return Promise.resolve(false);
    return new Promise((resolve) => {
        try {
            app.launch(
                id,
                () => resolve(true),
                (error) => {
                    log("Trailer", `launch(${id}) failed: ${String((error as Error)?.message ?? error)}`);
                    resolve(false);
                },
            );
        } catch (error) {
            log("Trailer", `launch(${id}) threw: ${String((error as Error)?.message ?? error)}`);
            resolve(false);
        }
    });
}

/**
 * Opens the trailer the way Android does: hand the YouTube id to a compatible handler.
 * On the TV that is Samsung's YouTube app (PAYLOAD deep link, then a watch URL, then a plain launch).
 * In the browser harness it opens the watch URL in a new tab. Stops any IPTV stream first (one connection).
 */
export async function openYoutubeTrailer(rawId: string): Promise<OpenTrailerResult> {
    const id = youtubeId(rawId);
    if (!id) return { ok: false, reason: "bad-id" };

    try {
        await stop();
    } catch (error) {
        log("Trailer", `stop before trailer failed: ${String((error as Error)?.message ?? error)}`);
    }

    if (!onTv()) {
        try {
            const opened = window.open(watchUrl(id), "_blank", "noopener,noreferrer");
            if (!opened) return { ok: false, reason: "no-handler" };
            return { ok: true };
        } catch (error) {
            log("Trailer", `window.open failed: ${String((error as Error)?.message ?? error)}`);
            return { ok: false, reason: "no-handler" };
        }
    }

    const ctors = constructors();
    if (ctors) {
        for (const appId of YOUTUBE_APP_IDS) {
            const payload = new ctors.ApplicationControl("http://tizen.org/appcontrol/operation/default", null, null, null, [
                new ctors.ApplicationControlData("PAYLOAD", [youtubePayload(id)]),
            ]);
            if (await launchAppControl(payload, appId)) return { ok: true };
        }

        const view = new ctors.ApplicationControl("http://tizen.org/appcontrol/operation/view", watchUrl(id), null, null, null);
        if (await launchAppControl(view, null)) return { ok: true };
        for (const appId of YOUTUBE_APP_IDS) {
            if (await launchAppControl(view, appId)) return { ok: true };
        }
    }

    for (const appId of YOUTUBE_APP_IDS) {
        if (await launchApp(appId)) return { ok: true };
    }

    return { ok: false, reason: "no-handler" };
}
