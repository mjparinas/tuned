// Settings › Channel health: scan every live channel one at a time, show progress and the report, Show again for
// hidden channels. Watching pauses the scan (one connection).
import { useEffect, useState } from "preact/hooks";
import { scanEta, type ScanFailure, type ScanReportRow } from "@tuned/shared/channel-scan";
import { kindItems, saveSettings, settings } from "../app.ts";
import { loadScanSummary, scanProgress, scanStore, scanSummary, showAgain, startScan, stopScan } from "../channel-health.ts";
import { useStore } from "../state.ts";
import { ago, t } from "../strings.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { Brand } from "./parts.tsx";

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
            <h1>{t.healthTitle}</h1>
            <p class="muted">{t.healthHelp}</p>
            <div class="buttons" data-row>
                {scanning ? (
                    <Button start kind="primary" label={t.healthStop} onClick={() => stopScan()} />
                ) : (
                    <Button
                        start
                        kind="primary"
                        label={busy ? t.healthStarting : t.healthScanNow}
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
                    {t.healthProgress(progress.done, progress.total)}
                    {etaWords(progress.done, progress.total, progress.startedAt)
                        ? ` · ${etaWords(progress.done, progress.total, progress.startedAt)}`
                        : ""}
                    <Spinner />
                </p>
            ) : null}
            {scanning ? <p class="muted small">{t.healthWhileScanning}</p> : null}
            {summary && !scanning ? (
                <>
                    <p class="muted">{t.healthLastScan(ago(summary.finishedAt))}</p>
                    <p>
                        {t.healthWorking(summary.working)} · {t.healthFailed(summary.failed)} · {t.healthUnsure(summary.unsure)}
                    </p>
                    {summary.outcome === "NO_INTERNET" ? <p class="error">{t.healthStoppedInternet}</p> : null}
                    {summary.outcome === "SERVER_DOWN" ? <p class="error">{t.healthStoppedServer}</p> : null}
                    {summary.outcome === "ACCOUNT_BUSY" ? <p class="error">{t.healthStoppedBusy}</p> : null}
                </>
            ) : null}
            <Toggle
                label={t.healthHideDead}
                hint={t.healthHideDeadSummary}
                on={s.hideDeadChannels !== false}
                onChange={(on) => void saveSettings({ hideDeadChannels: on })}
            />
            <Toggle
                label={t.healthHideFailedOnPlay}
                hint={t.healthHideFailedOnPlaySummary}
                on={s.hideFailedOnPlay !== false}
                onChange={(on) => void saveSettings({ hideFailedOnPlay: on })}
            />
            <Toggle
                label={t.healthHidePlaceholders}
                hint={t.healthHidePlaceholdersSummary}
                on={s.hidePlaceholders !== false}
                onChange={(on) => void saveSettings({ hidePlaceholders: on })}
            />
            {hidden.length > 0 ? (
                <>
                    <h2>{t.healthHidden(hidden.length)}</h2>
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
                                label={t.healthShowAgain}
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
                    <h2>{t.healthOnce(once.length)}</h2>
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
