// Settings › Channel health on Vega.
import type { ScanFailure } from "@tuned/shared/channel-scan";
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import { eta } from "../core/progress";
import { Button, Focusable, Screen } from "./parts";
import { t } from "./strings";
import { colours, useDp } from "./theme";

function reasonText(reason: ScanFailure | null): string {
    switch (reason) {
        case "HTTP":
            return t.healthReasonHttp;
        case "NO_DATA":
            return t.healthReasonNoData;
        case "NOT_VIDEO":
            return t.healthReasonNotVideo;
        case "TIMEOUT":
            return t.healthReasonTimeout;
        case "CONNECTION":
            return t.healthReasonConnection;
        case "ACCOUNT":
            return t.healthReasonAccount;
        case "PLAYBACK":
            return t.healthReasonPlayback;
        default:
            return "";
    }
}

const Line = ({ text, tone = "muted" }: { text: string; tone?: "muted" | "ok" | "bad" }) => {
    const dp = useDp();
    const colour = tone === "ok" ? colours.teal : tone === "bad" ? colours.danger : colours.muted;
    return <Text style={{ color: colour, fontSize: dp(14), lineHeight: dp(21) }}>{text}</Text>;
};

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
    const dp = useDp();
    return (
        <Focusable
            onPress={() => onChange(!on)}
            accessibilityRole="switch"
            accessibilityLabel={label}
            accessibilityState={{ checked: on }}
            style={{
                minHeight: dp(48),
                borderRadius: dp(14),
                paddingHorizontal: dp(14),
                paddingVertical: dp(10),
                backgroundColor: colours.card2,
            }}
            focusedStyle={{ backgroundColor: colours.line }}
        >
            {() => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14) }}>
                    <View style={{ flex: 1, gap: dp(4) }}>
                        <Text style={{ color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{label}</Text>
                        <Text style={{ color: colours.muted, fontSize: dp(13), lineHeight: dp(19) }}>{hint}</Text>
                    </View>
                    <Text style={{ color: on ? colours.primary : colours.muted, fontSize: dp(14), fontWeight: "600" }}>
                        {on ? t.on : t.off}
                    </Text>
                </View>
            )}
        </Focusable>
    );
}

export function HealthScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const scan = model.channelScan;
    const [, bump] = React.useState(0);
    const progress = scan.progress;
    const summary = scan.summary;
    const [report, setReport] = React.useState<Awaited<ReturnType<typeof scan.store.report>>>([]);
    const [busy, setBusy] = React.useState(false);
    const prefs = state.prefs;

    const reload = React.useCallback(() => {
        const names = new Map(
            (state.lineup?.channels ?? []).map((c) => {
                const group = state.lineup?.categories.find((x) => x.id === c.categoryId)?.name ?? "";
                return [c.id, { name: c.name, group }] as const;
            }),
        );
        void scan.store.report(names).then(setReport);
    }, [scan, state.lineup]);

    React.useEffect(() => {
        reload();
    }, [reload, summary?.finishedAt]);

    const hidden = report.filter((r) => r.hidden);
    const once = report.filter((r) => !r.hidden);
    const left = progress ? eta(progress.done, progress.total, progress.startedAt, Date.now()) : null;

    return (
        <Screen>
            <ScrollView contentContainerStyle={{ padding: dp(24), gap: dp(12) }}>
                <Text style={{ color: colours.text, fontSize: dp(28), fontWeight: "700" }}>{t.healthTitle}</Text>
                <Line text={t.healthHelp} />
                <View style={{ flexDirection: "row", gap: dp(12), flexWrap: "wrap" }}>
                    {progress ? (
                        <Button label={t.healthStop} onPress={() => scan.stop()} />
                    ) : (
                        <Button
                            label={busy ? t.healthStarting : t.healthScanNow}
                            busy={busy}
                            onPress={() => {
                                setBusy(true);
                                void scan
                                    .start(() => bump((n) => n + 1))
                                    .finally(() => {
                                        setBusy(false);
                                        bump((n) => n + 1);
                                        reload();
                                    });
                            }}
                        />
                    )}
                    <Button label={t.back} onPress={() => model.go("settings")} />
                </View>
                {progress ? <Line text={`${t.healthProgress(progress.done, progress.total)}${left ? ` · ${left}` : ""}`} /> : null}
                {progress ? (
                    <Line
                        text={`${t.healthWorking(progress.working)} · ${t.healthFailed(progress.failed)} · ${t.healthScanHidden(progress.hidden)} · ${t.healthScanRestored(progress.restored)}`}
                    />
                ) : null}
                {progress ? <Line text={t.healthWhileScanning} /> : null}
                {summary && !progress ? (
                    <>
                        <Line text={t.healthLastScan(new Date(summary.finishedAt).toLocaleString())} />
                        <Line
                            text={`${t.healthWorking(summary.working)} · ${t.healthFailed(summary.failed)} · ${t.healthUnsure(summary.unsure)} · ${t.healthScanHidden(summary.hidden)} · ${t.healthScanRestored(summary.restored)}`}
                        />
                        {summary.outcome === "NO_INTERNET" ? <Line text={t.healthStoppedInternet} tone="bad" /> : null}
                        {summary.outcome === "SERVER_DOWN" ? <Line text={t.healthStoppedServer} tone="bad" /> : null}
                        {summary.outcome === "ACCOUNT_BUSY" ? <Line text={t.healthStoppedBusy} tone="bad" /> : null}
                    </>
                ) : null}
                <Toggle
                    label={t.healthHideDead}
                    hint={t.healthHideDeadSummary}
                    on={prefs.hideDeadChannels !== false}
                    onChange={(hideDeadChannels) => void model.setPrefs({ hideDeadChannels })}
                />
                <Toggle
                    label={t.healthHideFailedOnPlay}
                    hint={t.healthHideFailedOnPlaySummary}
                    on={prefs.hideFailedOnPlay !== false}
                    onChange={(hideFailedOnPlay) => void model.setPrefs({ hideFailedOnPlay })}
                />
                <Toggle
                    label={t.healthHidePlaceholders}
                    hint={t.healthHidePlaceholdersSummary}
                    on={prefs.hidePlaceholders !== false}
                    onChange={(hidePlaceholders) => void model.setPrefs({ hidePlaceholders })}
                />
                {hidden.length > 0 ? <Line text={t.healthHidden(hidden.length)} /> : null}
                {hidden.map((row) => (
                    <Focusable
                        key={`h:${row.itemId}`}
                        onPress={() => void scan.showAgain(row.itemId).then(reload)}
                        accessibilityRole="button"
                        accessibilityLabel={`${row.name}: ${t.healthShowAgain}`}
                        style={{
                            minHeight: dp(48),
                            borderRadius: dp(14),
                            padding: dp(12),
                            backgroundColor: colours.card2,
                            flexDirection: "row",
                            alignItems: "center",
                        }}
                        focusedStyle={{ backgroundColor: colours.line }}
                    >
                        {() => (
                            <>
                                <Text style={{ flex: 1, color: colours.text, fontSize: dp(15) }}>
                                    {row.name}
                                    <Text style={{ color: colours.muted }}> · {reasonText(row.reason)}</Text>
                                </Text>
                                <Text style={{ color: colours.primary, fontWeight: "600" }}>{t.healthShowAgain}</Text>
                            </>
                        )}
                    </Focusable>
                ))}
                {once.length > 0 ? <Line text={t.healthOnce(once.length)} /> : null}
                {once.map((row) => (
                    <Line key={`o:${row.itemId}`} text={`${row.name} · ${reasonText(row.reason)}`} />
                ))}
            </ScrollView>
        </Screen>
    );
}
