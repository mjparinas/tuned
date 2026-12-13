// Settings › Order groups: category chips with up/down for the remote (docs/decisions/playlist.md).
import * as React from "react";
import { FlatList, Text, View } from "react-native";
import { isPinned, KIND } from "@tuned/shared/pinned-groups";
import type { AppModel, State } from "../app/model";
import { Brand, Button, Screen } from "./parts";
import { colours, useDp } from "./theme";
import { t } from "./strings";

type KindTab = "live" | "movies" | "shows";

export function OrderGroupsScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const [tab, setTab] = React.useState<KindTab>("live");
    const rows = React.useMemo(() => model.shownCategories(tab), [model, state.prefs, tab, state.lineup, state.library]);
    const kindCode = tab === "live" ? KIND.live : tab === "movies" ? KIND.movie : KIND.series;
    const firstUnpinned = rows.findIndex((c) => !isPinned(state.prefs.pinnedGroups, kindCode, c.name));

    return (
        <Screen>
            <View style={{ flexDirection: "row", alignItems: "center", gap: dp(16), marginBottom: dp(12) }}>
                <Brand />
                <Text style={{ flex: 1, color: colours.text, fontSize: dp(22), fontWeight: "600" }}>{t.orderGroups}</Text>
                <Button label={t.back} start onPress={() => model.go("settings")} />
            </View>
            <Text style={{ color: colours.muted, fontSize: dp(14), marginBottom: dp(12) }}>{t.orderGroupsHint}</Text>
            <View style={{ flexDirection: "row", gap: dp(8), marginBottom: dp(12) }}>
                {(
                    [
                        ["live", t.live],
                        ["movies", t.movies],
                        ["shows", t.shows],
                    ] as const
                ).map(([id, label]) => (
                    <Button key={id} label={label} filled={tab === id} onPress={() => setTab(id)} />
                ))}
            </View>
            {!rows.length ? (
                <Text style={{ color: colours.muted, fontSize: dp(15) }}>{t.orderGroupsEmpty}</Text>
            ) : (
                <FlatList
                    data={rows}
                    keyExtractor={(c) => c.id}
                    renderItem={({ item, index }) => {
                        const pinned = isPinned(state.prefs.pinnedGroups, kindCode, item.name);
                        const canUp = !pinned && index > 0 && (firstUnpinned < 0 || index > firstUnpinned);
                        const canDown = !pinned && index < rows.length - 1;
                        return (
                            <View
                                style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    gap: dp(12),
                                    minHeight: dp(56),
                                    paddingVertical: dp(6),
                                }}
                            >
                                <Text numberOfLines={1} style={{ flex: 1, color: colours.text, fontSize: dp(16), fontWeight: "500" }}>
                                    {pinned ? `${t.groupPinned} · ${item.name}` : item.name}
                                </Text>
                                {!pinned ? (
                                    <>
                                        {canUp ? (
                                            <Button label="▲" onPress={() => void model.moveOrderedGroup(tab, index, -1)} />
                                        ) : (
                                            <View style={{ width: dp(44) }} />
                                        )}
                                        {canDown ? (
                                            <Button
                                                label="▼"
                                                start={index === firstUnpinned || (firstUnpinned < 0 && index === 0)}
                                                onPress={() => void model.moveOrderedGroup(tab, index, 1)}
                                            />
                                        ) : (
                                            <View style={{ width: dp(44) }} />
                                        )}
                                    </>
                                ) : null}
                            </View>
                        );
                    }}
                />
            )}
        </Screen>
    );
}
