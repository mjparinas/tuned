// Settings › App log on Vega: scrubbed lines plus Send to Tuned (diagnostics.md › Report from Logs).
import { sendLogsToTuned } from "@tuned/shared/diagnostics-report";
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { hasPremium, type AppModel, type State } from "../app/model";
import { log } from "../core/log";
import { Button, Screen } from "./parts";
import { VERSION } from "./SettingsScreen";
import { t } from "./strings";
import { colours, useDp } from "./theme";

export function LogScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const [sending, setSending] = React.useState(false);
    const [result, setResult] = React.useState<"ok" | "bad" | null>(null);
    const lines = log.lines();

    const send = async () => {
        setSending(true);
        setResult(null);
        const ok = await sendLogsToTuned(model.services.fetch, {
            logLines: lines,
            details: {
                version: VERSION,
                build: "vega",
                deviceName: model.services.deviceName,
                language: model.services.language,
                accountSignedIn: !!state.account,
                premium: hasPremium(state.account),
                playlists: state.playlists.length,
                liveChannels: state.lineup?.channels.length,
                movies: state.library?.movies.length,
                shows: state.library?.shows.length,
            },
            base: model.services.site,
        });
        setSending(false);
        setResult(ok ? "ok" : "bad");
    };

    return (
        <Screen>
            <ScrollView contentContainerStyle={{ padding: dp(24), gap: dp(12) }}>
                <Text style={{ color: colours.text, fontSize: dp(28), fontWeight: "700" }}>{t.log}</Text>
                <View style={{ flexDirection: "row", gap: dp(12), flexWrap: "wrap" }}>
                    <Button
                        label={result === "bad" ? t.tryAgain : sending ? t.logSending : t.logSend}
                        busy={sending}
                        onPress={() => void send()}
                    />
                    <Button label={t.back} onPress={() => model.go("settings")} />
                </View>
                {result === "ok" ? <Text style={{ color: colours.teal }}>{t.logSent}</Text> : null}
                {result === "bad" ? <Text style={{ color: colours.danger }}>{t.logSendFailed}</Text> : null}
                <Text style={{ color: colours.muted, fontSize: dp(12), fontFamily: "monospace" }}>{lines.join("\n") || "—"}</Text>
            </ScrollView>
        </Screen>
    );
}
