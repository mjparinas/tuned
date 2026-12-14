// For you (docs/decisions/home.md): a hero and personal shelves, so opening Tuned offers something to watch without
// picking Live TV, Movies or Shows first, which stay one click away on the top bar. Shelves come from the stick first
// (Continue watching, live events, favourites, popular by rating); Trakt's watchlist and TMDB's trending list are
// matched into the playlist once the first screen has settled (the model's QuietStart), and only titles the playlist
// has are shown. Nothing here previews a stream. The remote starts on More info; left and right move the hero.
import { useTVEventHandler, type HWEvent } from "@amazon-devices/react-native-kepler";
import { FOR_YOU_WORDS, type ForYouWords } from "@tuned/shared/for-you-strings";
import { heroStep, type HeroBadge, type HeroPick } from "@tuned/shared/for-you";
import { HERO_ADVANCE_MS } from "@tuned/shared/hero-picks";
import { liveAt, sportKind, type LiveEvent } from "@tuned/shared/events";
import { SPORT_COLOURS, sportIconDataUri } from "@tuned/shared/sport-icons";
import * as React from "react";
import { FlatList, Image, ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import type { AppModel, State } from "../app/model";
import type { Channel, Title } from "../core/models";
import { Poster } from "./BrowseScreen";
import { Button, ChannelLogo, Focusable, Screen, Skeleton } from "./parts";
import { language, locale, t } from "./strings";
import { TopBar } from "./TopBar";
import { useColours, useDp } from "./theme";

const HOUR = 3600_000;
const POSTER_W = 110;
const POSTER_H = 165;

const words = (): ForYouWords => FOR_YOU_WORDS[language];

const BADGES: Record<HeroBadge, (w: ForYouWords) => string> = {
    continue: (w) => w.heroContinue,
    favourite: (w) => w.heroFavourite,
    popular: (w) => w.heroPopular,
};

/** Tune shows when the event is on or starts within the hour, or its name gives no time; before that, a bell. */
const tunable = (e: LiveEvent, now: number) => !e.timeKnown || e.start - now <= HOUR;

function clockOf(ms: number): string {
    try {
        return new Date(ms).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
    } catch {
        return new Date(ms).toTimeString().slice(0, 5);
    }
}

export function ForYouScreen({
    model,
    state,
    fixedNow,
    showFocused,
}: {
    model: AppModel;
    state: State;
    /** The preview's clock, so its pictures don't change. */
    fixedNow?: number;
    /** The preview draws More info focused. */
    showFocused?: boolean;
}) {
    const dp = useDp();
    const colours = useColours();
    const w = words();
    const [clock, setClock] = React.useState(Date.now());
    // Events move on: built again each minute from what the stick has.
    React.useEffect(() => {
        if (fixedNow !== undefined) return;
        const timer = setInterval(() => {
            setClock(Date.now());
            model.buildEvents();
        }, 60_000);
        return () => clearInterval(timer);
    }, [model, fixedNow]);
    const now = fixedNow ?? clock;
    const shelves = React.useMemo(
        () => model.forYouShelves(now),
        // The shelves change with what the stick has: the library, favourites, progress, ratings, events and hiding.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [
            model,
            now,
            state.library,
            state.lineup,
            state.favourites,
            state.watching,
            state.details,
            state.events,
            state.forYouNet,
            state.prefs,
        ],
    );
    const progress = React.useMemo(() => {
        const map = new Map<string, number>();
        for (const x of state.watching) if (!map.has(x.titleId) && x.length > 0) map.set(x.titleId, x.at / x.length);
        return map;
    }, [state.watching]);
    const openTitle = (title: Title) => void model.openTitle(title);
    const waiting = !state.library && !shelves.channels.length && !shelves.events.length;
    const empty =
        !waiting &&
        !shelves.hero.length &&
        !shelves.events.length &&
        !shelves.channels.length &&
        !shelves.newForYou.length &&
        !shelves.watchlist.length &&
        !shelves.becauseYouWatched.length &&
        !shelves.trendingMovies.length &&
        !shelves.trendingShows.length;
    return (
        <Screen>
            <TopBar model={model} state={state} tab="forYou" />
            {waiting ? (
                <View style={{ marginTop: dp(14), gap: dp(14) }}>
                    <View style={{ height: dp(220), borderRadius: dp(18), backgroundColor: colours.card }} />
                    <Skeleton kind="posters" count={6} />
                </View>
            ) : (
                <ScrollView style={{ flex: 1, marginTop: dp(12) }} contentContainerStyle={{ paddingBottom: dp(24), gap: dp(14) }}>
                    {shelves.hero.length ? (
                        <Hero
                            picks={shelves.hero}
                            state={state}
                            w={w}
                            start
                            showFocused={showFocused}
                            still={fixedNow !== undefined}
                            onMore={openTitle}
                        />
                    ) : null}
                    {empty ? <Text style={{ color: colours.muted, fontSize: dp(16) }}>{w.empty}</Text> : null}
                    <TitleShelf
                        title={t.continueWatching}
                        items={shelves.continuing}
                        progress={progress}
                        onPress={openTitle}
                        start={!shelves.hero.length}
                    />
                    <TitleShelf
                        title={w.newForYou}
                        items={shelves.newForYou}
                        onPress={openTitle}
                        more={() => void model.openBrowse("shows")}
                        w={w}
                        subtitle={(title) => {
                            const n = model.newEpisodesFor(title);
                            return n > 0 ? t.newEpisodes(n) : null;
                        }}
                    />
                    <EventShelf title={w.liveEvents} events={shelves.events} now={now} state={state} model={model} w={w} />
                    <ChannelShelf title={w.favouriteChannels} channels={shelves.channels} model={model} w={w} />
                    <TitleShelf
                        title={w.favouriteMovies}
                        items={shelves.favouriteMovies}
                        onPress={openTitle}
                        more={() => void model.openBrowse("movies")}
                        w={w}
                    />
                    <TitleShelf
                        title={w.favouriteShows}
                        items={shelves.favouriteShows}
                        onPress={openTitle}
                        more={() => void model.openBrowse("shows")}
                        w={w}
                    />
                    {shelves.becauseYouSeed && shelves.becauseYouWatched.length ? (
                        <TitleShelf
                            title={w.becauseYouWatched(shelves.becauseYouSeed)}
                            items={shelves.becauseYouWatched}
                            onPress={openTitle}
                        />
                    ) : null}
                    <TitleShelf title={w.watchlist} items={shelves.watchlist} onPress={openTitle} />
                    <TitleShelf
                        title={w.trendingMovies}
                        items={shelves.trendingMovies}
                        onPress={openTitle}
                        more={() => void model.openBrowse("movies")}
                        w={w}
                    />
                    <TitleShelf
                        title={w.trendingShows}
                        items={shelves.trendingShows}
                        onPress={openTitle}
                        more={() => void model.openBrowse("shows")}
                        w={w}
                    />
                    <TitleShelf
                        title={w.popularMovies}
                        items={shelves.popularMovies}
                        onPress={openTitle}
                        more={() => void model.openBrowse("movies")}
                        w={w}
                    />
                    <TitleShelf
                        title={w.popularShows}
                        items={shelves.popularShows}
                        onPress={openTitle}
                        more={() => void model.openBrowse("shows")}
                        w={w}
                    />
                </ScrollView>
            )}
        </Screen>
    );
}

function Hero({
    picks,
    state,
    w,
    start,
    showFocused,
    still,
    onMore,
}: {
    picks: HeroPick<Title>[];
    state: State;
    w: ForYouWords;
    start?: boolean;
    showFocused?: boolean;
    /** The preview holds the first page. */
    still?: boolean;
    onMore: (title: Title) => void;
}) {
    const dp = useDp();
    const colours = useColours();
    const [page, setPage] = React.useState(0);
    const [moved, setMoved] = React.useState(false);
    const [focused, setFocused] = React.useState(false);
    const count = picks.length;
    const at = Math.min(page, count - 1);
    const pick = picks[at];
    // About every six seconds to the next, until the remote moves it.
    React.useEffect(() => {
        if (still || moved || count < 2) return;
        const timer = setTimeout(() => setPage((p) => heroStep(p, 1, count)), HERO_ADVANCE_MS);
        return () => clearTimeout(timer);
    }, [page, moved, count, still]);
    useTVEventHandler((event: HWEvent) => {
        if (!focused || event.eventKeyAction === 1) return;
        if (event.eventType !== "left" && event.eventType !== "right") return;
        setMoved(true);
        setPage((p) => heroStep(p, event.eventType === "right" ? 1 : -1, count));
    });
    if (!pick) return null;
    const title = pick.item;
    const d = state.details[title.id] ?? null;
    const image = d?.backdrop ?? d?.poster ?? title.poster;
    const year = d?.year ?? title.year;
    const rating = d?.rating ?? title.rating;
    const line = [year ? String(year) : null, rating ? `★ ${rating.toFixed(1)}` : null].filter(Boolean).join("  ·  ");
    const shade = {
        experimental_backgroundImage: `linear-gradient(90deg, rgba(18, 16, 24, 0.96) 0%, rgba(18, 16, 24, 0.72) 48%, rgba(18, 16, 24, 0.08) 100%)`,
        backgroundImage: `linear-gradient(90deg, rgba(18, 16, 24, 0.96) 0%, rgba(18, 16, 24, 0.72) 48%, rgba(18, 16, 24, 0.08) 100%)`,
    } as unknown as ViewStyle;
    return (
        <View
            accessibilityLabel={w.heroPage(at + 1, count)}
            style={{ height: dp(230), borderRadius: dp(18), overflow: "hidden", backgroundColor: colours.card }}
        >
            {image ? (
                <Image
                    source={{ uri: image }}
                    resizeMode="cover"
                    style={d?.backdrop ? StyleSheet.absoluteFill : { position: "absolute", right: 0, top: 0, bottom: 0, width: dp(160) }}
                    accessibilityIgnoresInvertColors
                />
            ) : null}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, shade]} />
            <View style={{ position: "absolute", left: dp(24), bottom: dp(20), width: "60%", gap: dp(6) }}>
                <View
                    style={{
                        alignSelf: "flex-start",
                        paddingHorizontal: dp(10),
                        paddingVertical: dp(3),
                        borderRadius: dp(10),
                        backgroundColor: colours.primarySoft,
                    }}
                >
                    <Text style={{ color: colours.onPrimarySoft, fontSize: dp(11), fontWeight: "700" }}>
                        {BADGES[pick.badge](w).toUpperCase()}
                    </Text>
                </View>
                <Text numberOfLines={2} style={{ color: colours.text, fontSize: dp(28), fontWeight: "700" }}>
                    {title.name}
                </Text>
                {line ? <Text style={{ color: colours.muted, fontSize: dp(13) }}>{line}</Text> : null}
                {d?.overview ? (
                    <Text numberOfLines={2} style={{ color: colours.muted, fontSize: dp(13), lineHeight: dp(19) }}>
                        {d.overview}
                    </Text>
                ) : null}
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(16), marginTop: dp(4) }}>
                    <View onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
                        <Button label={w.moreInfo} filled start={start} showFocused={showFocused} onPress={() => onMore(title)} />
                    </View>
                    {count > 1 ? (
                        <View
                            style={{ flexDirection: "row", gap: dp(6) }}
                            accessibilityElementsHidden
                            importantForAccessibility="no-hide-descendants"
                        >
                            {picks.map((p, i) => (
                                <View
                                    key={p.item.id}
                                    style={{
                                        width: i === at ? dp(18) : dp(7),
                                        height: dp(7),
                                        borderRadius: dp(4),
                                        backgroundColor: i === at ? colours.primary : "rgba(255,255,255,0.3)",
                                    }}
                                />
                            ))}
                        </View>
                    ) : null}
                </View>
            </View>
        </View>
    );
}

function ShelfTitle({ text }: { text: string }) {
    const dp = useDp();
    const colours = useColours();
    return <Text style={{ color: colours.text, fontSize: dp(18), fontWeight: "600", marginBottom: dp(6) }}>{text}</Text>;
}

function MoreCard({ w, onPress, width, height }: { w: ForYouWords; onPress: () => void; width: number; height: number }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <Focusable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={w.viewAll}
            motion="scale"
            style={{ width, height, marginRight: dp(8), alignItems: "center", justifyContent: "center", backgroundColor: colours.card2 }}
        >
            {() => <Text style={{ color: colours.primary, fontSize: dp(14), fontWeight: "600" }}>{w.viewAll}</Text>}
        </Focusable>
    );
}

function TitleShelf({
    title,
    items,
    onPress,
    progress,
    more,
    w,
    start,
    subtitle,
}: {
    title: string;
    items: Title[];
    onPress: (title: Title) => void;
    progress?: Map<string, number>;
    more?: () => void;
    w?: ForYouWords;
    start?: boolean;
    subtitle?: (title: Title) => string | null;
}) {
    const dp = useDp();
    const colours = useColours();
    if (!items.length) return null;
    return (
        <View>
            <ShelfTitle text={title} />
            <FlatList
                horizontal
                data={items}
                keyExtractor={(x) => x.id}
                initialNumToRender={8}
                windowSize={3}
                showsHorizontalScrollIndicator={false}
                renderItem={({ item, index }) => {
                    const line = subtitle?.(item) ?? null;
                    return (
                        <Focusable
                            start={start && index === 0}
                            onPress={() => onPress(item)}
                            accessibilityRole="button"
                            accessibilityLabel={[item.name, line, item.year ? String(item.year) : null].filter(Boolean).join(", ")}
                            motion="scale"
                            style={{ width: dp(POSTER_W + 8), padding: dp(4), marginRight: dp(4) }}
                            focusedStyle={{ backgroundColor: colours.card2 }}
                        >
                            {() => (
                                <View style={{ gap: dp(4) }}>
                                    <Poster title={item} width={dp(POSTER_W)} height={dp(POSTER_H)} progress={progress?.get(item.id)} />
                                    {line ? (
                                        <Text numberOfLines={1} style={{ color: colours.primary, fontSize: dp(12) }}>
                                            {line}
                                        </Text>
                                    ) : null}
                                    <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(13) }}>
                                        {item.name}
                                    </Text>
                                </View>
                            )}
                        </Focusable>
                    );
                }}
                ListFooterComponent={
                    more && w ? <MoreCard w={w} onPress={more} width={dp(POSTER_W + 8)} height={dp(POSTER_H + 8)} /> : null
                }
            />
        </View>
    );
}

function ChannelShelf({ title, channels, model, w }: { title: string; channels: Channel[]; model: AppModel; w: ForYouWords }) {
    const dp = useDp();
    const colours = useColours();
    if (!channels.length) return null;
    return (
        <View>
            <ShelfTitle text={title} />
            <FlatList
                horizontal
                data={channels}
                keyExtractor={(c) => c.id}
                initialNumToRender={8}
                windowSize={3}
                showsHorizontalScrollIndicator={false}
                renderItem={({ item }) => (
                    <Focusable
                        onPress={() => void model.play(item)}
                        accessibilityRole="button"
                        accessibilityLabel={item.name}
                        motion="scale"
                        style={{
                            width: dp(170),
                            height: dp(96),
                            marginRight: dp(8),
                            padding: dp(10),
                            gap: dp(6),
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: colours.card,
                        }}
                    >
                        {() => (
                            <>
                                <ChannelLogo name={item.name} logo={item.logo} width={dp(56)} height={dp(42)} />
                                <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(13) }}>
                                    {item.name}
                                </Text>
                            </>
                        )}
                    </Focusable>
                )}
                ListFooterComponent={<MoreCard w={w} onPress={() => model.go("live")} width={dp(170)} height={dp(96)} />}
            />
        </View>
    );
}

function EventShelf({
    title,
    events,
    now,
    state,
    model,
    w,
}: {
    title: string;
    events: LiveEvent[];
    now: number;
    state: State;
    model: AppModel;
    w: ForYouWords;
}) {
    const dp = useDp();
    const colours = useColours();
    if (!events.length) return null;
    return (
        <View>
            <ShelfTitle text={title} />
            <FlatList
                horizontal
                data={events}
                keyExtractor={(e) => `${e.key}:${e.start}:${e.channels[0]}`}
                initialNumToRender={6}
                windowSize={3}
                showsHorizontalScrollIndicator={false}
                renderItem={({ item: e }) => {
                    const live = liveAt(e, now);
                    const canTune = tunable(e, now);
                    const reminder = state.reminders.some((r) => r.channelId === e.channels[0] && r.start === e.start);
                    const when = live ? t.live : e.timeKnown ? clockOf(e.start) : t.noTime;
                    const action = canTune ? t.autoTune : reminder ? t.reminderSet : t.remindMe;
                    const sport = sportKind(e.title);
                    const look = SPORT_COLOURS[sport];
                    const glyph = sportIconDataUri(sport, look.glyph);
                    return (
                        <Focusable
                            onPress={() => (canTune ? void model.tuneEvent(e.title, e.channels) : void model.toggleEventReminder(e))}
                            accessibilityRole="button"
                            accessibilityLabel={`${e.title}, ${when}, ${t.onChannels(e.channels.length)}, ${action}`}
                            motion="scale"
                            style={{
                                width: dp(220),
                                height: dp(168),
                                marginRight: dp(8),
                                paddingBottom: dp(10),
                                gap: dp(4),
                                justifyContent: "flex-start",
                                backgroundColor: colours.card,
                                overflow: "hidden",
                            }}
                        >
                            {() => (
                                <>
                                    <View
                                        style={{
                                            height: dp(88),
                                            alignItems: "center",
                                            justifyContent: "center",
                                            backgroundColor: look.tile,
                                        }}
                                    >
                                        <Image
                                            source={{ uri: glyph }}
                                            style={{ width: dp(44), height: dp(44) }}
                                            accessibilityIgnoresInvertColors
                                        />
                                    </View>
                                    <Text
                                        style={{
                                            color: live ? colours.danger : colours.muted,
                                            fontSize: dp(12),
                                            fontWeight: live ? "700" : "500",
                                            paddingHorizontal: dp(12),
                                            marginTop: dp(6),
                                        }}
                                    >
                                        {when}
                                    </Text>
                                    <Text
                                        numberOfLines={2}
                                        style={{ color: colours.text, fontSize: dp(14), fontWeight: "600", paddingHorizontal: dp(12) }}
                                    >
                                        {e.title}
                                    </Text>
                                    <Text
                                        numberOfLines={1}
                                        style={{ color: colours.primary, fontSize: dp(12), fontWeight: "600", paddingHorizontal: dp(12) }}
                                    >
                                        {canTune ? action : `🔔 ${action}`}
                                    </Text>
                                </>
                            )}
                        </Focusable>
                    );
                }}
                ListFooterComponent={<MoreCard w={w} onPress={() => void model.openEvents()} width={dp(170)} height={dp(168)} />}
            />
        </View>
    );
}
