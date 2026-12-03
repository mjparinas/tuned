// Smart Hub Personal Preview: Continue watching and favourite channels on the Samsung home row
// (docs/decisions/tizen.md, tv-parity.md). The foreground writes JSON into wgt-private; a background
// service calls webapis.preview.setPreviewData. Tile OK sends PAYLOAD action_data back into the app.
import type { Item } from "@tuned/shared";
import { continueItems } from "./browse.ts";
import { favourites, kindItems, ready, shows } from "./app.ts";
import { buildHubPreview, HUB_MAX_TILES, parseHubPayload, type HubAction, type HubPreview } from "./hub-preview-data.ts";
import { log, safely } from "./log.ts";
import { play } from "./player/controller.ts";
import { open } from "./ui/nav.ts";
import { onTv } from "./tizen.ts";
import { t } from "./strings.ts";
import { watchingList } from "./watching.ts";

export { buildHubPreview, parseHubPayload } from "./hub-preview-data.ts";
export type { HubAction, HubPreview, HubTile } from "./hub-preview-data.ts";

const SERVICE_ID = "TunedPlayr.Tuned.service";
const PREVIEW_FILE = "hub-preview.json";
const PRIVATE_DIR = "wgt-private";
const DELAY_MS = 3_000;

let timer: ReturnType<typeof setTimeout> | null = null;
let wired = false;

/** Starts listening and pushes the first preview a few seconds after the first screen is up. */
export function startHubPreview(): void {
    if (wired) return;
    wired = true;
    watchingList.subscribe(() => scheduleHubPreview());
    favourites.subscribe(() => scheduleHubPreview());
    ready.subscribe((isReady) => {
        if (isReady) scheduleHubPreview();
    });
    window.addEventListener("appcontrol", () => void handleHubLaunch());
    void handleHubLaunch();
}

/** Clears Smart Hub tiles (sign-out / playlist wipe). */
export function clearHubPreview(): void {
    if (timer) {
        clearTimeout(timer);
        timer = null;
    }
    void pushPreview({ sections: [] });
}

function scheduleHubPreview(): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
        timer = null;
        void refreshHubPreview();
    }, DELAY_MS);
}

async function refreshHubPreview(): Promise<void> {
    await safely(
        "HubPreview",
        async () => {
            const watched = watchingList.get();
            const [movies, series, live] = await Promise.all([kindItems("movie"), kindItems("series"), kindItems("live")]);
            // titleId points at the movie id or the show stand-in's id (browse.showTitleId).
            const continueWatching = [...continueItems(movies, watched), ...continueItems(shows(series), watched)].slice(0, HUB_MAX_TILES);
            const seen = new Set<string>();
            const uniqueContinue = continueWatching.filter((item) => {
                if (seen.has(item.id)) return false;
                seen.add(item.id);
                return true;
            });
            const favIds = [...favourites.get()];
            const byId = new Map(live.map((c) => [c.id, c]));
            const orderedFavs = favIds
                .flatMap((id) => {
                    const item = byId.get(id);
                    return item ? [item] : [];
                })
                .slice(0, HUB_MAX_TILES);
            const preview = buildHubPreview({
                continueWatching: uniqueContinue,
                favourites: orderedFavs,
                continueTitle: t.continueWatching,
                favouritesTitle: t.favourites,
            });
            await pushPreview(preview);
        },
        undefined,
    );
}

async function pushPreview(preview: HubPreview): Promise<void> {
    if (!onTv()) return;
    await writePreviewFile(JSON.stringify(preview));
    launchPreviewService();
}

function writePreviewFile(text: string): Promise<void> {
    return new Promise((resolve) => {
        const tizen = window.tizen as
            | {
                  filesystem?: {
                      resolve(
                          path: string,
                          ok: (dir: {
                              resolve(name: string): { openStream(mode: string, ok: (s: Stream) => void, fail: () => void): void };
                              createFile(name: string): { openStream(mode: string, ok: (s: Stream) => void, fail: () => void): void };
                          }) => void,
                          fail: () => void,
                          mode: string,
                      ): void;
                  };
              }
            | undefined;
        type Stream = { write(data: string): void; close(): void };
        const fs = tizen?.filesystem;
        if (!fs) {
            resolve();
            return;
        }
        fs.resolve(
            PRIVATE_DIR,
            (dir) => {
                let file: { openStream(mode: string, ok: (s: Stream) => void, fail: () => void): void };
                try {
                    file = dir.resolve(PREVIEW_FILE);
                } catch {
                    try {
                        file = dir.createFile(PREVIEW_FILE);
                    } catch (error) {
                        log("HubPreview", `Couldn't create preview file: ${String((error as Error)?.message ?? error)}`);
                        resolve();
                        return;
                    }
                }
                file.openStream(
                    "w",
                    (stream) => {
                        try {
                            stream.write(text);
                        } catch (error) {
                            log("HubPreview", `Couldn't write preview file: ${String((error as Error)?.message ?? error)}`);
                        }
                        stream.close();
                        resolve();
                    },
                    () => resolve(),
                );
            },
            () => resolve(),
            "rw",
        );
    });
}

function launchPreviewService(): void {
    const app = window.tizen?.application;
    const ApplicationControl = window.tizen?.ApplicationControl;
    const ApplicationControlData = window.tizen?.ApplicationControlData;
    if (!app || !ApplicationControl || !ApplicationControlData) return;
    try {
        app.launchAppControl(
            new ApplicationControl("http://tizen.org/appcontrol/operation/pick", null, null, null, [
                new ApplicationControlData("caller", ["Tuned"]),
            ]),
            SERVICE_ID,
            undefined,
            (error) => log("HubPreview", `Couldn't launch preview service: ${String((error as Error)?.message ?? error)}`),
        );
    } catch (error) {
        log("HubPreview", `launchAppControl threw: ${String((error as Error)?.message ?? error)}`);
    }
}

async function handleHubLaunch(): Promise<void> {
    if (!onTv()) return;
    await safely(
        "HubPreview",
        async () => {
            const action = readLaunchAction();
            if (!action) return;
            const item = await findItem(action);
            if (!item) {
                log("HubPreview", `No catalogue row for Smart Hub tile ${action.kind}:${action.id}`);
                return;
            }
            if (action.kind === "live") {
                await play(item, [item]);
                return;
            }
            open(action.kind === "movie" ? { name: "movie", item } : { name: "show", item });
        },
        undefined,
    );
}

function readLaunchAction(): HubAction | null {
    try {
        type AppControlData = { key: string; value: string[] };
        const app = (
            window as unknown as {
                tizen?: {
                    application?: {
                        getCurrentApplication(): {
                            getRequestedAppControl?: () => { appControl?: { data?: AppControlData[]; operation?: string } };
                        };
                    };
                };
            }
        ).tizen?.application?.getCurrentApplication();
        const control = app?.getRequestedAppControl?.()?.appControl;
        const data = control?.data;
        if (!data?.length) return null;
        const payload = data.find((d) => d.key === "PAYLOAD")?.value?.[0];
        if (payload) return parseHubPayload(payload);
        const direct = data.find((d) => d.key === "action_data")?.value?.[0];
        if (direct) return parseHubPayload(direct);
        return null;
    } catch {
        return null;
    }
}

async function findItem(action: HubAction): Promise<Item | null> {
    if (action.kind === "live") {
        const live = await kindItems("live");
        return live.find((i) => i.id === action.id) ?? null;
    }
    if (action.kind === "movie") {
        const movies = await kindItems("movie");
        return movies.find((i) => i.id === action.id) ?? null;
    }
    const series = await kindItems("series");
    return shows(series).find((i) => i.id === action.id) ?? series.find((i) => i.id === action.id) ?? null;
}
