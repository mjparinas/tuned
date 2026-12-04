// Live TV's Filters panel on Vega: type, quality, on now, guide/catch-up/watched, language and country — matching
// Android's LiveFilters. Choices apply at once through AppModel.setLiveQuick.
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import {
    CHANNEL_QUALITIES,
    LIVE_TOPICS_PLAIN,
    PROGRAMME_GENRES,
    groupLanguages,
    liveOffersOf,
    liveQuickEmpty,
    type ChannelQuality,
    type LivePlace,
    type LiveQuick,
    type LiveTopic,
    type ProgrammeGenre,
} from "@tuned/shared/live-filters";
import { isAdult } from "@tuned/shared/filters";
import { regionTag } from "@tuned/shared/events";
import type { AppModel, State } from "../app/model";
import { colours, useDp } from "./theme";
import { t } from "./strings";
import { Focusable, Screen } from "./parts";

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

export function liveQuickChipLabel(quick: LiveQuick): string {
    if (liveQuickEmpty(quick)) return t.liveFilters;
    const parts = [
        quick.topic && quick.topic !== "ADULT" ? TOPIC_LABEL[quick.topic]() : quick.topic === "ADULT" ? t.liveFilterAdult : null,
        quick.quality ? QUALITY_LABEL[quick.quality]() : null,
        quick.onNow ? t.liveFilterOnNowLabel(GENRE_LABEL[quick.onNow]()) : null,
        quick.withGuide ? t.liveFilterGuide : null,
        quick.catchUp ? t.liveFilterCatchUp : null,
        quick.watched ? t.liveFilterWatched : null,
        quick.place?.kind === "country" ? quick.place.tag : quick.place?.kind === "language" ? quick.place.code.toUpperCase() : null,
    ].filter(Boolean) as string[];
    const shown = parts.slice(0, 2).join(" · ");
    return parts.length > 2 ? t.liveFiltersMore(shown, parts.length - 2) : shown || t.liveFilters;
}

export function LiveFiltersPanel(props: { model: AppModel; state: State; onClose: () => void }) {
    const { model, state, onClose } = props;
    const dp = useDp();
    const quick = state.liveQuick;
    const set = (next: LiveQuick) => model.setLiveQuick(next);
    const categories = state.lineup?.categories ?? [];
    const names = new Map(categories.map((c) => [c.id, c.name]));
    const recentIds = new Set(state.recent.map((w) => w.id));
    const infos = React.useMemo(
        () =>
            // Only what Live TV shows, so a country hidden in Settings › Countries and languages isn't offered here.
            model.shownChannels().map((ch) => {
                const group = names.get(ch.categoryId) ?? "";
                return {
                    name: ch.name,
                    group,
                    region: regionTag(ch.name, group),
                    adult: isAdult(group, ch.name),
                    hasGuide: !!ch.guideId,
                    hasCatchUp: !!ch.catchUp,
                    recentlyWatched: recentIds.has(ch.id),
                    onNowGenre: null as ProgrammeGenre | null,
                };
            }),
        [model, state.lineup, state.recent, state.prefs],
    );
    const offers = React.useMemo(() => liveOffersOf(infos), [infos]);
    const languages = React.useMemo(() => groupLanguages(offers.regions), [offers.regions]);
    const qualities = CHANNEL_QUALITIES.filter((q) => offers.qualities.has(q) || quick.quality === q);
    const genres = PROGRAMME_GENRES.filter((g) => offers.onNow.has(g) || quick.onNow === g);

    const togglePlace = (place: LivePlace) => {
        const cur = quick.place;
        const same =
            cur &&
            ((place.kind === "country" && cur.kind === "country" && cur.tag === place.tag) ||
                (place.kind === "language" && cur.kind === "language" && cur.code === place.code));
        set({ ...quick, place: same ? null : place });
    };

    return (
        <Screen>
            <View style={{ flexDirection: "row", alignItems: "center", gap: dp(16), marginBottom: dp(16) }}>
                <Text style={{ flex: 1, color: colours.text, fontSize: dp(28), fontWeight: "700" }}>{t.liveFiltersTitle}</Text>
                {!liveQuickEmpty(quick) ? (
                    <Chip label={t.liveFiltersClear} selected={false} onPress={() => model.clearLiveQuick()} />
                ) : null}
                <Chip label={t.liveFiltersDone} selected onPress={onClose} />
            </View>
            <ScrollView>
                <Section title={t.liveFiltersType}>
                    {LIVE_TOPICS_PLAIN.map((topic) => (
                        <Chip
                            key={topic}
                            label={TOPIC_LABEL[topic]()}
                            selected={quick.topic === topic}
                            onPress={() => set({ ...quick, topic: quick.topic === topic ? null : topic })}
                        />
                    ))}
                    {infos.some((i) => i.adult) && !state.prefs.hideAdult ? (
                        <Chip
                            label={t.liveFilterAdult}
                            selected={quick.topic === "ADULT"}
                            onPress={() => set({ ...quick, topic: quick.topic === "ADULT" ? null : "ADULT" })}
                        />
                    ) : null}
                </Section>
                {qualities.length ? (
                    <Section title={t.liveFiltersQuality}>
                        {qualities.map((q) => (
                            <Chip
                                key={q}
                                label={QUALITY_LABEL[q]()}
                                selected={quick.quality === q}
                                onPress={() => set({ ...quick, quality: quick.quality === q ? null : q })}
                            />
                        ))}
                    </Section>
                ) : null}
                {genres.length ? (
                    <Section title={t.liveFiltersOnNow}>
                        {genres.map((g) => (
                            <Chip
                                key={g}
                                label={GENRE_LABEL[g]()}
                                selected={quick.onNow === g}
                                onPress={() => set({ ...quick, onNow: quick.onNow === g ? null : g })}
                            />
                        ))}
                    </Section>
                ) : null}
                {offers.guide || offers.catchUp || offers.watched || quick.withGuide || quick.catchUp || quick.watched ? (
                    <Section title={t.liveFiltersOnly}>
                        {offers.guide || quick.withGuide ? (
                            <Chip
                                label={t.liveFilterGuide}
                                selected={!!quick.withGuide}
                                onPress={() => set({ ...quick, withGuide: !quick.withGuide })}
                            />
                        ) : null}
                        {offers.catchUp || quick.catchUp ? (
                            <Chip
                                label={t.liveFilterCatchUp}
                                selected={!!quick.catchUp}
                                onPress={() => set({ ...quick, catchUp: !quick.catchUp })}
                            />
                        ) : null}
                        {offers.watched || quick.watched ? (
                            <Chip
                                label={t.liveFilterWatched}
                                selected={!!quick.watched}
                                onPress={() => set({ ...quick, watched: !quick.watched })}
                            />
                        ) : null}
                    </Section>
                ) : null}
                {languages.length > 1 ? (
                    <Section title={t.liveFiltersLanguage}>
                        {languages.map((lang) => (
                            <Chip
                                key={lang.code}
                                label={lang.code.toUpperCase()}
                                selected={quick.place?.kind === "language" && quick.place.code === lang.code}
                                onPress={() => togglePlace({ kind: "language", code: lang.code, tags: lang.tags })}
                            />
                        ))}
                    </Section>
                ) : null}
                {offers.regions.length > 1 ? (
                    <Section title={t.liveFiltersCountry}>
                        {offers.regions.map((tag) => (
                            <Chip
                                key={tag}
                                label={tag}
                                selected={quick.place?.kind === "country" && quick.place.tag === tag}
                                onPress={() => togglePlace({ kind: "country", tag })}
                            />
                        ))}
                    </Section>
                ) : null}
            </ScrollView>
        </Screen>
    );
}

function Section(props: { title: string; children: React.ReactNode }) {
    const dp = useDp();
    return (
        <View style={{ marginBottom: dp(18) }}>
            <Text style={{ color: colours.muted, fontSize: dp(16), marginBottom: dp(8) }}>{props.title}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: dp(10) }}>{props.children}</View>
        </View>
    );
}

function Chip(props: { label: string; selected: boolean; onPress: () => void }) {
    const dp = useDp();
    return (
        <Focusable
            onPress={props.onPress}
            accessibilityRole="button"
            accessibilityLabel={props.label}
            accessibilityState={{ selected: props.selected }}
            style={{
                paddingHorizontal: dp(16),
                paddingVertical: dp(10),
                borderRadius: dp(8),
                backgroundColor: props.selected ? colours.primarySoft : colours.card,
            }}
        >
            {() => <Text style={{ color: colours.text, fontSize: dp(16) }}>{props.label}</Text>}
        </Focusable>
    );
}
