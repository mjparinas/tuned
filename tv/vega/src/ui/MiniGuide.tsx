// In-player mini guide (player.md › Channels, tv.md): the current Live TV list down the right while a channel plays,
// with logos and what's on now from the session guide cache. OK tunes on the one connection (a locked channel asks for
// the parental PIN over the picture first); Back closes without stopping playback. Fire TV remotes have no Guide key, so Menu opens it (as Android's Fire TV build does).
import * as React from "react";
import { FlatList, Image, Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import type { Channel } from "../core/models";
import { LockBadge, lockWords } from "./Locks";
import { Focusable } from "./parts";
import { t } from "./strings";
import { colours, SAFE, useDp } from "./theme";

const ROW = 56;

export function MiniGuide({ model, state, channel, onClose }: { model: AppModel; state: State; channel: Channel; onClose: () => void }) {
    const dp = useDp();
    const visible = model.visibleChannels();
    const channels = visible.some((c) => c.id === channel.id) ? visible : model.shownChannels();
    const start = Math.max(
        0,
        channels.findIndex((c) => c.id === channel.id),
    );

    return (
        <View
            accessibilityLabel={t.channelList}
            style={{
                position: "absolute",
                top: dp(SAFE.top),
                right: dp(SAFE.side),
                bottom: dp(SAFE.top),
                width: dp(320),
                backgroundColor: "rgba(16,16,20,0.92)",
                borderRadius: dp(16),
                overflow: "hidden",
                paddingTop: dp(8),
            }}
        >
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: dp(16), paddingBottom: dp(8) }}>
                <Text style={{ flex: 1, color: colours.text, fontSize: dp(20), fontWeight: "700" }}>{t.channelList}</Text>
                <Focusable
                    onPress={onClose}
                    accessibilityLabel={t.channelListClose}
                    style={{ minWidth: dp(48), minHeight: dp(48), justifyContent: "center" }}
                >
                    {() => <Text style={{ color: colours.text, fontSize: dp(18) }}>✕</Text>}
                </Focusable>
            </View>
            <FlatList
                data={channels}
                keyExtractor={(c) => c.id}
                initialScrollIndex={Math.max(0, start - 2)}
                getItemLayout={(_, index) => ({ length: dp(ROW), offset: dp(ROW) * index, index })}
                onScrollToIndexFailed={() => undefined}
                renderItem={({ item, index }) => {
                    const playing = item.id === channel.id;
                    const now = (state.guide[item.id] ?? [])[0]?.title;
                    const lock = model.lockMark(item);
                    return (
                        <Focusable
                            start={index === start}
                            onPress={() => {
                                void model.play(item);
                                onClose();
                            }}
                            accessibilityLabel={[item.name, lockWords(lock), playing ? t.playing : null].filter(Boolean).join(", ")}
                            style={{
                                height: dp(ROW - 4),
                                marginBottom: dp(4),
                                marginHorizontal: dp(8),
                                paddingHorizontal: dp(10),
                                flexDirection: "row",
                                alignItems: "center",
                                gap: dp(10),
                                backgroundColor: colours.card,
                            }}
                        >
                            {() => (
                                <>
                                    <Text style={{ width: dp(36), color: colours.muted, fontSize: dp(13), fontVariant: ["tabular-nums"] }}>
                                        {item.number}
                                    </Text>
                                    <View
                                        style={{
                                            width: dp(40),
                                            height: dp(24),
                                            borderRadius: dp(4),
                                            backgroundColor: colours.card2,
                                            alignItems: "center",
                                            justifyContent: "center",
                                            overflow: "hidden",
                                        }}
                                    >
                                        {item.logo ? (
                                            <Image
                                                source={{ uri: item.logo }}
                                                resizeMode="contain"
                                                style={{ width: dp(36), height: dp(20) }}
                                            />
                                        ) : (
                                            <Text style={{ color: colours.muted, fontSize: dp(10), fontWeight: "600" }}>
                                                {item.name.slice(0, 2)}
                                            </Text>
                                        )}
                                    </View>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <Text
                                            numberOfLines={1}
                                            style={{ color: playing ? "#B9A8FF" : colours.text, fontSize: dp(14), fontWeight: "600" }}
                                        >
                                            {item.name}
                                        </Text>
                                        {now ? (
                                            <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(12) }}>
                                                {now}
                                            </Text>
                                        ) : null}
                                    </View>
                                    <LockBadge mark={lock} size={12} />
                                    {playing ? <Text style={{ color: "#B9A8FF", fontSize: dp(12) }}>{t.playing}</Text> : null}
                                </>
                            )}
                        </Focusable>
                    );
                }}
            />
        </View>
    );
}
