// Settings › Order favourites: favourite channels with up/down for the remote, as on Android TV (docs/decisions/tv.md).
import * as React from "react";
import { FlatList, Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import type { Channel } from "../core/models";
import { Brand, Button, Screen } from "./parts";
import { colours, useDp } from "./theme";
import { t } from "./strings";

export function FavouriteOrderScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const rows = React.useMemo(() => model.favouriteChannels(), [model, state.favourites, state.lineup, state.prefs]);

    return (
        <Screen>
            <View style={{ flexDirection: "row", alignItems: "center", gap: dp(16), marginBottom: dp(16) }}>
                <Brand />
                <Text style={{ flex: 1, color: colours.text, fontSize: dp(22), fontWeight: "600" }}>{t.orderFavourites}</Text>
                <Button label={t.back} start onPress={() => model.go("settings")} />
            </View>
            {!rows.length ? (
                <Text style={{ color: colours.muted, fontSize: dp(15) }}>{t.orderFavouritesEmpty}</Text>
            ) : (
                <FlatList
                    data={rows}
                    keyExtractor={(c) => c.id}
                    renderItem={({ item, index }) => (
                        <OrderRow
                            channel={item}
                            canUp={index > 0}
                            canDown={index < rows.length - 1}
                            startDown={index === 0}
                            onMove={(by) => void model.moveFavouriteChannel(index, by)}
                        />
                    )}
                />
            )}
        </Screen>
    );
}

function OrderRow({
    channel,
    canUp,
    canDown,
    startDown,
    onMove,
}: {
    channel: Channel;
    canUp: boolean;
    canDown: boolean;
    startDown: boolean;
    onMove: (by: -1 | 1) => void;
}) {
    const dp = useDp();
    return (
        <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12), minHeight: dp(56), paddingVertical: dp(6) }}>
            <Text numberOfLines={1} style={{ flex: 1, color: colours.text, fontSize: dp(16), fontWeight: "500" }}>
                {channel.name}
            </Text>
            {canUp ? <Button label="▲" onPress={() => onMove(-1)} /> : <View style={{ width: dp(44) }} />}
            {canDown ? <Button label="▼" start={startDown} onPress={() => onMove(1)} /> : <View style={{ width: dp(44) }} />}
        </View>
    );
}
