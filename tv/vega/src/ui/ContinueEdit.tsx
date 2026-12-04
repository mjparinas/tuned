// Continue watching › Edit (docs/decisions/tv-parity.md), as on Android TV (`ContinueEdit.kt`): each movie or show in
// the row with how far in it is, and OK on one takes it out; Clear all asks first, because it can't be undone.
// Removing forgets where it was left (finished episodes keep their check) and takes it out of the account's history, so
// the phone and other TVs drop it too. The remote starts on the first title; Back closes the question first, then the
// list, which also closes by itself once the row is empty.
import * as React from "react";
import { FlatList, Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import type { Title } from "../core/models";
import { Brand, Button, Focusable, ProgressBar, Screen, Spinner } from "./parts";
import { t } from "./strings";
import { colours, useDp } from "./theme";

export function ContinueEdit({
    model,
    state,
    kind,
    titles,
    onClose,
    confirming: startConfirming = false,
}: {
    model: AppModel;
    state: State;
    kind: "movies" | "shows";
    titles: readonly Title[];
    onClose: () => void;
    /** For the preview: open on the Clear all question. */
    confirming?: boolean;
}) {
    const dp = useDp();
    const [confirming, setConfirming] = React.useState(startConfirming);
    React.useEffect(() => {
        model.onBack = () => {
            if (confirming) setConfirming(false);
            else onClose();
            return true;
        };
        return () => {
            model.onBack = null;
        };
    }, [model, confirming, onClose]);
    React.useEffect(() => {
        if (!titles.length) onClose();
    }, [titles.length, onClose]);

    const byTitle = new Map(state.watching.map((w) => [w.titleId, w]));
    const save = state.continueSave;
    return (
        <Screen>
            <Brand />
            <View style={{ flex: 1, alignItems: "center", marginTop: dp(24) }}>
                <View style={{ width: dp(560), flex: 1, gap: dp(12) }}>
                    {confirming ? (
                        <View style={{ gap: dp(16) }}>
                            <Text accessibilityRole="header" style={{ color: colours.text, fontSize: dp(24), fontWeight: "600" }}>
                                {t.continueClearTitle}
                            </Text>
                            <Text style={{ color: colours.muted, fontSize: dp(16), lineHeight: dp(24) }}>{t.continueClearBody}</Text>
                            <View style={{ flexDirection: "row", gap: dp(12) }}>
                                <Button label={t.cancel} start onPress={() => setConfirming(false)} />
                                <Button
                                    label={t.continueClear}
                                    filled
                                    onPress={() => {
                                        setConfirming(false);
                                        void model.clearContinue(kind);
                                    }}
                                />
                            </View>
                        </View>
                    ) : (
                        <>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12) }}>
                                <Text
                                    accessibilityRole="header"
                                    style={{ flex: 1, color: colours.text, fontSize: dp(24), fontWeight: "600" }}
                                >
                                    {t.continueWatching}
                                </Text>
                                {save.busy ? <Spinner /> : null}
                                <Button label={t.continueClearAll} onPress={() => setConfirming(true)} />
                            </View>
                            {save.problem ? (
                                <Text style={{ color: colours.danger, fontSize: dp(14) }}>{t.listProblem[save.problem]}</Text>
                            ) : null}
                            <FlatList
                                data={titles as Title[]}
                                keyExtractor={(x) => x.id}
                                renderItem={({ item, index }) => {
                                    const at = byTitle.get(item.id);
                                    return (
                                        <Focusable
                                            start={index === 0}
                                            onPress={() => void model.removeFromContinue(item.id)}
                                            accessibilityRole="button"
                                            accessibilityLabel={t.continueRemoveNamed(item.name)}
                                            style={{
                                                minHeight: dp(56),
                                                paddingHorizontal: dp(16),
                                                paddingVertical: dp(8),
                                                flexDirection: "row",
                                                alignItems: "center",
                                                gap: dp(12),
                                                backgroundColor: colours.card,
                                                marginBottom: dp(6),
                                            }}
                                        >
                                            {() => (
                                                <>
                                                    <View style={{ flex: 1, gap: dp(6) }}>
                                                        <Text
                                                            numberOfLines={2}
                                                            style={{ color: colours.text, fontSize: dp(16), fontWeight: "600" }}
                                                        >
                                                            {item.name}
                                                        </Text>
                                                        {at && at.length > 0 ? (
                                                            <View style={{ width: dp(160) }}>
                                                                <ProgressBar share={Math.min(1, at.at / at.length)} />
                                                            </View>
                                                        ) : null}
                                                    </View>
                                                    <Text style={{ color: colours.muted, fontSize: dp(18) }}>✕</Text>
                                                </>
                                            )}
                                        </Focusable>
                                    );
                                }}
                            />
                        </>
                    )}
                </View>
            </View>
        </Screen>
    );
}
