// For you (docs/decisions/home.md): a hero and personal shelves, so opening Tuned offers something to watch without
// picking Live TV, Movies or Shows first. Shelves come from the TV first (Continue watching, New for you, live events,
// favourites, popular by rating); Trakt's watchlist, TMDB's trending and Because you watched… are matched into the
// playlist once the first screen has settled, and only titles the playlist has are shown. Nothing here previews a
// stream. The remote starts on More info; left and right move the hero, as on Android TV.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { core, type Item } from "@tuned/shared";
import { sportKind, type LiveEvent } from "@tuned/shared/events";
import { SPORT_COLOURS, SPORT_ICON_PATHS } from "@tuned/shared/sport-icons";
import { FOR_YOU_WORDS, type ForYouWords } from "@tuned/shared/for-you-strings";
import {
    FOR_YOU_SHELF,
    heroFor,
    heroStep,
    networkShelves,
    newForYouShows,
    NO_NETWORK_SHELVES,
    popularTitles,
    wantsNetwork,
    type HeroBadge,
    type NetworkShelves,
} from "@tuned/shared/for-you";
import { HERO_ADVANCE_MS } from "@tuned/shared/hero-picks";
import { newEpisodeCount } from "@tuned/shared/seen";
import type { Details } from "@tuned/shared/tmdb";
import { favourites, shows } from "../app.ts";
import { continueItems } from "../browse.ts";
import { tunable } from "../events-list.ts";
import { focusStart, remotePlacedByApp } from "../focus.ts";
import { log } from "../log.ts";
import { play } from "../player/controller.ts";
import { trakt } from "../services.ts";
import { useStore } from "../state.ts";
import { language, t } from "../strings.ts";
import { tmdb, tmdbRatings } from "../tmdb-client.ts";
import { buildEvents, liveEvents, reminderOn, toggleEventReminder, tuneEvent } from "../tune.ts";
import { seenList, watchingList } from "../watching.ts";
import { useItems } from "./library.ts";
import { open, setTab, useKeys, type Tab } from "./nav.ts";
import { FadeImg, Logo } from "./parts.tsx";
import { Poster } from "./poster.tsx";

/** Network work waits this long after For you is drawn (QuietStart), as the app's own background work does. */
const QUIET_MS = 1500;

const words = (): ForYouWords => FOR_YOU_WORDS[language];

const nameOf = (item: Item) => (item.kind === "series" ? (item.showName ?? item.name) : item.name);
/** "The Long Field (2021)" shows as its name. */
const shown = (item: Item) => nameOf(item).replace(/\s*[([]((19|20)\d{2})[)\]]\s*$/, "") || nameOf(item);

function openTitle(item: Item): void {
    open(item.kind === "series" ? { name: "show", item } : { name: "movie", item });
}

function inOrder(ids: readonly string[], items: readonly Item[]): Item[] {
    const byId = new Map(items.map((i) => [i.id, i]));
    return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Things to do with a shelf's last card: open the tab or screen with everything in it. */
type ViewAll = Tab | "events";

export function ForYou(props: { height: number }) {
    const w = words();
    const movies = useItems("movie");
    const series = useItems("series");
    const live = useItems("live");
    const favs = useStore(favourites);
    const watched = useStore(watchingList);
    const seen = useStore(seenList);
    const ratings = useStore(tmdbRatings);
    const events = useStore(liveEvents);
    const [now, setNow] = useState(Date.now());
    const [net, setNet] = useState<NetworkShelves<Item>>(NO_NETWORK_SHELVES);
    const [details, setDetails] = useState<Record<string, Details | null>>({});
    const [quiet, setQuiet] = useState(false);
    const root = useRef<HTMLDivElement>(null);

    const showList = useMemo(() => shows(series.items), [series.items]);
    const episodeIdsByShow = useMemo(() => {
        const map = new Map<string, string[]>();
        for (const item of series.items) {
            if (item.url.startsWith("xtream-series:") || item.url.startsWith("m3u-show:")) continue;
            const key = core.showKey(item.showName ?? item.name);
            const list = map.get(key) ?? [];
            list.push(item.id);
            map.set(key, list);
        }
        return map;
    }, [series.items]);
    const favIds = useMemo(() => [...favs], [favs]);
    const shelves = useMemo(() => {
        const watching = continueItems([...movies.items, ...showList], watched);
        const seenIds = new Set<string>();
        const continuing = watching.filter((i) => !seenIds.has(i.id) && !!seenIds.add(i.id)).slice(0, FOR_YOU_SHELF);
        const rating = (i: Item) => ratings[i.id] ?? i.rating;
        return {
            continuing,
            newForYou: newForYouShows(
                showList,
                (item) => episodeIdsByShow.get(core.showKey(item.showName ?? item.name)) ?? [],
                (item) => core.showKey(item.showName ?? item.name),
                seen,
            ),
            channels: inOrder(favIds, live.items).slice(0, FOR_YOU_SHELF),
            favouriteMovies: inOrder(favIds, movies.items).slice(0, FOR_YOU_SHELF),
            favouriteShows: inOrder(favIds, showList).slice(0, FOR_YOU_SHELF),
            popularMovies: popularTitles(movies.items, rating),
            popularShows: popularTitles(showList, rating),
        };
    }, [movies.items, showList, live.items, favIds, watched, ratings, seen, episodeIdsByShow]);
    const hero = useMemo(
        () =>
            heroFor(
                {
                    watching: shelves.continuing,
                    favouriteMovies: shelves.favouriteMovies,
                    favouriteShows: shelves.favouriteShows,
                    popularMovies: shelves.popularMovies,
                    popularShows: shelves.popularShows,
                },
                (i) => i.id,
                (i) => !!i.logo,
            ),
        [shelves],
    );
    const loading = movies.loading || series.loading || live.loading;

    // QuietStart: the shelves above come from the TV; the network, and reading the guide for events, wait a moment.
    useEffect(() => {
        const id = setTimeout(() => setQuiet(true), QUIET_MS);
        const tick = setInterval(() => setNow(Date.now()), 60_000);
        return () => {
            clearTimeout(id);
            clearInterval(tick);
        };
    }, []);
    useEffect(() => {
        if (!quiet) return;
        void buildEvents().catch((e: unknown) => log("ForYou", String(e)));
    }, [quiet, now]);
    useEffect(() => {
        if (!quiet || loading) return;
        let live = true;
        void (async () => {
            const network = { trakt, tmdb };
            if (!(await wantsNetwork(network))) return;
            const got = await networkShelves(
                network,
                {
                    movies: movies.items,
                    shows: showList,
                    id: (i) => i.id,
                    name: nameOf,
                    year: (i) => i.year,
                },
                {
                    watching: shelves.continuing,
                    favouriteMovies: shelves.favouriteMovies,
                    favouriteShows: shelves.favouriteShows,
                    isShow: (i) => i.kind === "series",
                    knownId: async (i) => {
                        const cached = details[i.id];
                        if (cached?.tmdbId) return cached.tmdbId;
                        return tmdb.knownId(i.kind === "series" ? "show" : "movie", nameOf(i), i.year);
                    },
                },
            );
            if (live) setNet(got);
        })().catch((e: unknown) => log("ForYou", String(e)));
        return () => {
            live = false;
        };
    }, [quiet, loading, movies.items, showList, shelves.continuing, shelves.favouriteMovies, shelves.favouriteShows]);
    // The hero's wide pictures and summaries from TMDB, from the TV's cache first, once the screen has settled.
    useEffect(() => {
        if (!quiet || !tmdb.enabled) return;
        let live = true;
        for (const pick of hero) {
            const item = pick.item;
            if (item.id in details) continue;
            void tmdb
                .details(item.kind === "series" ? "show" : "movie", nameOf(item), item.year)
                .catch(() => null)
                .then((d) => live && setDetails((all) => ({ ...all, [item.id]: d })));
        }
        return () => {
            live = false;
        };
    }, [quiet, hero]);

    // The remote starts on More info (or the first card) once the shelves are read, unless the person already moved it.
    // Asked again as shelves fill in (events and the network come after QuietStart), since a first download can end with
    // nothing on For you yet to land on, leaving the remote on the rail where the app put it.
    useEffect(() => {
        if (loading) return;
        const id = requestAnimationFrame(() => {
            const current = document.activeElement as HTMLElement | null;
            const nowhere = !current || current === document.body || !current.isConnected;
            if (root.current && (nowhere || (current?.closest(".rail") && remotePlacedByApp()))) focusStart(root.current);
        });
        return () => cancelAnimationFrame(id);
    }, [loading, hero, events, net]);

    if (loading) return <div class="for-you for-you-loading" style={{ height: `${props.height}px` }} aria-busy="true" />;
    const todays = events.filter((e) => e.stop > now).slice(0, FOR_YOU_SHELF);
    const empty =
        !hero.length &&
        !todays.length &&
        !shelves.channels.length &&
        !shelves.newForYou.length &&
        !net.watchlist.length &&
        !net.becauseYouWatched.length &&
        !net.trendingMovies.length &&
        !net.trendingShows.length;
    return (
        <div ref={root} class="for-you" style={{ height: `${props.height}px` }}>
            {hero.length ? <Hero picks={hero} details={details} w={w} /> : null}
            {empty ? <p class="empty">{w.empty}</p> : null}
            <TitleShelf title={t.continueWatching} items={shelves.continuing} progress={watched} start={!hero.length} />
            <NewForYouShelf items={shelves.newForYou} episodeIdsByShow={episodeIdsByShow} seen={seen} w={w} />
            <EventShelf title={w.liveEvents} events={todays} now={now} w={w} />
            <ChannelShelf title={w.favouriteChannels} items={shelves.channels} w={w} />
            <TitleShelf title={w.favouriteMovies} items={shelves.favouriteMovies} more="movie" w={w} />
            <TitleShelf title={w.favouriteShows} items={shelves.favouriteShows} more="series" w={w} />
            {net.becauseYouSeed && net.becauseYouWatched.length ? (
                <TitleShelf title={w.becauseYouWatched(net.becauseYouSeed)} items={net.becauseYouWatched} />
            ) : null}
            <TitleShelf title={w.watchlist} items={net.watchlist} />
            <TitleShelf title={w.trendingMovies} items={net.trendingMovies} more="movie" w={w} />
            <TitleShelf title={w.trendingShows} items={net.trendingShows} more="series" w={w} />
            <TitleShelf title={w.popularMovies} items={shelves.popularMovies} more="movie" w={w} />
            <TitleShelf title={w.popularShows} items={shelves.popularShows} more="series" w={w} />
        </div>
    );
}

const BADGES: Record<HeroBadge, (w: ForYouWords) => string> = {
    continue: (w) => w.heroContinue,
    favourite: (w) => w.heroFavourite,
    popular: (w) => w.heroPopular,
};

function Hero(props: { picks: { item: Item; badge: HeroBadge }[]; details: Record<string, Details | null>; w: ForYouWords }) {
    const [page, setPage] = useState(0);
    const [moved, setMoved] = useState(false);
    const more = useRef<HTMLButtonElement>(null);
    const count = props.picks.length;
    const at = Math.min(page, count - 1);
    const pick = props.picks[at];
    // About every six seconds to the next, until the remote moves it.
    useEffect(() => {
        if (moved || count < 2) return;
        const id = setTimeout(() => setPage((p) => heroStep(p, 1, count)), HERO_ADVANCE_MS);
        return () => clearTimeout(id);
    }, [page, moved, count]);
    useKeys((press) => {
        if (document.activeElement !== more.current) return false;
        if (press.action !== "left" && press.action !== "right") return false;
        setMoved(true);
        setPage((p) => heroStep(p, press.action === "right" ? 1 : -1, count));
        return true;
    });
    if (!pick) return null;
    const d = props.details[pick.item.id] ?? null;
    const image = d?.backdrop ?? d?.poster ?? pick.item.logo;
    const year = d?.year ?? pick.item.year;
    const rating = d?.rating ?? pick.item.rating;
    const line = [year ? String(year) : null, rating ? `★ ${rating.toFixed(1)}` : null].filter(Boolean).join(" · ");
    return (
        <section class="hero" aria-roledescription="carousel" aria-label={props.w.heroPage(at + 1, count)}>
            {image ? <HeroImage key={image} src={image} wide={!!d?.backdrop} /> : null}
            <div class="hero-shade" aria-hidden="true" />
            <div class="hero-text">
                <span class="hero-badge">{BADGES[pick.badge](props.w)}</span>
                <h1 class="hero-title">{shown(pick.item)}</h1>
                {line ? <p class="hero-line muted">{line}</p> : null}
                {d?.overview ? <p class="hero-overview">{d.overview}</p> : null}
                <div class="hero-actions">
                    <button
                        ref={more}
                        type="button"
                        class="button primary"
                        data-focus
                        data-start
                        aria-label={`${props.w.moreInfo}: ${shown(pick.item)}`}
                        onClick={() => openTitle(pick.item)}
                    >
                        {props.w.moreInfo}
                    </button>
                    {count > 1 ? (
                        <div class="hero-dots" aria-hidden="true">
                            {props.picks.map((p, i) => (
                                <span key={p.item.id} class={i === at ? "dot on" : "dot"} />
                            ))}
                        </div>
                    ) : null}
                </div>
            </div>
        </section>
    );
}

function HeroImage(props: { src: string; wide: boolean }) {
    const [failed, setFailed] = useState(false);
    if (failed) return null;
    return <FadeImg class={props.wide ? "hero-image" : "hero-image poster-only"} src={props.src} onError={() => setFailed(true)} />;
}

function Shelf(props: { title: string; children: ComponentChildren }) {
    return (
        <section class="shelf">
            <h2 class="shelf-title">{props.title}</h2>
            <div class="shelf-track" data-row>
                {props.children}
            </div>
        </section>
    );
}

function MoreCard(props: { to: ViewAll; w: ForYouWords; kind: "poster" | "wide" }) {
    return (
        <button
            type="button"
            class={`shelf-card more ${props.kind}`}
            data-focus
            onClick={() => (props.to === "events" ? open({ name: "events" }) : setTab(props.to))}
        >
            <span>{props.w.viewAll}</span>
        </button>
    );
}

function NewForYouShelf(props: {
    items: readonly Item[];
    episodeIdsByShow: Map<string, string[]>;
    seen: readonly { itemId: string; showKey: string }[];
    w: ForYouWords;
}) {
    if (!props.items.length) return null;
    return (
        <Shelf title={props.w.newForYou}>
            {props.items.map((item) => {
                const key = core.showKey(item.showName ?? item.name);
                const ids = props.episodeIdsByShow.get(key) ?? [];
                const n = newEpisodeCount(key, ids, props.seen);
                const subtitle = n > 0 ? t.newEpisodes(n) : null;
                return (
                    <button
                        key={item.id}
                        type="button"
                        class="shelf-card poster"
                        data-focus
                        aria-label={subtitle ? `${shown(item)}, ${subtitle}` : shown(item)}
                        onClick={() => openTitle(item)}
                    >
                        <Poster item={item} subtitle={subtitle} />
                    </button>
                );
            })}
            <MoreCard to="series" w={props.w} kind="poster" />
        </Shelf>
    );
}

function TitleShelf(props: {
    title: string;
    items: readonly Item[];
    more?: Tab;
    w?: ForYouWords;
    progress?: readonly { titleId: string; at: number; length: number }[];
    start?: boolean;
}) {
    const progress = useMemo(() => {
        const map = new Map<string, number>();
        for (const p of props.progress ?? []) if (!map.has(p.titleId) && p.length > 0) map.set(p.titleId, p.at / p.length);
        return map;
    }, [props.progress]);
    if (!props.items.length) return null;
    return (
        <Shelf title={props.title}>
            {props.items.map((item, i) => (
                <button
                    key={item.id}
                    type="button"
                    class="shelf-card poster"
                    data-focus
                    data-start={props.start && i === 0 ? "" : undefined}
                    aria-label={shown(item)}
                    onClick={() => openTitle(item)}
                >
                    <Poster item={item} progress={progress.get(item.id)} />
                </button>
            ))}
            {props.more && props.w ? <MoreCard to={props.more} w={props.w} kind="poster" /> : null}
        </Shelf>
    );
}

function ChannelShelf(props: { title: string; items: readonly Item[]; w: ForYouWords }) {
    if (!props.items.length) return null;
    return (
        <Shelf title={props.title}>
            {props.items.map((item) => (
                <button
                    key={item.id}
                    type="button"
                    class="shelf-card wide channel-card"
                    data-focus
                    aria-label={item.name}
                    onClick={() => void play(item, props.items)}
                >
                    <Logo item={item} size={96} />
                    <span class="card-name">{item.name}</span>
                </button>
            ))}
            <MoreCard to="live" w={props.w} kind="wide" />
        </Shelf>
    );
}

function clockOf(ms: number): string {
    try {
        return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    } catch {
        const date = new Date(ms);
        return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
    }
}

function EventSportGlyph(props: { title: string }) {
    const sport = sportKind(props.title);
    const look = SPORT_COLOURS[sport];
    return (
        <span class="event-glyph" aria-hidden="true" style={{ color: look.glyph, background: look.tile }}>
            <svg viewBox="0 0 24 24" width={48} height={48} focusable="false">
                <path fill="currentColor" d={SPORT_ICON_PATHS[sport]} />
            </svg>
        </span>
    );
}

function EventShelf(props: { title: string; events: readonly LiveEvent[]; now: number; w: ForYouWords }) {
    if (!props.events.length) return null;
    return (
        <Shelf title={props.title}>
            {props.events.map((event) => {
                const onNow = event.timeKnown && event.start <= props.now && props.now < event.stop;
                const canTune = tunable(event, props.now);
                const reminded = !canTune && reminderOn(event.channels[0] ?? "", event.start);
                const when = onNow ? t.onAir : event.timeKnown ? clockOf(event.start) : t.noTime;
                const action = canTune ? t.autoTune : reminded ? t.reminderSet : t.remindMe;
                return (
                    <button
                        key={event.key + event.start}
                        type="button"
                        class="shelf-card wide event-card"
                        data-focus
                        aria-label={`${event.title}, ${when}, ${t.onChannels(event.channels.length)}, ${action}`}
                        onClick={() => {
                            if (canTune) void tuneEvent(event.title, event.channels);
                            else void toggleEventReminder(event);
                        }}
                    >
                        <EventSportGlyph title={event.title} />
                        <span class={onNow ? "when live" : "when"}>{when}</span>
                        <span class="card-name">{event.title}</span>
                        <span class="muted small">{canTune ? action : `🔔 ${action}`}</span>
                    </button>
                );
            })}
            <MoreCard to="events" w={props.w} kind="wide" />
        </Shelf>
    );
}
