// SharedChannels / SharedCatalog upload for Tizen. Kept out of the cold-start chunk so
// check-build's main index stays under the Chromium 69 budget (docs/decisions/tizen.md).
import { canShareChannels, hideLogin, uploadSharedChannels, type ShareChannelsResult } from "@tuned/shared/account-channels";
import { ACCOUNT_BASE, type TunedAccount } from "@tuned/shared/account";
import {
    canShareCatalog,
    uploadSharedCatalog,
    type CatalogMovie,
    type CatalogShow,
    type ShareCatalogResult,
} from "@tuned/shared/catalog-share";
import { gzipSync } from "fflate";
import type { Item, Programme } from "@tuned/shared";
import type { PlaylistLogin } from "@tuned/shared/login";
import type { CryptoLike, Fetch, Gzip, KeyValueStore, Log } from "@tuned/shared/platform";

export const gzipBytes: Gzip = async (bytes) => gzipSync(bytes);

function shareLoginOf(login: PlaylistLogin) {
    if (login.kind === "xtream") {
        return { kind: "xtream" as const, server: login.server, username: login.username, password: login.password };
    }
    if (login.kind === "m3u") {
        return { kind: "m3u" as const, url: login.url };
    }
    return null;
}

function hideFor(login: PlaylistLogin, url: string): string {
    if (login.kind === "xtream") return hideLogin(url, login.username, login.password);
    return url;
}

/** Live channels (+ guide) after a successful refresh, matching Android SharedChannels. */
export async function shareLiveFromItems(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gzip: Gzip;
    store: KeyValueStore;
    login: PlaylistLogin;
    channels: readonly Item[];
    programmes: readonly Programme[];
    base?: string;
    force?: boolean;
    log?: Log;
}): Promise<ShareChannelsResult> {
    if (!canShareChannels(deps.login.kind)) return "skipped";
    const shareLogin = shareLoginOf(deps.login);
    if (!shareLogin) return "skipped";
    const username = deps.login.kind === "xtream" ? deps.login.username : "";
    const password = deps.login.kind === "xtream" ? deps.login.password : "";
    const live = deps.channels.filter((c) => c.kind === "live");
    return uploadSharedChannels({
        access: {
            fetch: deps.fetch,
            base: deps.base ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            log: deps.log,
        },
        crypto: deps.crypto,
        gzip: deps.gzip,
        store: deps.store,
        login: shareLogin,
        channels: live.map((c) => ({
            name: c.name,
            group: c.group,
            logo: c.logo,
            tvgId: c.tvgId,
            number: c.number,
            url: hideLogin(c.url, username, password),
            region: c.region,
            adult: c.adult,
            androidId: c.androidId,
        })),
        guide: deps.programmes.map((p) => ({
            channelId: p.channel,
            start: p.start,
            stop: p.stop,
            title: p.title,
            genre: 0,
        })),
        force: deps.force,
    });
}

/** Movies and show cards with the backup run, matching Android SharedCatalog. */
export async function shareCatalogFromItems(deps: {
    account: TunedAccount;
    fetch: Fetch;
    crypto: CryptoLike;
    gzip: Gzip;
    store: KeyValueStore;
    login: PlaylistLogin;
    movies: readonly Item[];
    shows: readonly Item[];
    base?: string;
    force?: boolean;
    log?: Log;
}): Promise<ShareCatalogResult> {
    if (!canShareCatalog(deps.login.kind)) return "skipped";
    const shareLogin = shareLoginOf(deps.login);
    // File playlists can share VOD on Android; Tizen file logins aren't ShareLogin-shaped — skip.
    if (!shareLogin && deps.login.kind !== "file") return "skipped";
    if (!shareLogin) return "skipped";
    const movies: CatalogMovie[] = deps.movies
        .filter((m) => m.kind === "movie")
        .map((m) => ({
            name: m.name,
            group: m.group,
            logo: m.logo,
            url: hideFor(deps.login, m.url),
            region: m.region,
            adult: m.adult,
            androidId: m.androidId,
            year: m.year,
            added: m.added,
            rating: m.rating,
        }));
    const shows: CatalogShow[] = deps.shows.map((s) => ({
        name: s.showName ?? s.name,
        group: s.group,
        cover: s.logo,
        region: s.region,
        adult: s.adult,
        androidId: s.androidId,
        year: s.year,
        added: s.added,
        rating: s.rating,
        episodeHint: 0,
    }));
    return uploadSharedCatalog({
        access: {
            fetch: deps.fetch,
            base: deps.base ?? ACCOUNT_BASE,
            token: () => deps.account.token(),
            log: deps.log,
        },
        crypto: deps.crypto,
        gzip: deps.gzip,
        store: deps.store,
        login: shareLogin,
        movies,
        shows,
        force: deps.force,
    });
}
