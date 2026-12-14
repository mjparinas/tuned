// Settings › App log: what went wrong, with logins already scrubbed (diagnostics.md). Send to Tuned posts the log and
// non-identifying device details (Android TV's Logs › Report). Up and down scroll it.
import { useRef, useState } from "preact/hooks";
import { sendLogsToTuned } from "@tuned/shared/diagnostics-report";
import { account, kindItems, playlists } from "../app.ts";
import { logLines } from "../log.ts";
import { tvFetch } from "../net.ts";
import { useStore } from "../state.ts";
import { CHANNEL_HEALTH_COPY } from "@tuned/shared/strings/channel-health-copy";
import { language, t } from "../strings.ts";
import { useKeys } from "./nav.ts";
import { Brand, Button, Screen, Spinner } from "./parts.tsx";

const h = CHANNEL_HEALTH_COPY[language];

declare const __VERSION__: string;

export function LogScreen() {
    const box = useRef<HTMLPreElement>(null);
    const acc = useStore(account);
    const lists = useStore(playlists);
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState<"ok" | "bad" | null>(null);
    useKeys((press) => {
        if (!box.current || (press.action !== "up" && press.action !== "down")) return false;
        box.current.scrollTop += press.action === "down" ? 200 : -200;
        return true;
    });

    const send = async () => {
        setSending(true);
        setResult(null);
        const live = await kindItems("live").catch(() => []);
        const movies = await kindItems("movie").catch(() => []);
        const shows = await kindItems("series").catch(() => []);
        const ok = await sendLogsToTuned(tvFetch, {
            logLines: logLines(),
            details: {
                version: typeof __VERSION__ === "string" ? __VERSION__ : "",
                build: "tizen",
                deviceName: "Samsung TV",
                platform: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
                language,
                accountSignedIn: acc.signedIn,
                premium: acc.premium,
                playlists: lists.length,
                liveChannels: live.length,
                movies: movies.length,
                shows: shows.length,
            },
            base: typeof location !== "undefined" && !location.hostname.includes("tizen") ? location.origin : undefined,
        });
        setSending(false);
        setResult(ok ? "ok" : "bad");
    };

    return (
        <Screen class="log">
            <Brand />
            <h1>{t.log}</h1>
            <div class="buttons" data-row>
                <Button
                    start
                    kind="primary"
                    label={result === "bad" ? t.tryAgain : sending ? h.logSending : h.logSend}
                    busy={sending}
                    onClick={() => void send()}
                />
                {sending ? <Spinner /> : null}
            </div>
            {result === "ok" ? <p class="ok">{h.logSent}</p> : null}
            {result === "bad" ? <p class="error">{h.logSendFailed}</p> : null}
            <pre ref={box} tabIndex={-1} data-focus data-start>
                {logLines().join("\n") || "—"}
            </pre>
        </Screen>
    );
}
