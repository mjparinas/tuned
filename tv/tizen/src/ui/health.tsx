// Settings › Channel health: scan every live channel one at a time, show progress and the report, Show again for
// hidden channels. Watching pauses the scan (one connection).
import { useEffect, useState } from "preact/hooks";
import { scanEta, type ScanFailure, type ScanReportRow } from "@tuned/shared/channel-scan";
import { kindItems, saveSettings, settings } from "../app.ts";
import { loadScanSummary, scanProgress, scanStore, scanSummary, showAgain, startScan, stopScan } from "../channel-health.ts";
import { useStore } from "../state.ts";
import { CHANNEL_HEALTH_COPY } from "@tuned/shared/strings/channel-health-copy";
import { ago, language, t } from "../strings.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { Brand } from "./parts.tsx";

const h = CHANNEL_HEALTH_COPY[language];

function reasonText(reason: ScanFailure | null): string {
    switch (reason) {
        case "HTTP":
            return h.healthReasonHttp;
        case "NO_DATA":
            return h.healthReasonNoData;
        case "NOT_VIDEO":
            return h.healthReasonNotVideo;
        case "TIMEOUT":
            return h.healthReasonTimeout;
        case "CONNECTION":
            return h.healthReasonConnection;
        case "ACCOUNT":
            return h.healthReasonAccount;
        case "PLAYBACK":
            return h.healthReasonPlayback;
        default:
            return "";
    }
}

function Toggle(props: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
    return (
        <>
            <button
                type="button"
                class="row toggle"
                data-focus
                role="switch"
                aria-checked={props.on}
                onClick={() => props.onChange(!props.on)}
            >
                <span class="grow">{props.label}</span>
                <span class={props.on ? "switch on" : "switch"}>{props.on ? t.on : t.off}</span>
            </button>
            {props.hint ? <p class="muted small">{props.hint}</p> : null}
        </>
    );
}

function etaWords(done: number, total: number, startedAt: number): string {
    const code = scanEta(done, total, startedAt, Date.now());
    return code ? t.left(code) : "";
}

export function HealthScreen() {
    const progress = useStore(scanProgress);
    const summary = useStore(scanSummary);
    const s = useStore(settings);
    const [report, setReport] = useState<ScanReportRow[]>([]);
    const [busy, setBusy] = useState(false);

    const reload = () => {
        void kindItems("live").then(async (live) => {
            const names = new Map(live.map((i) => [i.id, { name: i.name, group: i.group }]));
            setReport(await scanStore.report(names));
        });
    };

    useEffect(() => {
        void loadScanSummary();
        reload();
    }, [summary?.finishedAt]);

    const hidden = report.filter((r) => r.hidden);
    const once = report.filter((r) => !r.hidden);
    const scanning = !!progress;

    return (
        <Screen class="settings health">
            <Brand />
            <h1>{h.healthTitle}</h1>
            <p class="muted">{h.healthHelp}</p>
            <div class="buttons" data-row>
                {scanning ? (
                    <Button start kind="primary" label={h.healthStop} onClick={() => stopScan()} />
                ) : (
                    <Button
                        start
                        kind="primary"
                        label={busy ? h.healthStarting : h.healthScanNow}
                        busy={busy}
                        onClick={() => {
                            setBusy(true);
                            void startScan().finally(() => {
                                setBusy(false);
                                reload();
                            });
                        }}
                    />
                )}
            </div>
            {scanning && progress ? (
                <p>
                    {h.healthProgress(progress.done, progress.total)}
                    {etaWords(progress.done, progress.total, progress.startedAt)
                        ? ` · ${etaWords(progress.done, progress.total, progress.startedAt)}`
                        : ""}
                    <Spinner />
                </p>
            ) : null}
            {scanning && progress ? (
                <p>
                    {h.healthWorking(progress.working)} · {h.healthFailed(progress.failed)} · {h.healthScanHidden(progress.hidden)} ·{" "}
                    {h.healthScanRestored(progress.restored)}
                </p>
            ) : null}
            {scanning ? <p class="muted small">{h.healthWhileScanning}</p> : null}
            {summary && !scanning ? (
                <>
                    <p class="muted">{h.healthLastScan(ago(summary.finishedAt))}</p>
                    <p>
                        {h.healthWorking(summary.working)} · {h.healthFailed(summary.failed)} · {h.healthUnsure(summary.unsure)} ·{" "}
                        {h.healthScanHidden(summary.hidden)} · {h.healthScanRestored(summary.restored)}
                    </p>
                    {summary.outcome === "NO_INTERNET" ? <p class="error">{h.healthStoppedInternet}</p> : null}
                    {summary.outcome === "SERVER_DOWN" ? <p class="error">{h.healthStoppedServer}</p> : null}
                    {summary.outcome === "ACCOUNT_BUSY" ? <p class="error">{h.healthStoppedBusy}</p> : null}
                </>
            ) : null}
            <Toggle
                label={h.healthHideDead}
                hint={h.healthHideDeadSummary}
                on={s.hideDeadChannels !== false}
                onChange={(on) => void saveSettings({ hideDeadChannels: on })}
            />
            <Toggle
                label={h.healthHideFailedOnPlay}
                hint={h.healthHideFailedOnPlaySummary}
                on={s.hideFailedOnPlay !== false}
                onChange={(on) => void saveSettings({ hideFailedOnPlay: on })}
            />
            <Toggle
                label={h.healthHidePlaceholders}
                hint={h.healthHidePlaceholdersSummary}
                on={s.hidePlaceholders !== false}
                onChange={(on) => void saveSettings({ hidePlaceholders: on })}
            />
            {hidden.length > 0 ? (
                <>
                    <h2>{h.healthHidden(hidden.length)}</h2>
                    {hidden.map((row) => (
                        <div class="row" key={`h:${row.itemId}`} data-row>
                            <span class="grow">
                                {row.name}
                                <span class="muted small">
                                    {" "}
                                    · {reasonText(row.reason)} · {ago(row.lastFailAt)}
                                </span>
                            </span>
                            <Button
                                label={h.healthShowAgain}
                                onClick={() =>
                                    void showAgain(row.itemId).then(() => {
                                        reload();
                                    })
                                }
                            />
                        </div>
                    ))}
                </>
            ) : null}
            {once.length > 0 ? (
                <>
                    <h2>{h.healthOnce(once.length)}</h2>
                    {once.map((row) => (
                        <div class="row" key={`o:${row.itemId}`}>
                            <span class="grow">
                                {row.name}
                                <span class="muted small">
                                    {" "}
                                    · {reasonText(row.reason)} · {ago(row.lastFailAt)}
                                </span>
                            </span>
                        </div>
                    ))}
                </>
            ) : null}
        </Screen>
    );
}
