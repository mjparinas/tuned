// Live TV: the tabs along the top, categories down the left, channels beside them, both windowed lists so only the
// rows on screen exist (speed first). Each channel row shows what's on now and next from the short EPG / guide cache
// for visible rows only, as Android TV does. The remote starts on the channel last watched, or the first one; OK plays
// it. A refresh shows its step in the corner while the saved channels stay usable.
import * as React from "react";
import { FlatList, Image, Text, View, type ViewToken } from "react-native";
import { FAVOURITES, LIST, RECENT, type AppModel, type LockMark, type State } from "../app/model";
import type { Category, Channel } from "../core/models";
import { liveQuickEmpty } from "@tuned/shared/live-filters";
import { GuideGrid } from "./GuideGrid";
import { LiveFiltersPanel, liveQuickChipLabel } from "./LiveFilters";
import { LockBadge, lockWords } from "./Locks";
import { Button, Focusable, Screen, Spinner } from "./parts";
import { TopBar } from "./TopBar";
import { t } from "./strings";
import { colours, useDp } from "./theme";

/** Tall enough for the channel name plus Now and Next lines (Android TV's list row). */
const ROW = 72;

export function CategoryRow({
    name,
    count,
    selected,
    onPress,
    showFocused,
}: {
    name: string;
    count?: number;
    selected: boolean;
    onPress: () => void;
    showFocused?: boolean;
}) {
    const dp = useDp();
    return (
        <Focusable
            onPress={onPress}
            showFocused={showFocused}
            accessibilityRole="button"
            accessibilityLabel={name}
            accessibilityState={{ selected }}
            style={{
                minHeight: dp(40),
                paddingHorizontal: dp(12),
                justifyContent: "center",
                marginBottom: dp(2),
                backgroundColor: selected ? colours.primarySoft : "transparent",
            }}
        >
            {() => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(8) }}>
                    <Text
                        numberOfLines={1}
                        style={{
                            flex: 1,
                            color: selected ? colours.onPrimarySoft : colours.text,
                            fontSize: dp(14),
                            fontWeight: selected ? "600" : "400",
                        }}
                    >
                        {name}
                    </Text>
                    {count !== undefined ? <Text style={{ color: colours.muted, fontSize: dp(12) }}>{count}</Text> : null}
                </View>
            )}
        </Focusable>
    );
}

function ChannelRow({
    channel,
    now,
    next,
    pending,
    onPress,
    onLongPress,
    favourite,
    lock,
    start,
    showFocused,
    showNumber,
}: {
    channel: Channel;
    now: string | null;
    next: string | null;
    pending: boolean;
    onPress: () => void;
    onLongPress: () => void;
    favourite: boolean;
    lock: LockMark;
    start?: boolean;
    showFocused?: boolean;
    showNumber: boolean;
}) {
    const dp = useDp();
    const guideBits = [now ? `${t.now} ${now}` : pending ? "…" : null, next ? `${t.next} ${next}` : null].filter(Boolean).join(", ");
    const label = [
        showNumber ? String(channel.number) : null,
        channel.name,
        lockWords(lock),
        favourite ? t.favourites : null,
        guideBits || null,
    ]
        .filter(Boolean)
        .join(", ");
    return (
        <Focusable
            start={start}
            showFocused={showFocused}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={{
                height: dp(ROW - 4),
                marginBottom: dp(4),
                paddingHorizontal: dp(12),
                flexDirection: "row",
                alignItems: "center",
                gap: dp(14),
                backgroundColor: colours.card,
            }}
        >
            {() => (
                <>
                    {showNumber ? (
                        <Text style={{ width: dp(44), color: colours.muted, fontSize: dp(14), fontVariant: ["tabular-nums"] }}>
                            {channel.number}
                        </Text>
                    ) : null}
                    <View
                        style={{
                            width: dp(56),
                            height: dp(32),
                            borderRadius: dp(6),
                            backgroundColor: colours.card2,
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                        }}
                    >
                        {channel.logo ? (
                            <Image source={{ uri: channel.logo }} resizeMode="contain" style={{ width: dp(52), height: dp(28) }} />
                        ) : (
                            <Text style={{ color: colours.muted, fontSize: dp(12), fontWeight: "600" }}>
                                {channel.name.slice(0, 3).toUpperCase()}
                            </Text>
                        )}
                    </View>
                    <View style={{ flex: 1, justifyContent: "center", minHeight: dp(44) }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: dp(6) }}>
                            <Text numberOfLines={1} style={{ flexShrink: 1, color: colours.text, fontSize: dp(16), fontWeight: "500" }}>
                                {channel.name}
                            </Text>
                            <LockBadge mark={lock} />
                        </View>
                        {now || pending ? (
                            <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(12) }}>
                                {now ? `${t.now} · ${now}` : "…"}
                            </Text>
                        ) : null}
                        {next ? (
                            <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(12) }}>
                                {`${t.next} · ${next}`}
                            </Text>
                        ) : null}
                    </View>
                    {favourite ? <Text style={{ color: colours.primary, fontSize: dp(16) }}>★</Text> : null}
                </>
            )}
        </Focusable>
    );
}

export function LiveScreen({
    model,
    state,
    focusChannel,
    focusProgramme,
    fixedNow,
}: {
    model: AppModel;
    state: State;
    focusChannel?: string;
    /** For the preview's guide grid. */
    focusProgramme?: { channelId: string; start: number };
    fixedNow?: number;
}) {
    const dp = useDp();
    const lineup = state.lineup;
    const [filtersOpen, setFiltersOpen] = React.useState(false);
    const [hiddenNotice, setHiddenNotice] = React.useState<string | null>(null);
    // Hidden channels and categories (Settings › Content) are left out everywhere, counts included.
    const shown = React.useMemo(() => model.shownChannels(), [model, lineup, state.prefs]);
    const shownCategories = React.useMemo(
        () => model.shownCategories("live"),
        [model, lineup, state.prefs, state.prefs.pinnedGroups, state.prefs.hiddenGroups],
    );
    const counts = React.useMemo(() => {
        const out = new Map<string, number>();
        for (const c of shown) out.set(c.categoryId, (out.get(c.categoryId) ?? 0) + 1);
        return out;
    }, [shown]);
    const channels = React.useMemo(
        () => model.visibleChannels(),
        [model, shown, state.category, state.favourites, state.recent, state.lists, state.profileId, state.liveQuick],
    );
    const startId = state.channelId && channels.some((c) => c.id === state.channelId) ? state.channelId : channels[0]?.id;
    const startIndex = Math.max(
        0,
        channels.findIndex((c) => c.id === startId),
    );
    const favouriteCount = React.useMemo(() => shown.filter((c) => state.favourites.has(c.id)).length, [shown, state.favourites]);
    const recentCount = React.useMemo(() => {
        const visible = new Set(shown.map((c) => c.id));
        return state.recent.filter((w) => visible.has(w.id)).length;
    }, [shown, state.recent]);
    // Your own lists that hold a channel, after Favourites (lists.md); Recent follows, as on Android.
    const lists = React.useMemo(() => model.listCategories("live"), [model, shown, state.lists, state.profileId, state.account]);
    const listCounts = new Map(lists.map((l) => [l.id, l.count]));
    const categories: (Category | null)[] = [
        null,
        ...(favouriteCount || state.category === FAVOURITES ? [{ id: FAVOURITES, name: t.favourites }] : []),
        ...lists.map((l) => ({ id: l.id, name: l.name })),
        ...(recentCount || state.category === RECENT ? [{ id: RECENT, name: t.recent }] : []),
        ...shownCategories.filter((c) => counts.has(c.id)),
    ];
    const title =
        state.category === FAVOURITES
            ? t.favourites
            : state.category === RECENT
              ? t.recent
              : state.category?.startsWith(LIST)
                ? (lists.find((l) => l.id === state.category)?.name ?? "")
                : state.category
                  ? (lineup?.categories.find((c) => c.id === state.category)?.name ?? "")
                  : t.allChannels;
    // Live events first, as Android's chip is, when the playlist has sports or pay-per-view channels.
    const hasSports = React.useMemo(() => model.sportsChannels().length > 0, [model, shown]);
    const selectedCategory = state.category ? shownCategories.find((c) => c.id === state.category) : null;
    const canManageCategory = !!selectedCategory;

    // Tick so Now and Next move on when a programme ends, without waiting on another fetch.
    const [now, setNow] = React.useState(() => fixedNow ?? Date.now());
    React.useEffect(() => {
        if (fixedNow !== undefined) {
            setNow(fixedNow);
            return;
        }
        const timer = setInterval(() => setNow(Date.now()), 30_000);
        return () => clearInterval(timer);
    }, [fixedNow]);

    // The rows on screen, and a few either side, get their short EPG / guide (same window as the grid).
    const channelsRef = React.useRef(channels);
    channelsRef.current = channels;
    const onViewable = React.useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
        const indexes = viewableItems.map((v) => v.index ?? 0);
        if (!indexes.length) return;
        const from = Math.max(0, Math.min(...indexes) - 4);
        const to = Math.max(...indexes) + 5;
        void model.loadListRows(channelsRef.current.slice(from, to));
    }).current;
    React.useEffect(() => {
        if (state.prefs.liveGrid) return;
        void model.loadListRows(channels.slice(0, 12));
    }, [model, channels, state.prefs.liveGrid]);

    if (filtersOpen) {
        return <LiveFiltersPanel model={model} state={state} onClose={() => setFiltersOpen(false)} />;
    }

    return (
        <Screen>
            <TopBar
                model={model}
                state={state}
                tab="live"
                status={
                    state.refresh.busy ? (
                        <Spinner
                            line={
                                state.refresh.progress
                                    ? t.refreshStep(
                                          t.refreshing,
                                          state.refresh.progress.step,
                                          state.refresh.progress.steps,
                                          state.refresh.progress.label,
                                      )
                                    : t.refreshing
                            }
                        />
                    ) : state.refresh.result && !state.refresh.result.ok ? (
                        <Text numberOfLines={2} style={{ color: colours.danger, fontSize: dp(13), textAlign: "right" }}>
                            {t.refreshFailed}
                        </Text>
                    ) : null
                }
            />
            <View style={{ flex: 1, flexDirection: "row", gap: dp(20), marginTop: dp(14) }}>
                <View style={{ width: dp(230) }}>
                    {hasSports ? <CategoryRow name={t.liveEvents} selected={false} onPress={() => void model.openEvents()} /> : null}
                    <CategoryRow
                        name={liveQuickChipLabel(state.liveQuick)}
                        selected={!liveQuickEmpty(state.liveQuick)}
                        onPress={() => setFiltersOpen(true)}
                    />
                    <FlatList
                        data={categories}
                        keyExtractor={(c) => c?.id ?? "all"}
                        renderItem={({ item }) => {
                            const pinned =
                                item &&
                                item.id !== FAVOURITES &&
                                item.id !== RECENT &&
                                !item.id.startsWith(LIST) &&
                                model.categoryPinned(item.name);
                            const locked = !!item && !item.id.startsWith("__") && model.groupLocked(item.name);
                            return (
                                <CategoryRow
                                    name={item ? `${pinned ? "📌 " : ""}${locked ? "🔒 " : ""}${item.name}` : t.allChannels}
                                    count={
                                        item
                                            ? item.id === FAVOURITES
                                                ? favouriteCount
                                                : item.id === RECENT
                                                  ? recentCount
                                                  : (listCounts.get(item.id) ?? counts.get(item.id))
                                            : shown.length
                                    }
                                    selected={(item?.id ?? null) === state.category}
                                    onPress={() => model.pickCategory(item?.id ?? null)}
                                />
                            );
                        }}
                        initialNumToRender={14}
                        windowSize={5}
                    />
                    {canManageCategory ? (
                        <>
                            <CategoryRow
                                name={model.categoryPinned(selectedCategory!.name) ? t.groupUnpin : t.groupPin}
                                selected={false}
                                onPress={() => void model.toggleCategoryPin(selectedCategory!.name)}
                            />
                            <CategoryRow
                                name={t.groupHide}
                                selected={false}
                                onPress={() => {
                                    const name = selectedCategory!.name;
                                    void model.hideCategory(name).then(() => setHiddenNotice(name));
                                }}
                            />
                            {model.canChangeLocks() ? (
                                <CategoryRow
                                    name={model.groupLocked(selectedCategory!.name) ? t.lockGroupOff : t.lockGroup}
                                    selected={false}
                                    onPress={() => {
                                        const name = selectedCategory!.name;
                                        void model.setGroupLocked(name, !model.groupLocked(name));
                                    }}
                                />
                            ) : null}
                        </>
                    ) : null}
                    {hiddenNotice ? (
                        <View style={{ marginTop: dp(8), gap: dp(6) }}>
                            <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.groupHidden(hiddenNotice)}</Text>
                            <Button
                                label={t.groupHiddenUndo}
                                onPress={() => {
                                    void model.unhideCategory(hiddenNotice);
                                    setHiddenNotice(null);
                                }}
                            />
                        </View>
                    ) : null}
                </View>
                <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12), marginBottom: dp(10) }}>
                        <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(22), fontWeight: "600", flexShrink: 1 }}>
                            {title}
                        </Text>
                        <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.channels(channels.length)}</Text>
                        <Text numberOfLines={1} style={{ flex: 1, textAlign: "right", color: colours.muted, fontSize: dp(12) }}>
                            {state.prefs.liveGrid ? t.reminderOpenNote : model.canUseLists() ? t.listHint : t.favouriteHint}
                        </Text>
                        <Button
                            label={state.prefs.liveGrid ? t.listView : t.guideView}
                            onPress={() => void model.setPrefs({ liveGrid: !state.prefs.liveGrid })}
                        />
                    </View>
                    {channels.length && state.prefs.liveGrid ? (
                        <GuideGrid
                            model={model}
                            state={state}
                            channels={channels}
                            showFocused={focusProgramme ?? state.guideFocus ?? undefined}
                            now={fixedNow}
                        />
                    ) : channels.length ? (
                        <FlatList
                            data={channels}
                            keyExtractor={(c) => c.id}
                            getItemLayout={(_, index) => ({ length: dp(ROW), offset: dp(ROW) * index, index })}
                            initialScrollIndex={startIndex}
                            initialNumToRender={12}
                            maxToRenderPerBatch={12}
                            windowSize={5}
                            removeClippedSubviews
                            onViewableItemsChanged={onViewable}
                            viewabilityConfig={{ itemVisiblePercentThreshold: 10 }}
                            extraData={{ guide: state.guide, now, locks: state.prefs.locks, open: state.locksOpen }}
                            renderItem={({ item }) => {
                                const on = model.listNowNext(item.id, now);
                                return (
                                    <ChannelRow
                                        channel={item}
                                        now={on.now}
                                        next={on.next}
                                        pending={!on.known}
                                        start={item.id === startId}
                                        showFocused={item.id === focusChannel}
                                        favourite={state.favourites.has(item.id)}
                                        lock={model.lockMark(item)}
                                        showNumber={state.prefs.channelNumbers}
                                        onPress={() => void model.play(item)}
                                        onLongPress={() =>
                                            model.canUseLists() || model.canChangeLocks()
                                                ? model.openAddToList(item.id, item.name)
                                                : void model.toggleFavourite(item.id, item.name)
                                        }
                                    />
                                );
                            }}
                        />
                    ) : !liveQuickEmpty(state.liveQuick) ? (
                        <View style={{ gap: dp(12) }}>
                            <Text style={{ color: colours.muted, fontSize: dp(15) }}>{t.liveFiltersNone}</Text>
                            <Button label={t.liveFiltersClear} onPress={() => model.clearLiveQuick()} />
                        </View>
                    ) : (
                        <Text style={{ color: colours.muted, fontSize: dp(15) }}>{t.noChannels}</Text>
                    )}
                </View>
            </View>
        </Screen>
    );
}
