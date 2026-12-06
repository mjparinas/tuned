// An actor's page: photo, biography, then every movie and show they were in, oldest first, with what's in the
// playlist marked and openable (docs/decisions/people.md). Cast OK on a title page opens this.
import { creditKey, type Credit } from "@tuned/shared/tmdb";
import * as React from "react";
import { FlatList, Image, Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import { Brand, Button, Focusable, Screen, Skeleton } from "./parts";
import { t } from "./strings";
import { colours, useDp } from "./theme";

const ROW = 78;

export function PersonScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const person = state.person;
    const page = state.personPage;
    const [onlyPlayable, setOnlyPlayable] = React.useState(false);
    const credits = React.useMemo(() => {
        if (!page) return [];
        return onlyPlayable ? page.credits.filter((c) => creditKey(c) in state.personPlayable) : page.credits;
    }, [page, onlyPlayable, state.personPlayable]);

    if (!person) return null;
    const name = page?.name || person.name;
    const playableCount = Object.keys(state.personPlayable).length;

    return (
        <Screen>
            <Brand />
            <View style={{ flex: 1, marginTop: dp(18), gap: dp(12) }}>
                <Text style={{ color: colours.text, fontSize: dp(28), fontWeight: "600" }}>{name}</Text>
                {state.personLoad.busy && !page ? (
                    <Skeleton kind="posters" line={t.gettingDetails} />
                ) : !page ? (
                    <Text style={{ color: colours.muted, fontSize: dp(15) }}>
                        {state.personLoad.failed ? t.personUnavailable : t.detailsFailed}
                    </Text>
                ) : (
                    <>
                        <View style={{ flexDirection: "row", gap: dp(16), alignItems: "flex-start" }}>
                            <View
                                style={{
                                    width: dp(96),
                                    height: dp(96),
                                    borderRadius: dp(48),
                                    backgroundColor: colours.card2,
                                    overflow: "hidden",
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                {page.photo ? (
                                    <Image source={{ uri: page.photo }} style={{ width: dp(96), height: dp(96) }} />
                                ) : (
                                    <Text style={{ color: colours.muted, fontSize: dp(28), fontWeight: "600" }}>
                                        {page.name.slice(0, 1)}
                                    </Text>
                                )}
                            </View>
                            {page.biography ? (
                                <Text numberOfLines={5} style={{ flex: 1, color: colours.text, fontSize: dp(14), lineHeight: dp(21) }}>
                                    {page.biography}
                                </Text>
                            ) : null}
                        </View>
                        <View style={{ flexDirection: "row" }}>
                            <Button
                                label={t.personInPlaylist(playableCount)}
                                filled={onlyPlayable}
                                start
                                onPress={() => setOnlyPlayable((v) => !v)}
                            />
                        </View>
                        <FlatList
                            data={credits}
                            keyExtractor={(c) => creditKey(c)}
                            getItemLayout={(_, index) => ({ length: dp(ROW), offset: dp(ROW) * index, index })}
                            initialNumToRender={8}
                            windowSize={5}
                            ListEmptyComponent={
                                <Text style={{ color: colours.muted, fontSize: dp(15) }}>
                                    {onlyPlayable ? t.personNoneInPlaylist : t.personNoCredits}
                                </Text>
                            }
                            ListFooterComponent={
                                <Text style={{ color: colours.muted, fontSize: dp(12), marginTop: dp(12) }}>{t.detailsSource}</Text>
                            }
                            renderItem={({ item, index }) => (
                                <CreditRow
                                    credit={item}
                                    playable={!!state.personPlayable[creditKey(item)]}
                                    start={index === 0}
                                    onPress={() => {
                                        const target = state.personPlayable[creditKey(item)];
                                        if (target) void model.openTitle(target.title);
                                    }}
                                />
                            )}
                        />
                    </>
                )}
            </View>
        </Screen>
    );
}

function CreditRow({ credit, playable, onPress, start }: { credit: Credit; playable: boolean; onPress: () => void; start?: boolean }) {
    const dp = useDp();
    const year = credit.date?.slice(0, 4) || t.personUpcoming;
    const kind = credit.tv ? t.personShow : t.personMovie;
    const episodes = credit.episodes != null ? t.personEpisodes(credit.episodes) : null;
    const meta = [year, kind, episodes].filter(Boolean).join(" · ");
    return (
        <Focusable
            start={start && playable}
            focusable={playable}
            onPress={playable ? onPress : undefined}
            accessibilityRole="button"
            accessibilityState={{ disabled: !playable }}
            accessibilityLabel={playable ? `${credit.title}, ${t.personInYourPlaylist}` : credit.title}
            motion="fade"
            style={{
                height: dp(ROW - 6),
                marginBottom: dp(6),
                paddingHorizontal: dp(10),
                flexDirection: "row",
                alignItems: "center",
                gap: dp(12),
                backgroundColor: colours.card,
                opacity: playable ? 1 : 0.55,
            }}
        >
            {() => (
                <>
                    <View
                        style={{
                            width: dp(44),
                            height: dp(66),
                            borderRadius: dp(6),
                            backgroundColor: colours.card2,
                            overflow: "hidden",
                        }}
                    >
                        {credit.poster ? <Image source={{ uri: credit.poster }} style={{ width: dp(44), height: dp(66) }} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(15), fontWeight: "600" }}>
                            {credit.title}
                        </Text>
                        <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(12) }}>
                            {meta}
                        </Text>
                        {credit.character ? (
                            <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(12) }}>
                                {t.personAs(credit.character)}
                            </Text>
                        ) : null}
                    </View>
                    {playable ? <Text style={{ color: colours.teal, fontSize: dp(16) }}>▶</Text> : null}
                </>
            )}
        </Focusable>
    );
}
