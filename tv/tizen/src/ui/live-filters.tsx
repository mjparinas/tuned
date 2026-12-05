// Live TV's Filters sheet on Samsung TV: type, quality, on now, guide/catch-up/watched, language and country —
// matching Android's LiveFilters (playlist.md). Choices apply at once; Adult needs the parental PIN.
import { useMemo, useState } from "preact/hooks";
import type { Item, Programme } from "@tuned/shared";
import { isAdult } from "@tuned/shared/filters";
import {
    CHANNEL_QUALITIES,
    LIVE_TOPICS_PLAIN,
    PROGRAMME_GENRES,
    groupLanguages,
    liveOffersOf,
    liveQuickEmpty,
    programmeGenreOf,
    type ChannelQuality,
    type LivePlace,
    type LiveQuick,
    type LiveTopic,
    type ProgrammeGenre,
} from "@tuned/shared/live-filters";
import { profiles, saveSettings, settings } from "../app.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { PinPad } from "./profiles.tsx";
import { Button, Screen } from "./parts.tsx";

const TOPIC_LABEL: Record<Exclude<LiveTopic, "ADULT">, () => string> = {
    SPORTS: () => t.liveFilterSports,
    PPV: () => t.liveFilterPpv,
    NEWS: () => t.liveFilterNews,
    KIDS: () => t.liveFilterKids,
    MOVIES: () => t.liveFilterMovies,
    MUSIC: () => t.liveFilterMusic,
    DOCUMENTARY: () => t.liveFilterDocumentary,
};

const QUALITY_LABEL: Record<ChannelQuality, () => string> = {
    UHD: () => t.liveFilterUhd,
    FHD: () => t.liveFilterFhd,
    HD: () => t.liveFilterHd,
    SD: () => t.liveFilterSd,
};

const GENRE_LABEL: Record<ProgrammeGenre, () => string> = {
    SPORTS: () => t.liveFilterOnNowSports,
    MOVIES: () => t.liveFilterOnNowMovies,
    NEWS: () => t.liveFilterOnNowNews,
    KIDS: () => t.liveFilterOnNowKids,
    DOCUMENTARY: () => t.liveFilterOnNowDocumentary,
};

export function LiveFiltersChip(props: { quick: LiveQuick; onOpen: () => void; onClear: () => void }) {
    const empty = liveQuickEmpty(props.quick);
    const label = empty ? t.liveFilters : (quickLabel(props.quick) ?? t.liveFilters);
    return (
        <button type="button" class={empty ? "chip" : "chip picked"} data-focus role="tab" onClick={props.onOpen}>
            {label}
            {!empty ? (
                <span
                    class="count"
                    role="button"
                    tabIndex={0}
                    data-focus
                    aria-label={t.liveFiltersClear}
                    onClick={(e) => {
                        e.stopPropagation();
                        props.onClear();
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            e.stopPropagation();
                            props.onClear();
                        }
                    }}
                >
                    ×
                </span>
            ) : null}
        </button>
    );
}

function quickLabel(quick: LiveQuick): string | null {
    const parts = [
        quick.topic && quick.topic !== "ADULT" ? TOPIC_LABEL[quick.topic]() : quick.topic === "ADULT" ? t.liveFilterAdult : null,
        quick.quality ? QUALITY_LABEL[quick.quality]() : null,
        quick.onNow ? t.liveFilterOnNowLabel(GENRE_LABEL[quick.onNow]()) : null,
        quick.withGuide ? t.liveFilterGuide : null,
        quick.catchUp ? t.liveFilterCatchUp : null,
        quick.watched ? t.liveFilterWatched : null,
        quick.place?.kind === "country" ? quick.place.tag : quick.place?.kind === "language" ? quick.place.code.toUpperCase() : null,
    ].filter(Boolean) as string[];
    if (!parts.length) return null;
    const shown = parts.slice(0, 2).join(" · ");
    return parts.length > 2 ? t.liveFiltersMore(shown, parts.length - 2) : shown;
}

export function LiveFiltersSheet(props: {
    items: Item[];
    quick: LiveQuick;
    recentIds: ReadonlySet<string>;
    nowOf: (item: Item) => Programme | null;
    onChange: (quick: LiveQuick) => void;
    onClose: () => void;
}) {
    const accountProfiles = useStore(profiles);
    const s = useStore(settings);
    const [askPin, setAskPin] = useState(false);
    const infos = useMemo(
        () =>
            props.items.map((item) => {
                const now = props.nowOf(item);
                return {
                    name: item.name,
                    group: item.group,
                    region: item.region,
                    adult: item.adult || isAdult(item.group, item.name),
                    hasGuide: !!(item.tvgId || now),
                    hasCatchUp: item.catchUpDays > 0 || !!item.catchUp,
                    recentlyWatched: props.recentIds.has(item.id),
                    onNowGenre: now ? programmeGenreOf([], now.title) : null,
                };
            }),
        [props.items, props.recentIds, props.nowOf],
    );
    const offers = useMemo(() => liveOffersOf(infos), [infos]);
    const languages = useMemo(() => groupLanguages(offers.regions), [offers.regions]);
    const set = (next: LiveQuick) => props.onChange(next);
    const toggleTopic = (topic: LiveTopic) => set({ ...props.quick, topic: props.quick.topic === topic ? null : topic });
    const togglePlace = (place: LivePlace) => {
        const cur = props.quick.place;
        const same =
            cur &&
            ((place.kind === "country" && cur.kind === "country" && cur.tag === place.tag) ||
                (place.kind === "language" && cur.kind === "language" && cur.code === place.code));
        set({ ...props.quick, place: same ? null : place });
    };
    const qualities = CHANNEL_QUALITIES.filter((q) => offers.qualities.has(q) || props.quick.quality === q);
    const genres = PROGRAMME_GENRES.filter((g) => offers.onNow.has(g) || props.quick.onNow === g);
    const adultUnlocked = !s.hideAdult;

    return (
        <div class="dialog-backdrop">
            <Screen class="dialog live-filters" layer>
                <div class="dialog-head" data-row>
                    <h2>{t.liveFiltersTitle}</h2>
                    {!liveQuickEmpty(props.quick) ? <Button label={t.liveFiltersClear} onClick={() => set({})} /> : null}
                    <Button kind="primary" label={t.liveFiltersDone} onClick={props.onClose} />
                </div>
                <div class="live-filters-body">
                    <Section title={t.liveFiltersType}>
                        {LIVE_TOPICS_PLAIN.map((topic) => (
                            <Chip
                                key={topic}
                                selected={props.quick.topic === topic}
                                label={TOPIC_LABEL[topic]()}
                                onClick={() => toggleTopic(topic)}
                            />
                        ))}
                        {infos.some((i) => i.adult) ? (
                            <Chip
                                selected={props.quick.topic === "ADULT"}
                                label={adultUnlocked ? t.liveFilterAdult : `${t.liveFilterAdult} 🔒`}
                                onClick={() => {
                                    if (adultUnlocked) toggleTopic("ADULT");
                                    else if (accountProfiles.parentalPin) setAskPin(true);
                                }}
                            />
                        ) : null}
                    </Section>
                    {qualities.length ? (
                        <Section title={t.liveFiltersQuality}>
                            {qualities.map((q) => (
                                <Chip
                                    key={q}
                                    selected={props.quick.quality === q}
                                    label={QUALITY_LABEL[q]()}
                                    onClick={() => set({ ...props.quick, quality: props.quick.quality === q ? null : q })}
                                />
                            ))}
                        </Section>
                    ) : null}
                    {genres.length ? (
                        <Section title={t.liveFiltersOnNow}>
                            {genres.map((g) => (
                                <Chip
                                    key={g}
                                    selected={props.quick.onNow === g}
                                    label={GENRE_LABEL[g]()}
                                    onClick={() => set({ ...props.quick, onNow: props.quick.onNow === g ? null : g })}
                                />
                            ))}
                        </Section>
                    ) : null}
                    {offers.guide ||
                    offers.catchUp ||
                    offers.watched ||
                    props.quick.withGuide ||
                    props.quick.catchUp ||
                    props.quick.watched ? (
                        <Section title={t.liveFiltersOnly}>
                            {offers.guide || props.quick.withGuide ? (
                                <Chip
                                    selected={!!props.quick.withGuide}
                                    label={t.liveFilterGuide}
                                    onClick={() => set({ ...props.quick, withGuide: !props.quick.withGuide })}
                                />
                            ) : null}
                            {offers.catchUp || props.quick.catchUp ? (
                                <Chip
                                    selected={!!props.quick.catchUp}
                                    label={t.liveFilterCatchUp}
                                    onClick={() => set({ ...props.quick, catchUp: !props.quick.catchUp })}
                                />
                            ) : null}
                            {offers.watched || props.quick.watched ? (
                                <Chip
                                    selected={!!props.quick.watched}
                                    label={t.liveFilterWatched}
                                    onClick={() => set({ ...props.quick, watched: !props.quick.watched })}
                                />
                            ) : null}
                        </Section>
                    ) : null}
                    {languages.length > 1 ? (
                        <Section title={t.liveFiltersLanguage}>
                            {languages.map((lang) => (
                                <Chip
                                    key={lang.code}
                                    selected={props.quick.place?.kind === "language" && props.quick.place.code === lang.code}
                                    label={lang.code.toUpperCase()}
                                    onClick={() => togglePlace({ kind: "language", code: lang.code, tags: lang.tags })}
                                />
                            ))}
                        </Section>
                    ) : null}
                    {offers.regions.length > 1 ? (
                        <Section title={t.liveFiltersCountry}>
                            {offers.regions.map((tag) => (
                                <Chip
                                    key={tag}
                                    selected={props.quick.place?.kind === "country" && props.quick.place.tag === tag}
                                    label={tag}
                                    onClick={() => togglePlace({ kind: "country", tag })}
                                />
                            ))}
                        </Section>
                    ) : null}
                </div>
            </Screen>
            {askPin && accountProfiles.parentalPin ? (
                <PinPad
                    title={t.parentalPin}
                    hash={accountProfiles.parentalPin}
                    onCancel={() => setAskPin(false)}
                    onOk={() => {
                        setAskPin(false);
                        void saveSettings({ hideAdult: false });
                        toggleTopic("ADULT");
                    }}
                />
            ) : null}
        </div>
    );
}

function Section(props: { title: string; children: preact.ComponentChildren }) {
    return (
        <div class="live-filters-section">
            <h3>{props.title}</h3>
            <div class="chips" data-row>
                {props.children}
            </div>
        </div>
    );
}

function Chip(props: { selected: boolean; label: string; onClick: () => void }) {
    return (
        <button type="button" class={props.selected ? "chip picked" : "chip"} data-focus onClick={props.onClick}>
            {props.label}
        </button>
    );
}
