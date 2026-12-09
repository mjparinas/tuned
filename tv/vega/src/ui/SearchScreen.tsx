// Search across the playlist's channels, movies, shows and programme titles in the guide already on the stick, as on
// Android (playlist.md › Whole-guide search). Accents and punctuation don't matter, and every word typed must start a
// word of the name or title. A channel or a programme on now plays; a later programme opens the guide grid on it; a
// movie or show opens its page. Voice uses the stick's keyboard / Alexa mic while Search is focused — Vega has no
// app-level SpeechRecognizer (tv-parity › Voice search).
import * as React from "react";
import { FlatList, Text, TextInput, View } from "react-native";
import type { AppModel, Found, LockMark, State } from "../app/model";
import { Poster } from "./BrowseScreen";
import { LockBadge, lockWords } from "./Locks";
import { Button, Focusable, ProgressBar, Screen, Spinner } from "./parts";
import { t } from "./strings";
import { TopBar } from "./TopBar";
import { colours, useDp } from "./theme";

const ROW = 64;
const HEAD = 36;

function guideWhen(found: Extract<Found, { kind: "guide" }>, now: number): string {
    if (found.start <= now && found.stop > now) return t.guideWhen(t.guideOnNow, found.channel.name);
    const start = new Date(found.start);
    const today = new Date(now);
    const at =
        start.toDateString() === today.toDateString()
            ? start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
            : start.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
    return t.guideWhen(at, found.channel.name);
}

type Row = { kind: "header"; label: string; key: string } | { kind: "result"; found: Found; key: string };

function rowsOf(results: Found[]): Row[] {
    const out: Row[] = [];
    const push = (label: string, items: Found[]) => {
        if (!items.length) return;
        out.push({ kind: "header", label, key: `h:${label}` });
        for (const found of items) {
            const key =
                found.kind === "live"
                    ? `c:${found.channel.id}`
                    : found.kind === "guide"
                      ? `g:${found.channel.id}:${found.start}:${found.title}`
                      : `${found.kind}:${found.title.id}`;
            out.push({ kind: "result", found, key });
        }
    };
    // Live TV, Movies and Shows first (same order as Android Search), then In the guide.
    push(
        t.liveTv,
        results.filter((r) => r.kind === "live"),
    );
    push(
        t.movies,
        results.filter((r) => r.kind === "movie"),
    );
    push(
        t.shows,
        results.filter((r) => r.kind === "show"),
    );
    push(
        t.inGuide,
        results.filter((r) => r.kind === "guide"),
    );
    return out;
}

function ResultRow({ found, lock, onPress, showFocused }: { found: Found; lock: LockMark; onPress: () => void; showFocused?: boolean }) {
    const dp = useDp();
    const now = Date.now();
    const name = found.kind === "live" ? found.channel.name : found.kind === "guide" ? found.title : found.title.name;
    const kind =
        found.kind === "live" ? t.liveTv : found.kind === "guide" ? guideWhen(found, now) : found.kind === "movie" ? t.movies : t.shows;
    const extra =
        found.kind === "live"
            ? String(found.channel.number)
            : found.kind === "guide"
              ? ""
              : found.title.year
                ? String(found.title.year)
                : "";
    return (
        <Focusable
            onPress={onPress}
            showFocused={showFocused}
            accessibilityRole="button"
            accessibilityLabel={[name, lockWords(lock), kind].filter(Boolean).join(", ")}
            style={{
                height: dp(ROW - 6),
                marginBottom: dp(6),
                paddingHorizontal: dp(12),
                flexDirection: "row",
                alignItems: "center",
                gap: dp(14),
                backgroundColor: colours.card,
            }}
        >
            {() => (
                <>
                    {found.kind === "movie" || found.kind === "show" ? (
                        <Poster title={found.title} width={dp(34)} height={dp(50)} />
                    ) : (
                        <View
                            style={{
                                width: dp(34),
                                height: dp(50),
                                borderRadius: dp(6),
                                backgroundColor: colours.card2,
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Text style={{ color: colours.muted, fontSize: dp(11), fontWeight: "600" }}>
                                {(found.kind === "guide" ? found.channel.name : name).slice(0, 3).toUpperCase()}
                            </Text>
                        </View>
                    )}
                    <Text numberOfLines={1} style={{ flex: 1, color: colours.text, fontSize: dp(16), fontWeight: "500" }}>
                        {name}
                    </Text>
                    <LockBadge mark={lock} />
                    {extra ? <Text style={{ color: colours.muted, fontSize: dp(13), fontVariant: ["tabular-nums"] }}>{extra}</Text> : null}
                    <Text
                        numberOfLines={1}
                        style={{
                            maxWidth: dp(found.kind === "guide" ? 200 : 80),
                            textAlign: "right",
                            color: colours.primary,
                            fontSize: dp(12),
                        }}
                    >
                        {kind}
                    </Text>
                </>
            )}
        </Focusable>
    );
}

export function SearchScreen({ model, state, focusFirst }: { model: AppModel; state: State; focusFirst?: boolean }) {
    const dp = useDp();
    const [typed, setTyped] = React.useState(state.query);
    const inputRef = React.useRef<TextInput>(null);
    React.useEffect(() => {
        const timer = setTimeout(() => model.setQuery(typed), 250);
        return () => clearTimeout(timer);
    }, [model, typed]);
    const results = React.useMemo(
        () => model.results(),
        [model, state.query, state.lineup, state.library, state.grid, state.guide, state.guideHits, state.favourites],
    );
    const rows = React.useMemo(() => rowsOf(results), [results]);
    const [focused, setFocused] = React.useState(false);
    const load = state.gridLoad.busy && !state.searchGuideLoad.progress ? state.gridLoad : state.searchGuideLoad;
    const pick = (found: Found) => {
        if (found.kind === "live") return void model.play(found.channel);
        if (found.kind === "guide") return void model.openGuideHit(found);
        return void model.openTitle(found.title);
    };
    // Mic left of the box (Android TV): focuses Search so the stick keyboard / Alexa remote mic can dictate into it.
    const startVoice = () => {
        inputRef.current?.focus();
    };
    return (
        <Screen>
            <TopBar model={model} state={state} tab="search" />
            <View style={{ flex: 1, marginTop: dp(16), gap: dp(14) }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(10), maxWidth: dp(640) }}>
                    <Focusable
                        start={!state.query}
                        onPress={startVoice}
                        accessibilityRole="button"
                        accessibilityLabel={t.voiceSearch}
                        accessibilityHint={t.voiceHint}
                        style={{
                            width: dp(48),
                            height: dp(48),
                            borderRadius: dp(12),
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: colours.card,
                        }}
                    >
                        {() => <Text style={{ color: colours.text, fontSize: dp(22) }}>🎙</Text>}
                    </Focusable>
                    <TextInput
                        ref={inputRef}
                        value={typed}
                        onChangeText={setTyped}
                        placeholder={t.searchHint}
                        placeholderTextColor={colours.muted}
                        accessibilityLabel={t.search}
                        accessibilityHint={t.voiceHint}
                        autoFocus={false}
                        hasTVPreferredFocus={false}
                        onFocus={() => setFocused(true)}
                        onBlur={() => setFocused(false)}
                        returnKeyType="search"
                        style={{
                            flex: 1,
                            height: dp(48),
                            borderRadius: dp(12),
                            paddingHorizontal: dp(16),
                            backgroundColor: colours.card,
                            color: colours.text,
                            fontSize: dp(17),
                            borderWidth: dp(2),
                            borderColor: focused ? colours.focus : "transparent",
                        }}
                    />
                </View>
                {!typed.trim() ? <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.voiceHint}</Text> : null}
                {load.busy ? (
                    <View style={{ gap: dp(6) }}>
                        <Spinner line={[load.progress?.label ?? t.gettingGuide, load.progress?.eta].filter(Boolean).join(" · ")} />
                        <ProgressBar share={load.progress?.total ? (load.progress.loaded ?? 0) / load.progress.total : null} />
                    </View>
                ) : load.result && !load.result.ok ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14) }}>
                        <Text style={{ flex: 1, color: colours.danger, fontSize: dp(14) }}>{load.result.text}</Text>
                        <Button label={t.tryAgain} onPress={() => void model.loadSearchGuide()} />
                    </View>
                ) : null}
                {state.query.trim() && !results.length && !load.busy ? (
                    <Text style={{ color: colours.muted, fontSize: dp(15) }}>{t.noResults(state.query.trim())}</Text>
                ) : null}
                <FlatList
                    data={rows}
                    keyExtractor={(row) => row.key}
                    initialNumToRender={10}
                    windowSize={5}
                    removeClippedSubviews
                    renderItem={({ item, index }) =>
                        item.kind === "header" ? (
                            <Text
                                style={{
                                    color: colours.text,
                                    fontSize: dp(16),
                                    fontWeight: "600",
                                    height: dp(HEAD),
                                    marginTop: dp(index === 0 ? 0 : 8),
                                    marginBottom: dp(4),
                                }}
                            >
                                {item.label}
                            </Text>
                        ) : (
                            <ResultRow
                                found={item.found}
                                lock={item.found.kind === "live" ? model.lockMark(item.found.channel) : "none"}
                                showFocused={focusFirst && index === rows.findIndex((r) => r.kind === "result")}
                                onPress={() => pick(item.found)}
                            />
                        )
                    }
                />
            </View>
        </Screen>
    );
}
