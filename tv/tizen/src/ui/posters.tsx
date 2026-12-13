// Movies and Shows: groups across the top and a grid of posters. OK opens the movie's or show's page. Watched films
// get a check; shows that gained episodes since last open show "N new", as on Android TV. Language and Genres chips
// beside Sort (sticky per profile via browse_filters).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { core, type Kind } from "@tuned/shared";
import { regionTag } from "@tuned/shared/events";
import { GENRE_WORDS } from "@tuned/shared/genre-strings";
import {
    browseFiltersKey,
    decodeSavedFilters,
    encodeSavedFilters,
    groupLanguages,
    matchesTitleLanguage,
    type TitleLanguage,
} from "@tuned/shared/live-filters";
import { hiddenSiblingIds, withoutHiddenCopies } from "@tuned/shared/library-copies";
import { episodesWithNew, newEpisodeCount } from "@tuned/shared/seen";
import { nextSort } from "@tuned/shared/sort";
import { genreMaskFromMeta, genreMaskOf, matchesTitleGenres, type TitleGenre } from "@tuned/shared/title-genre";
import { ALL, currentId, FAVOURITES, favourites, groupsOf, inGroup, profileId, saveSettings, settings, shows } from "../app.ts";
import { CONTINUE, continueItems, ordered } from "../browse.ts";
import { kv } from "../db.ts";
import { log } from "../log.ts";
import { useStore } from "../state.ts";
import { language, t } from "../strings.ts";
import { keepGenreMask, keepRating, tmdb, tmdbGenreMasks, tmdbRatings } from "../tmdb-client.ts";
import { seenList, watchedIds, watchingList } from "../watching.ts";
import type { ContinueEdit } from "./continue-edit.tsx";
import { GenresChip, GenresSheet } from "./genre-filters.tsx";
import { Groups, usePickedGroup } from "./groups.tsx";
import { useItems } from "./library.ts";
import { VirtualGrid } from "./lists.tsx";
import { open } from "./nav.ts";
import { GridSkeleton } from "./parts.tsx";
import { Poster } from "./poster.tsx";

const FILL_AT_ONCE = 4;

export function Posters(props: { kind: Exclude<Kind, "live">; height: number }) {
    const { items, loading } = useItems(props.kind);
    const listId = useStore(currentId);
    const who = useStore(profileId);
    const favs = useStore(favourites);
    const prefs = useStore(settings);
    const watched = useStore(watchingList);
    const done = useStore(watchedIds);
    const seen = useStore(seenList);
    const ratings = useStore(tmdbRatings);
    const genreMasks = useStore(tmdbGenreMasks);
    const all = useMemo(() => (props.kind === "series" ? shows(items) : items), [items, props.kind]);
    const [picked, pick] = usePickedGroup(props.kind, listId);
    const [titleLanguage, setTitleLanguage] = useState<TitleLanguage | null>(null);
    const [genres, setGenres] = useState<TitleGenre[]>([]);
    const [genresOpen, setGenresOpen] = useState(false);
    const [genreProgress, setGenreProgress] = useState<{ done: number; total: number } | null>(null);
    // Continue watching › Edit, loaded when opened so it stays out of the first-paint bundle (scripts/check-build.mjs).
    const [Edit, setEdit] = useState<typeof ContinueEdit | null>(null);
    const watching = useMemo(() => continueItems(all, watched), [all, watched]);
    const fillGen = useRef(0);
    // How far into each title, newest first wins (the list is newest first), for the poster's progress bar.
    const progress = useMemo(() => {
        const map = new Map<string, number>();
        for (const w of watched) if (!map.has(w.titleId) && w.length > 0) map.set(w.titleId, w.at / w.length);
        return map;
    }, [watched]);
    const cellHeight = props.kind === "series" ? 430 : 400;
    const episodeIdsByShow = useMemo(() => {
        if (props.kind !== "series") return new Map<string, string[]>();
        const map = new Map<string, string[]>();
        for (const item of items) {
            if (item.url.startsWith("xtream-series:") || item.url.startsWith("m3u-show:")) continue;
            const key = core.showKey(item.showName ?? item.name);
            const list = map.get(key) ?? [];
            list.push(item.id);
            map.set(key, list);
        }
        return map;
    }, [items, props.kind]);
    const languages = useMemo(() => {
        const regions = [...new Set(all.map((item) => item.region ?? regionTag(item.name, item.group)).filter((r): r is string => !!r))];
        return groupLanguages(regions).map((g) => ({ kind: "language" as const, code: g.code, tags: g.tags }));
    }, [all]);
    useEffect(() => {
        let live = true;
        void kv
            .get(browseFiltersKey(who))
            .then((raw) => {
                if (!live) return;
                const saved = decodeSavedFilters(raw);
                setTitleLanguage(props.kind === "movie" ? (saved.languages?.movie ?? null) : (saved.languages?.series ?? null));
                setGenres(props.kind === "movie" ? (saved.movieGenres ?? []) : (saved.showGenres ?? []));
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [who, props.kind]);
    const persistFilters = (nextLang: TitleLanguage | null, nextGenres: TitleGenre[]) => {
        void kv
            .get(browseFiltersKey(who))
            .then((raw) => {
                const saved = decodeSavedFilters(raw);
                const languages =
                    props.kind === "movie"
                        ? { ...saved.languages, movie: nextLang ?? undefined }
                        : { ...saved.languages, series: nextLang ?? undefined };
                if (!nextLang) {
                    if (props.kind === "movie") delete languages.movie;
                    else delete languages.series;
                }
                return kv.set(
                    browseFiltersKey(who),
                    encodeSavedFilters({
                        ...saved,
                        languages,
                        movieGenres: props.kind === "movie" ? nextGenres : saved.movieGenres,
                        showGenres: props.kind === "series" ? nextGenres : saved.showGenres,
                    }),
                );
            })
            .catch(() => undefined);
    };
    const pickLanguage = (next: TitleLanguage | null) => {
        setTitleLanguage(next);
        persistFilters(next, genres);
    };
    const pickGenres = (next: TitleGenre[]) => {
        setGenres(next);
        persistFilters(titleLanguage, next);
    };
    const groups = useMemo(() => {
        const base = groupsOf(all);
        if (!watching.length) return base;
        return [{ id: CONTINUE, name: t.continueWatching, count: watching.length }, ...base];
    }, [all, favs, watching]);
    const groupId = groups.some((g) => g.id === picked) ? picked : (groups[0]?.id ?? "");
    const order = props.kind === "movie" ? prefs.sortMovies : prefs.sortShows;
    const selectedMask = genreMaskOf(genres);
    // One card per quality group on All / provider groups; Favourites and own lists still show a starred sibling.
    const hiddenCopies = useMemo(
        () =>
            hiddenSiblingIds(
                all,
                (i) => i.name,
                (i) => i.year,
                (i) => i.order,
                (i) => i.id,
            ),
        [all],
    );
    const shown = useMemo(() => {
        if (groupId === CONTINUE) return watching;
        const byLanguage = titleLanguage
            ? all.filter((item) => matchesTitleLanguage(item.region ?? regionTag(item.name, item.group), titleLanguage))
            : all;
        const byGenre =
            selectedMask === 0 ? byLanguage : byLanguage.filter((item) => matchesTitleGenres(genreMasks[item.id] ?? 0, selectedMask));
        const inIt = inGroup(byGenre, groupId);
        const sorted = ordered(inIt, order, (item) => ratings[item.id] ?? null);
        if (groupId === FAVOURITES || groupId.startsWith("__list:")) return sorted;
        if (groupId === ALL || !groupId.startsWith("__")) {
            return withoutHiddenCopies(sorted, hiddenCopies, (i) => i.id, favs);
        }
        return sorted;
    }, [all, groupId, watching, order, ratings, titleLanguage, selectedMask, genreMasks, hiddenCopies, favs]);
    // Background fill of genre masks while genres are chosen (Android TitleGenres.fill), QuietStart-friendly batches.
    // Intentionally not keyed on genreMasks — each answer updates that store and must not restart the fill.
    useEffect(() => {
        if (!genres.length || !tmdb.enabled || groupId === CONTINUE) {
            setGenreProgress(null);
            return;
        }
        const unknown = all.filter((item) => !(item.id in tmdbGenreMasks.get()));
        if (!unknown.length) {
            setGenreProgress(null);
            return;
        }
        const gen = ++fillGen.current;
        let cancelled = false;
        void (async () => {
            let done = 0;
            setGenreProgress({ done: 0, total: unknown.length });
            for (let i = 0; i < unknown.length && !cancelled && fillGen.current === gen; i += FILL_AT_ONCE) {
                const batch = unknown.slice(i, i + FILL_AT_ONCE);
                await Promise.all(
                    batch.map(async (item) => {
                        try {
                            const found = await tmdb.details(
                                props.kind === "series" ? "show" : "movie",
                                item.showName ?? item.name,
                                item.year,
                            );
                            if (cancelled || fillGen.current !== gen) return;
                            keepRating(item.id, found?.rating ?? null);
                            keepGenreMask(item.id, found ? genreMaskFromMeta(found.genreIds, found.genres) : 0);
                        } catch (e) {
                            log("Genres", String(e));
                            keepGenreMask(item.id, 0);
                        } finally {
                            done++;
                            if (!cancelled && fillGen.current === gen) setGenreProgress({ done, total: unknown.length });
                        }
                    }),
                );
            }
            if (!cancelled && fillGen.current === gen) setGenreProgress(null);
        })();
        return () => {
            cancelled = true;
        };
    }, [genres, all, groupId, props.kind]);
    const genreWords = GENRE_WORDS[language];
    if (loading) return <GridSkeleton columns={6} rows={Math.ceil((props.height - 96) / cellHeight)} cellHeight={cellHeight} />;
    if (!all.length) return <p class="empty">{t.nothingHere}</p>;
    // Continue watching has Edit beside it, as on Android TV (ContinueHeader); the other groups have Sort.
    const edit =
        groupId === CONTINUE ? (
            <button
                type="button"
                class="chip"
                data-focus
                onClick={() => void import("./continue-edit.tsx").then((m) => setEdit(() => m.ContinueEdit))}
            >
                {t.continueEdit}
            </button>
        ) : null;
    const languageChip =
        groupId === CONTINUE || languages.length <= 1 ? null : (
            <button
                type="button"
                class="chip"
                data-focus
                onClick={() => {
                    const i = titleLanguage ? languages.findIndex((l) => l.code === titleLanguage.code) : -1;
                    pickLanguage(i + 1 >= languages.length ? null : languages[i + 1]!);
                }}
            >
                {titleLanguage
                    ? (t.languageNames[titleLanguage.code as keyof typeof t.languageNames] ?? titleLanguage.code)
                    : t.liveFiltersLanguage}
            </button>
        );
    const genresChip =
        groupId === CONTINUE ? null : <GenresChip chosen={genres} onOpen={() => setGenresOpen(true)} onClear={() => pickGenres([])} />;
    const sort =
        groupId === CONTINUE ? null : (
            <>
                <button
                    type="button"
                    class="chip"
                    data-focus
                    onClick={() => {
                        const key = props.kind === "movie" ? "sortMovies" : "sortShows";
                        void saveSettings({ [key]: nextSort(order) });
                    }}
                >
                    {t.sortButton(t.sortNames[order])}
                </button>
                {languageChip}
                {genresChip}
            </>
        );
    const emptyGenres =
        !shown.length && genres.length > 0 && groupId !== CONTINUE && !genreProgress && all.some((item) => item.id in genreMasks);
    return (
        <div class="posters">
            <Groups groups={groups} picked={groupId} onPick={pick} besidePicked={edit} trailing={sort} />
            {genreProgress ? (
                <p class="muted" role="status">
                    {genreProgress.total ? genreWords.progress(genreProgress.done, genreProgress.total) : genreWords.preparing}
                </p>
            ) : null}
            {emptyGenres ? (
                <div class="empty">
                    <p>{genreWords.none}</p>
                    <button type="button" class="button primary" data-focus data-start onClick={() => pickGenres([])}>
                        {genreWords.clear}
                    </button>
                </div>
            ) : (
                <VirtualGrid
                    items={shown}
                    columns={6}
                    cellHeight={cellHeight}
                    height={props.height - 96 - (genreProgress ? 28 : 0)}
                    resetKey={`${groupId}:${order}:${titleLanguage?.code ?? ""}:${genres.join(",")}`}
                    start
                    label={props.kind === "movie" ? t.movies : t.shows}
                    cell={(item) => {
                        if (props.kind === "movie") {
                            return <Poster item={item} watched={done.has(item.id)} progress={progress.get(item.id)} />;
                        }
                        const key = core.showKey(item.showName ?? item.name);
                        const ids = episodeIdsByShow.get(key) ?? [];
                        const n = newEpisodeCount(key, ids, seen);
                        const countText = ids.length ? t.episodeCount(ids.length) : null;
                        const subtitle =
                            countText && n > 0
                                ? episodesWithNew(countText, t.newEpisodes(n))
                                : countText
                                  ? countText
                                  : n > 0
                                    ? t.newEpisodes(n)
                                    : null;
                        const showDone = ids.length > 0 && ids.every((id) => done.has(id));
                        return <Poster item={item} watched={showDone} subtitle={subtitle} progress={progress.get(item.id)} />;
                    }}
                    onPick={(item) => open(props.kind === "movie" ? { name: "movie", item } : { name: "show", item })}
                />
            )}
            {Edit ? <Edit kind={props.kind} items={watching} onClose={() => setEdit(null)} /> : null}
            {genresOpen ? <GenresSheet chosen={genres} onChange={pickGenres} onClose={() => setGenresOpen(false)} /> : null}
        </div>
    );
}
