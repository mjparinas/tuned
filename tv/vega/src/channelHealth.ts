// Channel health on Vega: thin adapter over `@tuned/shared/channel-scan`'s ChannelHealthRunner.
// Subpath imports only — the @tuned/shared barrel pulls tuned-core, which Jest/Hermes cannot load.
import {
    ChannelHealthRunner as SharedChannelHealthRunner,
    filterDeadChannels as sharedFilterDeadChannels,
    serverFromAccountBody,
    type ScanChannel,
    type ScanLiveStats,
    type ScanResult,
    type ScanServer,
    type ScanSummary,
} from "@tuned/shared/channel-scan";
import { resolveMediaUrl } from "@tuned/shared/mediaserver";
import type { Fetch, KeyValueStore } from "@tuned/shared/platform";
import { log } from "./core/log";
import type { Channel, Login } from "./core/models";
import { accountUrl } from "./core/xtream";

export { isPlaceholder, scanEta } from "@tuned/shared/channel-scan";
export type { ScanSummary, ScanResult, ScanLiveStats };

export type ScanProgress = ScanLiveStats | null;

export function filterDeadChannels(
    channels: readonly Channel[],
    categories: ReadonlyMap<string, string>,
    dead: ReadonlySet<string>,
    hidePlaceholders: boolean,
): Channel[] {
    return sharedFilterDeadChannels(channels, (c) => categories.get(c.categoryId) ?? "", dead, hidePlaceholders);
}

export class ChannelHealthRunner extends SharedChannelHealthRunner {
    private readonly categoryName: (id: string) => string;

    constructor(
        kv: KeyValueStore,
        fetch: Fetch,
        deps: {
            login: () => Login | null;
            channels: () => Channel[];
            categoryName: (id: string) => string;
            playing: () => boolean;
            hidePlaceholders: () => boolean;
            hideDead: () => boolean;
            hideFailedOnPlay: () => boolean;
            resolveStalker?: (url: string) => Promise<string>;
        },
    ) {
        const resolveUrl = async (raw: string): Promise<string> => {
            if (raw.startsWith("stalker:") && deps.resolveStalker) return deps.resolveStalker(raw);
            const login = deps.login();
            if (login?.kind === "media") {
                return resolveMediaUrl(
                    fetch,
                    {
                        kind: "media",
                        product: login.product,
                        server: login.server,
                        username: login.username,
                        password: login.password,
                        guideUrl: login.guideUrl ?? "",
                        name: login.name ?? "",
                    },
                    raw,
                );
            }
            return raw;
        };
        const serverStatus = async (): Promise<ScanServer> => {
            const login = deps.login();
            if (!login) return "DOWN";
            if (login.kind !== "xtream") return "UNKNOWN";
            try {
                const response = await fetch(accountUrl(login.server, login.username, login.password), {
                    headers: { "User-Agent": "Tuned/TV" },
                });
                return serverFromAccountBody((await response.text()).slice(0, 64 * 1024), response.ok);
            } catch {
                return "DOWN";
            }
        };
        const internetUp = async (): Promise<boolean> => {
            try {
                const login = deps.login();
                if (login?.kind === "xtream") {
                    const response = await fetch(accountUrl(login.server, login.username, login.password), {
                        headers: { "User-Agent": "Tuned/TV" },
                    });
                    return response.status > 0;
                }
                const response = await fetch("https://www.tunedplayer.com/favicon.ico");
                return response.status > 0;
            } catch {
                return false;
            }
        };
        super(kv, fetch, {
            channels: () =>
                deps.channels().map((c) => ({
                    id: c.id,
                    name: c.name,
                    group: deps.categoryName(c.categoryId),
                    url: c.url,
                })),
            playing: deps.playing,
            hidePlaceholders: deps.hidePlaceholders,
            hideDead: deps.hideDead,
            hideFailedOnPlay: deps.hideFailedOnPlay,
            resolveUrl,
            serverStatus,
            internetUp,
            logInfo: (message) => log.info("Scan", message),
            logError: (message, error) => log.error("Scan", message, error),
        });
        this.categoryName = deps.categoryName;
    }

    override maybeHideAfterPlayFailure(channel: Channel | ScanChannel): Promise<void> {
        if ("group" in channel) return super.maybeHideAfterPlayFailure(channel);
        return super.maybeHideAfterPlayFailure({
            id: channel.id,
            name: channel.name,
            group: this.categoryName(channel.categoryId),
            url: channel.url,
        });
    }
}
