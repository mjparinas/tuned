import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import type { Watched } from "@tuned/shared/progress";
import type { AppModel } from "../app/model";
import type { Title } from "../core/models";
import { Brand, Button, Focusable, Screen, Spinner } from "./parts";
import { t } from "./strings";
import { colours, useDp } from "./theme";

export function ContinueScreen({
    model,
    kind,
    watching,
    titles,
    onClose,
    confirming = false,
}: {
    model: AppModel;
    kind: "movies" | "shows";
    watching: readonly Watched[];
    titles: readonly Title[];
    onClose: () => void;
    confirming?: boolean;
}) {
    const dp = useDp();
    const [confirm, setConfirm] = React.useState(confirming);
    const [busy, setBusy] = React.useState(false);
    const [problem, setProblem] = React.useState<string | null>(null);
    const byId = new Map(watching.map((row) => [row.titleId, row]));

    React.useEffect(() => {
        model.onBack = () => {
            if (!busy) {
                if (confirm) setConfirm(false);
                else onClose();
            }
            return true;
        };
        return () => {
            model.onBack = null;
        };
    }, [busy, confirm, model, onClose]);
    React.useEffect(() => {
        if (!titles.length && !busy && !problem) onClose();
    }, [titles.length, busy, problem, onClose]);

    const remove = async (id?: string) => {
        setBusy(true);
        setProblem(null);
        const failure = await model.clearWatching(kind, id);
        setProblem(failure);
        setBusy(false);
        if (!failure && id === undefined) setConfirm(false);
    };

    return (
        <Screen>
            <Brand />
            <View style={{ flex: 1, gap: dp(12), paddingTop: dp(16) }}>
                <Text accessibilityRole="header" style={{ color: colours.text, fontSize: dp(24), fontWeight: "600" }}>
                    {confirm ? t.continueClearTitle : t.continueWatching}
                </Text>
                {problem ? (
                    <Text accessibilityLiveRegion="polite" style={{ color: colours.danger }}>
                        {problem}
                    </Text>
                ) : null}
                {busy ? <Spinner /> : null}
                {confirm ? (
                    <>
                        <Text style={{ color: colours.text, fontSize: dp(16) }}>{t.continueClearBody}</Text>
                        <View style={{ flexDirection: "row", gap: dp(12) }}>
                            <Button start label={t.notNow} onPress={() => !busy && setConfirm(false)} />
                            <Button label={t.continueClear} onPress={() => !busy && void remove()} />
                        </View>
                    </>
                ) : (
                    <>
                        <View style={{ flexDirection: "row" }}>
                            <Button label={t.continueClearAll} onPress={() => !busy && setConfirm(true)} />
                        </View>
                        <ScrollView>
                            {titles.map((title, i) => {
                                const row = byId.get(title.id);
                                if (!row) return null;
                                return (
                                    <Focusable
                                        key={row.id}
                                        start={i === 0}
                                        onPress={() => !busy && void remove(row.id)}
                                        accessibilityRole="button"
                                        accessibilityLabel={t.continueRemoveNamed(title.name)}
                                        style={{ minHeight: dp(50), padding: dp(12), marginBottom: dp(6), backgroundColor: colours.card }}
                                    >
                                        {() => (
                                            <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12) }}>
                                                <Text style={{ color: colours.text, fontSize: dp(16), flex: 1 }}>{title.name}</Text>
                                                {row.length ? (
                                                    <View style={{ width: dp(100), height: dp(4), backgroundColor: colours.card2 }}>
                                                        <View
                                                            style={{
                                                                width: `${Math.min(100, (100 * row.at) / row.length)}%`,
                                                                height: dp(4),
                                                                backgroundColor: colours.primary,
                                                            }}
                                                        />
                                                    </View>
                                                ) : null}
                                                <Text style={{ color: colours.muted, fontSize: dp(18) }}>×</Text>
                                            </View>
                                        )}
                                    </Focusable>
                                );
                            })}
                        </ScrollView>
                    </>
                )}
            </View>
        </Screen>
    );
}
