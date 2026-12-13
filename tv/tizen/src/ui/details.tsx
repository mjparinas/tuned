// A movie's page (Play, or Resume where it was left, Trailer, Favourite, Mark watched) and a show's (its seasons and
// episodes, with the episode's real name from TMDB when the build has a key, else the playlist's). Watched checks and
// New badges match Android TV. Summary, genres, running time, rating, backdrop, title logo and cast fill in once TMDB answers; the
// playlist's own details stay up meanwhile (player.md). Trailer opens the official YouTube app (or the watch URL in the
// browser harness); never AVPlay (tizen.md).
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import type { LibrarySource } from "@tuned/shared/library-copies";
import { LIBRARY_COPIES_WORDS } from "@tuned/shared/library-copies-strings";
import { genreMaskFromMeta } from "@tuned/shared/title-genre";
import type { Details, EpisodeInfo, Person } from "@tuned/shared/tmdb";
import { episodeArt, formatImdbVotes, runtimeText } from "@tuned/shared/tmdb";
import { episodesOf, favourites, kindItems, switchPlaylist } from "../app.ts";
import { filmSources } from "../library-sources.ts";
import { toggleFavourite } from "../my-lists.ts";
import { openYoutubeTrailer } from "../open-trailer.ts";
import { play, savedPosition } from "../player/controller.ts";
import { useStore } from "../state.ts";
import { clock, language, t } from "../strings.ts";
import { keepGenreMask, keepRating, tmdb } from "../tmdb-client.ts";
import { youtubeId } from "../trailer.ts";
import { markShowOpened, setWatched, watchedIds } from "../watching.ts";
import { LazyAddToList } from "./lazy-add-to-list.tsx";
import { VirtualList } from "./lists.tsx";
import { open } from "./nav.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { Poster } from "./poster.tsx";
import { SourcePicker } from "./source-picker.tsx";
import { TitleArt } from "./title-art.tsx";

const copyWords = LIBRARY_COPIES_WORDS[language];

function FavouriteButton(props: { item: Item }) {
    const favs = useStore(favourites);
    const on = favs.has(props.item.id);
    return <Button label={on ? t.unfavourite : t.favourite} onClick={() => void toggleFavourite(props.item)} />;
}

/** Opens YouTube for the trailer (Android's ACTION_VIEW). Hidden when TMDB has no usable id. */
function TrailerButton(props: { videoId: string }) {
    const id = youtubeId(props.videoId);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    if (!id) return null;
    return (
        <>
            <Button
                label={t.trailer}
                busy={busy}
                onClick={() => {
                    setBusy(true);
                    setFailed(false);
                    void openYoutubeTrailer(id).then((result) => {
                        setBusy(false);
                        if (!result.ok) setFailed(true);
                    });
                }}
            />
            {failed ? (
                <p class="muted" style={{ flexBasis: "100%", margin: 0 }}>
                    {t.trailerFailed}
                </p>
            ) : null}
        </>
    );
}

function useDetails(item: Item, kind: "movie" | "show") {
    const [details, setDetails] = useState<Details | null>(null);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (!tmdb.enabled) return;
        let live = true;
        setBusy(true);
        setFailed(false);
        setDetails(null);
        void tmdb
            .details(kind, item.showName ?? item.name, item.year)
            .then((found) => {
                if (!live) return;
                setDetails(found);
                keepRating(item.id, found?.rating ?? null);
                if (found) keepGenreMask(item.id, genreMaskFromMeta(found.genreIds, found.genres));
            })
            .catch(() => {
                if (live) setFailed(true);
            })
            .finally(() => {
                if (live) setBusy(false);
            });
        return () => {
            live = false;
        };
    }, [item.id, item.name, item.year, item.showName, kind]);
    return { details, busy, failed };
}

function Meta(props: { item: Item; details: Details | null }) {
    const d = props.details;
    const hasScores = d && (d.tomatoMeter != null || d.popcornMeter != null || d.imdbRating != null);
    const rating = hasScores ? null : (d?.rating ?? props.item.rating);
    const year = props.item.year ?? d?.year;
    const genres = d?.genres.length ? d.genres.slice(0, 3).join(", ") : props.item.group;
    const line = [d?.certification, year, rating ? t.rating(rating) : null, runtimeText(d?.runtime), genres].filter(Boolean).join(" · ");
    const scores = scoreLine(d);
    if (!line && !scores) return null;
    return (
        <>
            {line ? <p class="muted">{line}</p> : null}
            {scores ? <p class="muted scores">{scores}</p> : null}
        </>
    );
}

function scoreLine(details: Details | null): string | null {
    if (!details) return null;
    const parts: string[] = [];
    if (details.tomatoMeter != null) parts.push(`Tomatometer ${details.tomatoMeter}%`);
    if (details.popcornMeter != null) parts.push(`Popcornmeter ${details.popcornMeter}%`);
    if (details.imdbRating != null) {
        const votes = formatImdbVotes(details.imdbVotes);
        parts.push(votes ? `IMDb ${details.imdbRating} (${votes})` : `IMDb ${details.imdbRating}`);
    }
    return parts.length ? parts.join(" · ") : null;
}

function Plot(props: { details: Details | null }) {
    return props.details?.overview ? <p class="plot">{props.details.overview}</p> : null;
}

function DetailsStatus(props: { busy: boolean; failed: boolean }) {
    if (!tmdb.enabled) return null;
    if (props.busy)
        return (
            <p class="muted">
                <Spinner small /> {t.gettingDetails}
            </p>
        );
    return props.failed ? <p class="muted">{t.detailsFailed}</p> : null;
}

function Cast(props: { details: Details | null }) {
    const cast = (props.details?.cast ?? []).slice(0, 8);
    if (!cast.length) return null;
    const openPerson = (person: Person) => open({ name: "person", personId: person.id, personName: person.name });
    return (
        <div class="cast" aria-label={`${t.cast}: ${cast.map((person) => person.name).join(", ")}`}>
            <div class="cast-label">{t.cast}</div>
            <div class="cast-row" data-row>
                {cast.map((person) => (
                    <button
                        type="button"
                        class="cast-person"
                        key={person.id}
                        data-focus
                        aria-label={t.personOpen(person.name)}
                        onClick={() => openPerson(person)}
                    >
                        {person.photo ? <img src={person.photo} alt="" /> : <div class="cast-photo">{person.name.slice(0, 1)}</div>}
                        <span>{person.name}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}

function Backdrop(props: { url: string | null }) {
    if (!props.url) return null;
    return <div class="backdrop" style={{ backgroundImage: `url("${props.url}")` }} />;
}

export function FilmPage(props: { item: Item }) {
    const [resumeAt, setResumeAt] = useState(0);
    const [adding, setAdding] = useState(false);
    const [sources, setSources] = useState<LibrarySource[] | null>(null);
    const [playFrom, setPlayFrom] = useState(0);
    const [playBusy, setPlayBusy] = useState(false);
    const [switching, setSwitching] = useState<string | null>(null);
    const done = useStore(watchedIds);
    const watched = done.has(props.item.id);
    const { details, busy, failed } = useDetails(props.item, "movie");
    useEffect(() => {
        void savedPosition(props.item).then(setResumeAt);
    }, [props.item.id, watched]);
    const item = props.item;

    const playItem = async (target: Item, from: number) => {
        setPlayBusy(false);
        setSwitching(null);
        setSources(null);
        await play(target, [target], from);
    };

    const resolveAndPlay = async (from: number) => {
        setPlayBusy(true);
        setPlayFrom(from);
        try {
            const found = await filmSources(item);
            if (found.length <= 1) {
                const only = found[0];
                if (!only || only.itemId === item.id) {
                    await playItem(item, from);
                    return;
                }
                const movies = await kindItems("movie");
                await playItem(movies.find((m) => m.id === only.itemId) ?? item, from);
                return;
            }
            setSources(found);
            setPlayBusy(false);
        } catch {
            await playItem(item, from);
        }
    };

    const onPickSource = async (source: LibrarySource) => {
        setSources(null);
        setPlayBusy(true);
        try {
            if (source.playlistId) {
                setSwitching(source.playlistLabel || source.playlistId);
                await switchPlaylist(source.playlistId);
            }
            const movies = await kindItems("movie");
            const hit = movies.find((m) => m.id === source.itemId) ?? (source.itemId === item.id ? item : null);
            await playItem(hit ?? item, playFrom);
        } catch {
            setPlayBusy(false);
            setSwitching(null);
        }
    };

    return (
        <Screen class="detail">
            <Backdrop url={details?.backdrop ?? null} />
            <div class="detail-art">
                <Poster item={item} watched={watched} />
            </div>
            <div class="detail-text">
                <TitleArt title={details?.title || item.name} logo={details?.logo} />
                <Meta item={item} details={details} />
                <Plot details={details} />
                <DetailsStatus busy={busy} failed={failed} />
                {switching ? (
                    <p class="muted">
                        <Spinner small /> {copyWords.switchingFrom(switching)}
                    </p>
                ) : null}
                <div class="buttons" data-row>
                    {resumeAt ? (
                        <>
                            <Button
                                kind="primary"
                                start
                                busy={playBusy}
                                label={t.resume(clock(resumeAt))}
                                onClick={() => void resolveAndPlay(resumeAt)}
                            />
                            <Button busy={playBusy} label={t.fromStart} onClick={() => void resolveAndPlay(0)} />
                        </>
                    ) : (
                        <Button kind="primary" start busy={playBusy} label={t.play} onClick={() => void resolveAndPlay(0)} />
                    )}
                    {details?.trailer ? <TrailerButton videoId={details.trailer} /> : null}
                    <FavouriteButton item={item} />
                    <Button label={t.addToList} onClick={() => setAdding(true)} />
                    <Button
                        label={watched ? t.markUnwatched : t.markWatched}
                        onClick={() => void setWatched(item, !watched).then(() => savedPosition(item).then(setResumeAt))}
                    />
                </div>
                <Cast details={details} />
            </div>
            {adding ? <LazyAddToList item={item} onClose={() => setAdding(false)} /> : null}
            {sources ? <SourcePicker sources={sources} onPick={(s) => void onPickSource(s)} onClose={() => setSources(null)} /> : null}
        </Screen>
    );
}

export function ShowPage(props: { item: Item }) {
    const [episodes, setEpisodes] = useState<Item[] | null>(null);
    const [fresh, setFresh] = useState<Set<string>>(new Set());
    const [season, setSeason] = useState(0);
    const [tmdbEpisodes, setTmdbEpisodes] = useState<Record<number, EpisodeInfo[]>>({});
    const done = useStore(watchedIds);
    const { details, busy, failed } = useDetails(props.item, "show");
    useEffect(() => {
        let live = true;
        void episodesOf(props.item).then(async (list) => {
            if (!live) return;
            const newly = await markShowOpened(props.item, list);
            if (!live) return;
            setFresh(new Set(newly));
            setEpisodes(list);
            setSeason(list[0]?.season ?? 0);
        });
        return () => {
            live = false;
        };
    }, [props.item.id]);
    // Only the season on screen is asked of TMDB (Android's tmdb_seasons behaviour); others wait until picked.
    // `tmdb.season` itself is cached on the device, so re-entering a season is cheap.
    useEffect(() => {
        if (!details || !episodes?.length || !episodes.some((e) => e.season === season)) return;
        let live = true;
        void tmdb
            .season(details.tmdbId, season)
            .then((list) => {
                if (live) setTmdbEpisodes((prev) => (prev[season] ? prev : { ...prev, [season]: list }));
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [details, episodes, season]);
    const seasons = useMemo(() => [...new Set((episodes ?? []).map((e) => e.season))].sort((a, b) => a - b), [episodes]);
    const inSeason = useMemo(() => (episodes ?? []).filter((e) => e.season === season), [episodes, season]);
    const name = props.item.showName ?? props.item.name;
    const seasonInfo = tmdbEpisodes[season];
    const tmdbName = (episode: Item) => seasonInfo?.find((info) => info.episode === episode.episode)?.name ?? null;
    const allWatched = inSeason.length > 0 && inSeason.every((e) => done.has(e.id));
    const showWatched = (episodes?.length ?? 0) > 0 && (episodes ?? []).every((e) => done.has(e.id));
    return (
        <Screen class="detail show">
            <Backdrop url={details?.backdrop ?? null} />
            <div class="detail-art">
                <Poster item={props.item} watched={showWatched} />
                <div class="buttons" data-row>
                    {details?.trailer ? <TrailerButton videoId={details.trailer} /> : null}
                    <FavouriteButton item={props.item} />
                    {episodes?.length ? (
                        <Button
                            label={showWatched ? t.markShowUnwatched : t.markShowWatched}
                            onClick={() => {
                                void (async () => {
                                    for (const episode of episodes) await setWatched(episode, !showWatched);
                                })();
                            }}
                        />
                    ) : null}
                </div>
            </div>
            <div class="detail-text">
                <TitleArt title={details?.title || name} logo={details?.logo} />
                <Meta item={props.item} details={details} />
                <Plot details={details} />
                <DetailsStatus busy={busy} failed={failed} />
                {episodes === null ? (
                    <p class="muted">
                        <Spinner small /> {t.loadingEpisodes}
                    </p>
                ) : !episodes.length ? (
                    <p class="muted">{t.noEpisodes}</p>
                ) : (
                    <>
                        {seasons.length > 1 ? (
                            <div class="groups" data-row>
                                {seasons.map((s) => (
                                    <button
                                        key={s}
                                        type="button"
                                        class={s === season ? "chip picked" : "chip"}
                                        data-focus
                                        onClick={() => setSeason(s)}
                                        onFocus={() => setSeason(s)}
                                    >
                                        {t.season(s)}
                                    </button>
                                ))}
                            </div>
                        ) : null}
                        <div class="buttons" data-row>
                            <Button
                                label={allWatched ? t.markSeasonUnwatched : t.markSeasonWatched}
                                onClick={() => {
                                    void (async () => {
                                        for (const episode of inSeason) await setWatched(episode, !allWatched);
                                    })();
                                }}
                            />
                        </div>
                        <VirtualList
                            items={inSeason}
                            rowHeight={120}
                            height={seasons.length > 1 ? 560 : 640}
                            resetKey={`${season}:${[...done].join(",")}`}
                            start
                            onPick={(item) => void savedPosition(item).then((at) => play(item, episodes ?? inSeason, at))}
                            row={(e) => {
                                const still = episodeArt(seasonInfo, e.episode, e.logo);
                                return (
                                    <div class="episode">
                                        <div class={`episode-still${still ? "" : " empty"}`}>
                                            {still ? <img src={still} alt="" /> : <span aria-hidden="true">▶</span>}
                                        </div>
                                        {done.has(e.id) ? (
                                            <span class="episode-check on" aria-label={t.watched}>
                                                ✓
                                            </span>
                                        ) : (
                                            <span class="episode-check" aria-hidden="true" />
                                        )}
                                        <span class="number">{t.episode(e.season, e.episode)}</span>
                                        <span class="name">{episodeTitle(e, name, tmdbName(e))}</span>
                                        {fresh.has(e.id) ? <span class="episode-new">{t.episodeNew}</span> : null}
                                    </div>
                                );
                            }}
                        />
                    </>
                )}
                <Cast details={details} />
            </div>
        </Screen>
    );
}

/** TMDB's name when it has one, else the playlist's own name, else "Episode 2". */
function episodeTitle(e: Item, show: string, tmdbName: string | null): string {
    if (tmdbName) return tmdbName;
    const rest = e.name
        .replace(show, "")
        .replace(/\bS\d{1,2}\s*E\d{1,3}\b/i, "")
        .replace(/^[\s\-–:|.]+|[\s\-–:|.]+$/g, "");
    return rest || t.episodeNumber(e.episode);
}
