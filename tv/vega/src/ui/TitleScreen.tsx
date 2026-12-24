// A movie's page (Play, or Resume where it was left and From the start, and Favourite) and a show's (its seasons and
// episodes, with each episode's real name from TMDB or the provider; Melvin, 2026-11-17: real names over "S1 E1").
// TMDB's details (summary, genres, running time, rating, backdrop, title logo and cast) fill in once read, and the playlist's own
// show meanwhile or when TMDB can't be reached. The remote starts on the likely choice: Resume or Play, or the first
// episode of the first season.
import { LIBRARY_COPIES_WORDS } from "@tuned/shared/library-copies-strings";
import { episodeArt, formatImdbVotes, type Details, type Person } from "@tuned/shared/tmdb";
import * as React from "react";
import { resumeFrom } from "@tuned/shared/player-prefs";
import { FlatList, Image, ScrollView, Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import type { Episode, Playable, Title } from "../core/models";
import { clockTime } from "../core/progress";
import { Poster } from "./BrowseScreen";
import { Brand, Button, Focusable, Screen, Skeleton, Spinner } from "./parts";
import { SourcePicker } from "./SourcePicker";
import { language, t } from "./strings";
import { TitleArt } from "./TitleArt";
import { colours, useDp } from "./theme";

const EPISODE_ROW = 88;

function Meta({ title, details, category }: { title: Title; details?: Details | null; category?: string }) {
    const dp = useDp();
    const hasScores = details && (details.tomatoMeter != null || details.popcornMeter != null || details.imdbRating != null);
    const rating = hasScores ? null : (details?.rating ?? title.rating);
    const genres = details?.genres.length ? details.genres.slice(0, 3).join(", ") : category;
    const line = [
        details?.certification,
        title.year ?? details?.year,
        rating ? t.rating(rating) : null,
        details?.runtime ? t.runtime(details.runtime) : null,
        genres,
    ]
        .filter(Boolean)
        .join("  ·  ");
    const scores = scoreLine(details);
    if (!line && !scores) return null;
    return (
        <View style={{ gap: dp(4) }}>
            {line ? <Text style={{ color: colours.muted, fontSize: dp(15) }}>{line}</Text> : null}
            {scores ? <Text style={{ color: colours.muted, fontSize: dp(14) }}>{scores}</Text> : null}
        </View>
    );
}

function scoreLine(details?: Details | null): string | null {
    if (!details) return null;
    const parts: string[] = [];
    if (details.tomatoMeter != null) parts.push(`Tomatometer ${details.tomatoMeter}%`);
    if (details.popcornMeter != null) parts.push(`Popcornmeter ${details.popcornMeter}%`);
    if (details.imdbRating != null) {
        const votes = formatImdbVotes(details.imdbVotes);
        parts.push(votes ? `IMDb ${details.imdbRating} (${votes})` : `IMDb ${details.imdbRating}`);
    }
    return parts.length ? parts.join("  ·  ") : null;
}

function Plot({ text, lines = 4 }: { text?: string | null; lines?: number }) {
    const dp = useDp();
    return text ? (
        <Text numberOfLines={lines} style={{ color: colours.text, fontSize: dp(15), lineHeight: dp(23), maxWidth: dp(600) }}>
            {text}
        </Text>
    ) : null;
}

/** While TMDB is asked, a spinner; if it can't be reached, a line saying the playlist's own details are shown. */
function DetailsStatus({ state, title }: { state: State; title: Title }) {
    const dp = useDp();
    const load = state.detailsLoad;
    if (load.id !== title.id) return null;
    if (load.busy) return <Spinner line={t.gettingDetails} />;
    return load.failed ? <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.detailsFailed}</Text> : null;
}

function Cast({ details, onOpen }: { details?: Details | null; onOpen: (person: Person) => void }) {
    const dp = useDp();
    const cast = (details?.cast ?? []).slice(0, 8);
    if (!cast.length) return null;
    return (
        <View style={{ gap: dp(8) }} accessibilityLabel={`${t.cast}: ${cast.map((c) => c.name).join(", ")}`}>
            <Text style={{ color: colours.muted, fontSize: dp(13), fontWeight: "600" }}>{t.cast}</Text>
            <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: dp(14) }}>
                {cast.map((c) => (
                    <Focusable
                        key={c.id}
                        onPress={() => onOpen(c)}
                        accessibilityRole="button"
                        accessibilityLabel={t.personOpen(c.name)}
                        style={{ width: dp(72), alignItems: "center", paddingVertical: dp(4), borderRadius: dp(10) }}
                    >
                        {() => (
                            <View style={{ width: dp(64), alignItems: "center", gap: dp(4) }}>
                                <View
                                    style={{
                                        width: dp(48),
                                        height: dp(48),
                                        borderRadius: dp(24),
                                        backgroundColor: colours.card2,
                                        overflow: "hidden",
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    {c.photo ? (
                                        <Image source={{ uri: c.photo }} style={{ width: dp(48), height: dp(48) }} />
                                    ) : (
                                        <Text style={{ color: colours.muted, fontSize: dp(15), fontWeight: "600" }}>
                                            {c.name.slice(0, 1)}
                                        </Text>
                                    )}
                                </View>
                                <Text numberOfLines={2} style={{ color: colours.text, fontSize: dp(11), textAlign: "center" }}>
                                    {c.name}
                                </Text>
                            </View>
                        )}
                    </Focusable>
                ))}
            </ScrollView>
        </View>
    );
}

function FavouriteButton({ model, state, title }: { model: AppModel; state: State; title: Title }) {
    const on = state.favourites.has(title.id);
    return (
        <Button label={on ? `★  ${t.unfavourite}` : `☆  ${t.favourite}`} onPress={() => void model.toggleFavourite(title.id, title.name)} />
    );
}

function MoviePage({ model, state, title, category }: { model: AppModel; state: State; title: Title; category?: string }) {
    const dp = useDp();
    const at = resumeFrom(state.prefs, state.positions[title.id]);
    const watched = state.watchedIds.has(title.id);
    const details = state.details[title.id];
    const copyWords = LIBRARY_COPIES_WORDS[language];
    return (
        <View style={{ gap: dp(14), flex: 1 }}>
            <TitleArt title={title.name} logo={details?.logo} size={30} />
            <Meta title={title} details={details} category={category} />
            <Plot text={title.plot ?? details?.overview} />
            <DetailsStatus state={state} title={title} />
            {state.switchingPlaylist ? <Spinner line={copyWords.switchingFrom(state.switchingPlaylist)} /> : null}
            <View style={{ flexDirection: "row", gap: dp(12), marginTop: dp(8), flexWrap: "wrap" }}>
                {at > 0 ? (
                    <>
                        <Button label={t.resume(clockTime(at))} filled start onPress={() => void model.playFilm(title, at)} />
                        <Button label={t.fromStart} onPress={() => void model.playFilm(title, 0)} />
                    </>
                ) : (
                    <Button label={t.play} filled start onPress={() => void model.playFilm(title, 0)} />
                )}
                {details?.trailer ? <Button label={t.trailer} onPress={() => model.openTrailer(details.trailer!)} /> : null}
                <FavouriteButton model={model} state={state} title={title} />
                {model.canUseLists() ? (
                    <Button label={`+  ${t.addToList}`} onPress={() => model.openAddToList(title.id, title.name)} />
                ) : null}
                <Button
                    label={watched ? t.markUnwatched : t.markWatched}
                    onPress={() => void model.setWatched(title.id, title.id, !watched)}
                />
            </View>
            <View style={{ marginTop: dp(10) }}>
                <Cast details={details} onOpen={(person) => model.openPerson(person.id, person.name)} />
            </View>
            {state.playSources ? <SourcePicker model={model} sources={state.playSources} /> : null}
        </View>
    );
}

function EpisodeRow({
    episode,
    name: ownName,
    still,
    at,
    watched,
    isNew,
    onPress,
    start,
    showFocused,
}: {
    episode: Episode;
    name: string | null;
    still: string | null;
    at: number;
    watched?: boolean;
    isNew?: boolean;
    onPress: () => void;
    start?: boolean;
    showFocused?: boolean;
}) {
    const dp = useDp();
    const name = ownName ?? t.episodeNumber(episode.episode);
    const bits = [t.seasonEpisode(episode.season, episode.episode), name, watched ? t.watched : null, isNew ? t.episodeNew : null].filter(
        Boolean,
    );
    return (
        <Focusable
            start={start}
            showFocused={showFocused}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={bits.join(", ")}
            style={{
                height: dp(EPISODE_ROW - 6),
                marginBottom: dp(6),
                paddingHorizontal: dp(10),
                flexDirection: "row",
                alignItems: "center",
                gap: dp(12),
                backgroundColor: colours.card,
            }}
        >
            {() => (
                <>
                    <View
                        style={{
                            width: dp(112),
                            aspectRatio: 16 / 9,
                            borderRadius: dp(6),
                            backgroundColor: colours.card2,
                            overflow: "hidden",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        {still ? (
                            <Image source={{ uri: still }} style={{ width: "100%", height: "100%" }} />
                        ) : (
                            <Text style={{ color: colours.muted, fontSize: dp(16) }}>▶</Text>
                        )}
                    </View>
                    <Text
                        accessibilityLabel={watched ? t.watched : undefined}
                        style={{
                            width: dp(22),
                            color: watched ? colours.text : colours.muted,
                            fontSize: dp(14),
                            fontWeight: "700",
                            textAlign: "center",
                        }}
                    >
                        {watched ? "✓" : ""}
                    </Text>
                    <Text style={{ width: dp(56), color: colours.muted, fontSize: dp(13), fontVariant: ["tabular-nums"] }}>
                        {t.episodeShort(episode.season, episode.episode)}
                    </Text>
                    <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(16), fontWeight: "500" }}>
                            {name}
                        </Text>
                        {episode.plot ? (
                            <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(12) }}>
                                {episode.plot}
                            </Text>
                        ) : null}
                    </View>
                    {isNew ? (
                        <Text
                            style={{
                                color: colours.onPrimarySoft,
                                backgroundColor: colours.primarySoft,
                                overflow: "hidden",
                                borderRadius: dp(10),
                                paddingHorizontal: dp(8),
                                paddingVertical: dp(2),
                                fontSize: dp(11),
                                fontWeight: "600",
                            }}
                        >
                            {t.episodeNew}
                        </Text>
                    ) : null}
                    {at > 0 ? <Text style={{ color: colours.teal, fontSize: dp(12) }}>{t.resume(clockTime(at))}</Text> : null}
                </>
            )}
        </Focusable>
    );
}

function ShowPage({
    model,
    state,
    title,
    category,
    focusEpisode,
}: {
    model: AppModel;
    state: State;
    title: Title;
    category?: string;
    focusEpisode?: string;
}) {
    const dp = useDp();
    const episodes = model.episodesOf(title);
    const load = state.episodesLoad;
    const seasons = React.useMemo(() => [...new Set((episodes ?? []).map((e) => e.season))].sort((a, b) => a - b), [episodes]);
    const [season, setSeason] = React.useState<number | null>(null);
    const shown = season ?? seasons[0] ?? 1;
    const inSeason = React.useMemo(() => (episodes ?? []).filter((e) => e.season === shown), [episodes, shown]);
    const details = state.details[title.id];
    // Only the season on screen is asked of TMDB; answers are cached on the stick.
    React.useEffect(() => {
        if (title.kind === "show" && details) void model.loadSeason(title, shown);
    }, [model, title, details, shown]);
    const seasonInfo = details ? state.seasons[`${details.tmdbId}:${shown}`] : undefined;
    const playable = (e: Episode): Playable => {
        const name = model.episodeName(title, e);
        return {
            id: e.id,
            titleId: title.id,
            title: title.name,
            subtitle: name ? `${t.seasonEpisode(e.season, e.episode)}: ${name}` : t.seasonEpisode(e.season, e.episode),
            url: e.url,
            scrobble: {
                type: "episode",
                show: title.name,
                year: title.year,
                season: e.season,
                episode: e.episode,
                tmdbId: details?.tmdbId,
            },
        };
    };
    const play = (e: Episode) => {
        const all = (episodes ?? []).map(playable);
        const at = all.findIndex((item) => item.id === e.id);
        const item = { ...playable(e), queue: at >= 0 ? all.slice(at) : all };
        void model.playVod(item, resumeFrom(state.prefs, state.positions[e.id]));
    };

    let list: React.ReactNode;
    if (!episodes) {
        list =
            load.id === title.id && load.failed ? (
                <View style={{ gap: dp(12) }}>
                    <Text style={{ color: colours.danger, fontSize: dp(15), lineHeight: dp(22) }}>{t.episodesFailed}</Text>
                    <View style={{ flexDirection: "row" }}>
                        <Button label={t.tryAgain} filled start onPress={() => void model.loadEpisodes(title)} />
                    </View>
                </View>
            ) : (
                <Skeleton kind="rows" count={4} line={t.loadingEpisodes} />
            );
    } else if (!episodes.length) {
        list = <Text style={{ color: colours.muted, fontSize: dp(15) }}>{t.noEpisodes}</Text>;
    } else {
        list = (
            <View style={{ flex: 1, gap: dp(10) }}>
                {seasons.length > 1 ? (
                    <ScrollView
                        horizontal
                        style={{ flexGrow: 0, minHeight: dp(44) }}
                        contentContainerStyle={{ gap: dp(8), paddingVertical: dp(2) }}
                    >
                        {seasons.map((s) => (
                            <Focusable
                                key={s}
                                onPress={() => setSeason(s)}
                                onFocus={() => setSeason(s)}
                                accessibilityRole="tab"
                                accessibilityLabel={t.season(s)}
                                accessibilityState={{ selected: s === shown }}
                                style={{
                                    minHeight: dp(34),
                                    paddingHorizontal: dp(14),
                                    borderRadius: dp(17),
                                    justifyContent: "center",
                                    backgroundColor: s === shown ? colours.primarySoft : colours.card,
                                }}
                            >
                                {() => (
                                    <Text
                                        style={{
                                            color: s === shown ? colours.onPrimarySoft : colours.text,
                                            fontSize: dp(14),
                                            fontWeight: "500",
                                        }}
                                    >
                                        {t.season(s)}
                                    </Text>
                                )}
                            </Focusable>
                        ))}
                    </ScrollView>
                ) : null}
                <FlatList
                    key={String(shown)}
                    data={inSeason}
                    keyExtractor={(e) => e.id}
                    getItemLayout={(_, index) => ({ length: dp(EPISODE_ROW), offset: dp(EPISODE_ROW) * index, index })}
                    initialNumToRender={8}
                    windowSize={5}
                    ListFooterComponent={
                        <View style={{ marginTop: dp(8) }}>
                            <Cast details={details} onOpen={(person) => model.openPerson(person.id, person.name)} />
                        </View>
                    }
                    renderItem={({ item, index }) => (
                        <EpisodeRow
                            episode={item}
                            name={model.episodeName(title, item)}
                            still={episodeArt(seasonInfo, item.episode, item.logo)}
                            at={state.positions[item.id] ?? 0}
                            watched={state.watchedIds.has(item.id)}
                            isNew={state.freshEpisodes.has(item.id)}
                            start={index === 0}
                            showFocused={item.id === focusEpisode}
                            onPress={() => play(item)}
                        />
                    )}
                />
            </View>
        );
    }

    const allWatched = !!inSeason.length && inSeason.every((e) => state.watchedIds.has(e.id));

    return (
        <View style={{ gap: dp(10), flex: 1 }}>
            <TitleArt title={title.name} logo={details?.logo} size={28} height={72} />
            <View style={{ flexDirection: "row", gap: dp(14), alignItems: "baseline" }}>
                <Meta title={title} details={details} category={category} />
                {episodes?.length ? (
                    <Text style={{ color: colours.muted, fontSize: dp(15) }}>{t.episodeCount(episodes.length)}</Text>
                ) : null}
            </View>
            <Plot text={title.plot ?? details?.overview} lines={2} />
            <View style={{ flexDirection: "row", gap: dp(12), alignItems: "center", flexWrap: "wrap" }}>
                <FavouriteButton model={model} state={state} title={title} />
                {details?.trailer ? <Button label={t.trailer} onPress={() => model.openTrailer(details.trailer!)} /> : null}
                {episodes?.length ? (
                    <Button
                        label={model.showWatched(title) ? t.markShowUnwatched : t.markShowWatched}
                        onPress={() => void model.setShowWatched(title, !model.showWatched(title))}
                    />
                ) : null}
                {episodes?.length ? (
                    <Button
                        label={allWatched ? t.markSeasonUnwatched : t.markSeasonWatched}
                        onPress={() => void model.setSeasonWatched(title, shown, !allWatched)}
                    />
                ) : null}
                <DetailsStatus state={state} title={title} />
            </View>
            <View style={{ flex: 1, marginTop: dp(4) }}>{list}</View>
            {!episodes?.length ? (
                <View style={{ marginTop: dp(4) }}>
                    <Cast details={details} onOpen={(person) => model.openPerson(person.id, person.name)} />
                </View>
            ) : null}
        </View>
    );
}

export function TitleScreen({ model, state, focusEpisode }: { model: AppModel; state: State; focusEpisode?: string }) {
    const dp = useDp();
    const title = state.title;
    if (!title) return null;
    const categories = title.kind === "movie" ? state.library?.movieCategories : state.library?.showCategories;
    const category = categories?.find((c) => c.id === title.categoryId)?.name;
    const details = state.details[title.id];
    const shown = title.poster || !details?.poster ? title : { ...title, poster: details.poster };
    return (
        <Screen backdrop={details?.backdrop}>
            <Brand />
            <View style={{ flex: 1, flexDirection: "row", gap: dp(28), marginTop: dp(18) }}>
                <Poster title={shown} width={dp(200)} height={dp(300)} watched={title.kind === "movie" && state.watchedIds.has(title.id)} />
                {title.kind === "movie" ? (
                    <MoviePage model={model} state={state} title={title} category={category} />
                ) : (
                    <ShowPage key={title.id} model={model} state={state} title={title} category={category} focusEpisode={focusEpisode} />
                )}
            </View>
        </Screen>
    );
}
