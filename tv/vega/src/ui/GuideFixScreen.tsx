// Per-channel guide fix on the Fire TV remote (playlist.md › Guide fixes): offset and remap, written back to the
// Tuned account. Up/down between rows, left/right adjust the offset, focus starts on Save. Extra guide links stay on
// the phone or website.
import { OFFSETS, isFixed, label } from "@tuned/shared/guide-apply";
import { guideChannelChoices, searchGuideChannels } from "@tuned/shared/guide-picker";
import * as React from "react";
import { FlatList, Text, TextInput, View } from "react-native";
import type { AppModel, State } from "../app/model";
import type { Channel } from "../core/models";
import { Brand, Button, Focusable, Screen } from "./parts";
import { t } from "./strings";
import { colours, useDp } from "./theme";

function stepOffset(current: number, delta: -1 | 1): number {
    const at = OFFSETS.indexOf(current);
    const from = at >= 0 ? at : OFFSETS.indexOf(0);
    return OFFSETS[Math.min(OFFSETS.length - 1, Math.max(0, from + delta))] ?? 0;
}

export function GuideFixScreen({ model, state, channel }: { model: AppModel; state: State; channel: Channel }) {
    const dp = useDp();
    const androidId = model.androidIdOf(channel.id) ?? "";
    const existing = state.guideFixes[androidId];
    const playlistTvgId = existing?.playlistTvgId ?? (channel.guideId && !isFixed(channel.guideId) ? channel.guideId : null);
    const [offset, setOffset] = React.useState(existing?.offsetMinutes ?? 0);
    const [guideId, setGuideId] = React.useState<string | null>(existing?.guideId ?? null);
    const [picking, setPicking] = React.useState(false);
    const [query, setQuery] = React.useState("");
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);

    const choices = React.useMemo(() => {
        const live = state.lineup?.channels ?? [];
        const guideIds = live.map((c) => c.guideId).filter((id): id is string => !!id);
        return guideChannelChoices(
            live.map((c) => ({ name: c.name, tvgId: c.guideId ?? null })),
            guideIds,
        );
    }, [state.lineup]);
    const filtered = React.useMemo(() => searchGuideChannels(choices, query), [choices, query]);
    const entryName = guideId ? (choices.find((c) => c.id === guideId)?.name ?? guideId) : t.guideFixEntryPlaylist;

    const save = async (clear = false) => {
        if (!androidId) {
            setError(t.guideFixFailed);
            return;
        }
        setBusy(true);
        setError(null);
        const problem = await model.saveGuideFix(
            clear || (!guideId && offset === 0)
                ? { op: "clear", itemId: androidId }
                : { op: "set", itemId: androidId, guideId, offsetMinutes: offset, playlistTvgId },
        );
        setBusy(false);
        if (problem) {
            setError(t.guideFixFailed);
            return;
        }
        model.go("live");
    };

    if (picking) {
        return (
            <Screen>
                <View
                    style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: dp(24), paddingVertical: dp(12), gap: dp(16) }}
                >
                    <Brand />
                    <Button label={t.back} onPress={() => setPicking(false)} />
                    <Text style={{ color: colours.text, fontSize: dp(22), fontWeight: "600" }}>{t.guideFixChoose}</Text>
                </View>
                <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder={t.guideFixSearch}
                    placeholderTextColor={colours.muted}
                    style={{
                        marginHorizontal: dp(24),
                        marginBottom: dp(12),
                        padding: dp(12),
                        borderRadius: dp(8),
                        backgroundColor: colours.card,
                        color: colours.text,
                        fontSize: dp(16),
                    }}
                />
                <FlatList
                    data={filtered}
                    keyExtractor={(c) => c.id}
                    ListEmptyComponent={<Text style={{ color: colours.muted, marginHorizontal: dp(24) }}>{t.guideFixNoResults}</Text>}
                    renderItem={({ item, index }) => (
                        <Focusable
                            start={index === 0}
                            onPress={() => {
                                setGuideId(item.id);
                                setPicking(false);
                            }}
                            style={{ paddingHorizontal: dp(24), paddingVertical: dp(14), backgroundColor: colours.card }}
                            focusedStyle={{ backgroundColor: colours.primarySoft }}
                        >
                            {() => (
                                <View>
                                    <Text style={{ color: colours.text, fontSize: dp(16) }}>{item.name}</Text>
                                    <Text style={{ color: colours.muted, fontSize: dp(13) }}>{item.id}</Text>
                                </View>
                            )}
                        </Focusable>
                    )}
                />
            </Screen>
        );
    }

    return (
        <Screen>
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: dp(24), paddingVertical: dp(12), gap: dp(16) }}>
                <Brand />
                <Button label={t.back} onPress={() => model.go("live")} />
                <Text style={{ color: colours.text, fontSize: dp(22), fontWeight: "600" }}>{t.guideFixTitle}</Text>
            </View>
            <Text style={{ color: colours.muted, marginHorizontal: dp(24), marginBottom: dp(12), fontSize: dp(14) }}>{channel.name}</Text>
            <Text style={{ color: colours.text, marginHorizontal: dp(24), marginBottom: dp(8), fontSize: dp(15), fontWeight: "600" }}>
                {t.guideFixOffset}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginHorizontal: dp(24), marginBottom: dp(16), gap: dp(12) }}>
                <Focusable
                    onPress={() => setOffset(stepOffset(offset, -1))}
                    style={{ padding: dp(12), borderRadius: dp(8), backgroundColor: colours.card2 }}
                    focusedStyle={{ backgroundColor: colours.primarySoft }}
                >
                    {() => <Text style={{ color: colours.text }}>{t.guideFixEarlier}</Text>}
                </Focusable>
                <Text style={{ flex: 1, textAlign: "center", color: colours.text, fontSize: dp(16) }}>
                    {offset === 0 ? t.guideFixNoOffset : label(offset)}
                </Text>
                <Focusable
                    onPress={() => setOffset(stepOffset(offset, 1))}
                    style={{ padding: dp(12), borderRadius: dp(8), backgroundColor: colours.card2 }}
                    focusedStyle={{ backgroundColor: colours.primarySoft }}
                >
                    {() => <Text style={{ color: colours.text }}>{t.guideFixLater}</Text>}
                </Focusable>
            </View>
            <Text style={{ color: colours.text, marginHorizontal: dp(24), marginBottom: dp(8), fontSize: dp(15), fontWeight: "600" }}>
                {t.guideFixEntry}
            </Text>
            <Text style={{ color: colours.muted, marginHorizontal: dp(24), marginBottom: dp(8) }}>{entryName}</Text>
            <View style={{ flexDirection: "row", marginHorizontal: dp(24), marginBottom: dp(16), gap: dp(12) }}>
                <Focusable
                    onPress={() => setPicking(true)}
                    style={{ padding: dp(12), borderRadius: dp(8), backgroundColor: colours.card2 }}
                    focusedStyle={{ backgroundColor: colours.primarySoft }}
                >
                    {() => <Text style={{ color: colours.text }}>{t.guideFixChoose}</Text>}
                </Focusable>
                {guideId ? (
                    <Focusable
                        onPress={() => setGuideId(null)}
                        style={{ padding: dp(12), borderRadius: dp(8), backgroundColor: colours.card2 }}
                        focusedStyle={{ backgroundColor: colours.primarySoft }}
                    >
                        {() => <Text style={{ color: colours.text }}>{t.guideFixEntryReset}</Text>}
                    </Focusable>
                ) : null}
            </View>
            {error ? <Text style={{ color: colours.danger, marginHorizontal: dp(24), marginBottom: dp(8) }}>{error}</Text> : null}
            <View style={{ flexDirection: "row", marginHorizontal: dp(24), gap: dp(12) }}>
                <Focusable
                    start
                    onPress={() => void save(false)}
                    style={{ padding: dp(14), borderRadius: dp(8), backgroundColor: colours.primary }}
                    focusedStyle={{ backgroundColor: colours.primarySoft }}
                >
                    {() => <Text style={{ color: colours.onPrimary, fontWeight: "600" }}>{busy ? t.guideFixSaving : t.guideFixSave}</Text>}
                </Focusable>
                {existing || guideId || offset ? (
                    <Focusable
                        onPress={() => void save(true)}
                        style={{ padding: dp(14), borderRadius: dp(8), backgroundColor: colours.card2 }}
                        focusedStyle={{ backgroundColor: colours.primarySoft }}
                    >
                        {() => <Text style={{ color: colours.text }}>{t.guideFixRemove}</Text>}
                    </Focusable>
                ) : null}
            </View>
            <Text style={{ color: colours.muted, marginHorizontal: dp(24), marginTop: dp(16), fontSize: dp(13) }}>
                {t.settingsExtraGuidesPhone}
            </Text>
        </Screen>
    );
}
