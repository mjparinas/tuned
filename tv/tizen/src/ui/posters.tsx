// Movies and Shows: groups across the top and a grid of posters. OK opens the movie's or show's page. Watched films
// get a check; shows that gained episodes since last open show "N new", as on Android TV.
import { useMemo, useState } from "preact/hooks";
import { core, type Item, type Kind } from "@tuned/shared";
import { episodesWithNew, newEpisodeCount } from "@tuned/shared/seen";
import { nextSort } from "@tuned/shared/sort";
import { currentId, favourites, groupsOf, inGroup, saveSettings, settings, shows } from "../app.ts";
import { CONTINUE, continueItems, ordered } from "../browse.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { tmdbRatings } from "../tmdb-client.ts";
import { seenList, watchedIds, watchingList } from "../watching.ts";
import type { ContinueEdit } from "./continue-edit.tsx";
import { Groups, usePickedGroup } from "./groups.tsx";
import { useItems } from "./library.ts";
import { VirtualGrid } from "./lists.tsx";
import { open } from "./nav.ts";
import { FadeImg, GridSkeleton } from "./parts.tsx";

export function Poster(props: { item: Item; watched?: boolean; subtitle?: string | null; progress?: number | null }) {
    const [failed, setFailed] = useState(false);
    const full = props.item.kind === "series" ? (props.item.showName ?? props.item.name) : props.item.name;
    // "The Long Field (2021)" shows as its name, with the year beside it.
    const found = props.item.year ?? core.yearInName(full);
    const name = full.replace(/\s*[([]((19|20)\d{2})[)\]]\s*$/, "") || full;
    const year = found ? ` · ${found}` : "";
    return (
        <div class="poster">
            <div class="poster-art">
                {props.item.logo && !failed ? (
                    <FadeImg src={props.item.logo} onError={() => setFailed(true)} />
                ) : (
                    <div class="poster-none">{name}</div>
                )}
                {props.watched ? (
                    <span class="poster-watched" aria-label={t.watched}>
                        ✓
                    </span>
                ) : null}
                {props.progress != null && props.progress > 0 ? (
                    // Continue watching: how far in, as Android's poster shows it.
                    <div class="poster-progress" aria-hidden="true">
                        <div style={{ transform: `scaleX(${Math.min(1, props.progress)})` }} />
                    </div>
                ) : null}
            </div>
            <div class="poster-name">
                {name}
                <span class="muted">{year}</span>
            </div>
            {props.subtitle ? <div class="poster-sub muted">{props.subtitle}</div> : null}
        </div>
    );
}

export function Posters(props: { kind: Exclude<Kind, "live">; height: number }) {
    const { items, loading } = useItems(props.kind);
    const listId = useStore(currentId);
    const favs = useStore(favourites);
    const prefs = useStore(settings);
    const watched = useStore(watchingList);
    const done = useStore(watchedIds);
    const seen = useStore(seenList);
    const ratings = useStore(tmdbRatings);
    const all = useMemo(() => (props.kind === "series" ? shows(items) : items), [items, props.kind]);
    const [picked, pick] = usePickedGroup(props.kind, listId);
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
    const groups = useMemo(() => {
        const base = groupsOf(all);
        if (!watching.length) return base;
        return [{ id: CONTINUE, name: t.continueWatching, count: watching.length }, ...base];
    }, [all, favs, watching]);
    const groupId = groups.some((g) => g.id === picked) ? picked : (groups[0]?.id ?? "");
    const order = props.kind === "movie" ? prefs.sortMovies : prefs.sortShows;
    const shown = useMemo(() => {
        if (groupId === CONTINUE) return watching;
        const inIt = inGroup(all, groupId);
        return ordered(inIt, order, (item) => ratings[item.id] ?? null);
    }, [all, groupId, watching, order, ratings]);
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
    const sort =
        groupId === CONTINUE ? null : (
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
        );
    return (
        <div class="posters">
            <Groups groups={groups} picked={groupId} onPick={pick} besidePicked={edit} trailing={sort} />
            <VirtualGrid
                items={shown}
                columns={6}
                cellHeight={cellHeight}
                height={props.height - 96}
                resetKey={`${groupId}:${order}`}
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
                    return <Poster item={item} subtitle={subtitle} progress={progress.get(item.id)} />;
                }}
                onPick={(item) => open(props.kind === "movie" ? { name: "movie", item } : { name: "show", item })}
            />
            {Edit ? <Edit kind={props.kind} items={watching} onClose={() => setEdit(null)} /> : null}
        </div>
    );
}
