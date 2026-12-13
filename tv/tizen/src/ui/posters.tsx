// Movies and Shows: groups across the top and a grid of posters. OK opens the movie's or show's page. Watched films
// get a check; shows that gained episodes since last open show "N new", as on Android TV. Language chip beside Sort
// (sticky per profile via browse_filters, same tags as Live's language place).
import { useEffect, useMemo, useState } from "preact/hooks";
import { core, type Kind } from "@tuned/shared";
import { regionTag } from "@tuned/shared/events";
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
import { ALL, currentId, FAVOURITES, favourites, groupsOf, inGroup, profileId, saveSettings, settings, shows } from "../app.ts";
import { CONTINUE, continueItems, ordered } from "../browse.ts";
import { kv } from "../db.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { tmdbRatings } from "../tmdb-client.ts";
import { seenList, watchedIds, watchingList } from "../watching.ts";
import type { ContinueEdit } from "./continue-edit.tsx";
import { Groups, usePickedGroup } from "./groups.tsx";
import { useItems } from "./library.ts";
import { VirtualGrid } from "./lists.tsx";
import { open } from "./nav.ts";
import { GridSkeleton } from "./parts.tsx";
import { Poster } from "./poster.tsx";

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
    const all = useMemo(() => (props.kind === "series" ? shows(items) : items), [items, props.kind]);
    const [picked, pick] = usePickedGroup(props.kind, listId);
    const [language, setLanguage] = useState<TitleLanguage | null>(null);
    // Continue watching › Edit, loaded when opened so it stays out of the first-paint bundle (scripts/check-build.mjs).
    const [Edit, setEdit] = useState<typeof ContinueEdit | null>(null);
    const watching = useMemo(() => continueItems(all, watched), [all, watched]);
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
                setLanguage(props.kind === "movie" ? (saved.languages?.movie ?? null) : (saved.languages?.series ?? null));
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [who, props.kind]);
    const pickLanguage = (next: TitleLanguage | null) => {
        setLanguage(next);
        void kv
            .get(browseFiltersKey(who))
            .then((raw) => {
                const saved = decodeSavedFilters(raw);
                const languages =
                    props.kind === "movie"
                        ? { ...saved.languages, movie: next ?? undefined }
                        : { ...saved.languages, series: next ?? undefined };
                if (!next) {
                    if (props.kind === "movie") delete languages.movie;
                    else delete languages.series;
                }
                return kv.set(browseFiltersKey(who), encodeSavedFilters({ ...saved, languages }));
            })
            .catch(() => undefined);
    };
    const groups = useMemo(() => {
        const base = groupsOf(all);
        if (!watching.length) return base;
        return [{ id: CONTINUE, name: t.continueWatching, count: watching.length }, ...base];
    }, [all, favs, watching]);
    const groupId = groups.some((g) => g.id === picked) ? picked : (groups[0]?.id ?? "");
    const order = props.kind === "movie" ? prefs.sortMovies : prefs.sortShows;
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
        const byLanguage = language
            ? all.filter((item) => matchesTitleLanguage(item.region ?? regionTag(item.name, item.group), language))
            : all;
        const inIt = inGroup(byLanguage, groupId);
        const sorted = ordered(inIt, order, (item) => ratings[item.id] ?? null);
        if (groupId === FAVOURITES || groupId.startsWith("__list:")) return sorted;
        if (groupId === ALL || !groupId.startsWith("__")) {
            return withoutHiddenCopies(sorted, hiddenCopies, (i) => i.id, favs);
        }
        return sorted;
    }, [all, groupId, watching, order, ratings, language, hiddenCopies, favs]);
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
                    const i = language ? languages.findIndex((l) => l.code === language.code) : -1;
                    pickLanguage(i + 1 >= languages.length ? null : languages[i + 1]!);
                }}
            >
                {language ? (t.languageNames[language.code as keyof typeof t.languageNames] ?? language.code) : t.liveFiltersLanguage}
            </button>
        );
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
            </>
        );
    return (
        <div class="posters">
            <Groups groups={groups} picked={groupId} onPick={pick} besidePicked={edit} trailing={sort} />
            <VirtualGrid
                items={shown}
                columns={6}
                cellHeight={cellHeight}
                height={props.height - 96}
                resetKey={`${groupId}:${order}:${language?.code ?? ""}`}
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
            {Edit ? <Edit kind={props.kind} items={watching} onClose={() => setEdit(null)} /> : null}
        </div>
    );
}
