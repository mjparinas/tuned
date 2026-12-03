// The player: only the picture until a key is pressed (player.md › get out of the way). OK or Info shows the banner
// (channel, what's on now and next, the time) and the top row's buttons; they hide again after a few seconds. Live:
// up and down or channel up and down change channel, number keys type one, the flip-back key returns to the last.
// Movies: left and right skip 10 seconds, play/pause pauses. Back hides the controls, then stops and closes the stream.
import type { CSSProperties } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Programme } from "@tuned/shared";
import { captionOverlayStyle } from "@tuned/shared/captions";
import { BIG_STEP_MS, SMALL_STEP_MS, timingLabel } from "@tuned/shared/subtitleOffset";
import { kindItems, nowNext, settings, visibleItems } from "../app.ts";
import { focus } from "../focus.ts";
import {
    bumpSpeed,
    chooseTrack,
    cue,
    dial,
    flipBack,
    nextEpisodeVisible,
    playNextEpisode,
    playback,
    position,
    retry,
    seekBy,
    shiftCaptions,
    skipIntro,
    skipIntroVisible,
    step,
    stop,
    togglePause,
    tracks,
} from "../player/controller.ts";
import { useStore } from "../state.ts";
import { clock, t, timeOfDay } from "../strings.ts";
import { skipTune, stepTune, tune } from "../tune.ts";
import { useKeys } from "./nav.ts";
import { Bar, Button, Screen, Spinner } from "./parts.tsx";

const HIDE_AFTER = 5000;

export function Player() {
    const p = useStore(playback);
    const session = useStore(tune);
    const s = useStore(settings);
    const numbers = s.channelNumbers;
    const caption = useStore(cue);
    const [shown, setShown] = useState(true);
    const [timing, setTiming] = useState(false);
    const timingOpen = useRef(false);
    timingOpen.current = timing && p.text >= 0;
    const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const [on, setOn] = useState<{ now: Programme | null; next: Programme | null }>({ now: null, next: null });
    const [, tick] = useState(0);
    const root = useRef<HTMLDivElement>(null);

    const show = () => {
        setShown(true);
        clearTimeout(hideTimer.current);
        // The controls stay up while Subtitle timing is open, so the remote never lands on nothing.
        hideTimer.current = setTimeout(() => !timingOpen.current && setShown(false), HIDE_AFTER);
    };
    useEffect(() => {
        if (p.text < 0) setTiming(false);
    }, [p.text]);
    useEffect(() => {
        show();
        return () => clearTimeout(hideTimer.current);
    }, [p.item?.id]);
    useEffect(() => {
        let live = true;
        if (p.item?.kind === "live") void nowNext(p.item).then((x) => live && setOn(x));
        else setOn({ now: null, next: null });
        return () => {
            live = false;
        };
    }, [p.item?.id]);
    useEffect(() => {
        const id = setInterval(() => tick((n) => n + 1), 1000);
        return () => clearInterval(id);
    }, []);
    // A failure keeps its message and buttons up, with the remote on Try again.
    useEffect(() => {
        if (p.state === "failed") {
            clearTimeout(hideTimer.current);
            setShown(true);
            requestAnimationFrame(() => focus(root.current?.querySelector<HTMLElement>("[data-start]")));
        }
    }, [p.state]);

    useKeys((press) => {
        const live = p.item?.kind === "live";
        if (press.digit !== null) {
            if (live) void kindItems("live").then((all) => dial(press.digit as number, visibleItems(all)));
            show();
            return true;
        }
        switch (press.action) {
            case "back":
                if (shown && p.state === "playing") {
                    setShown(false);
                    clearTimeout(hideTimer.current);
                } else void stop();
                return true;
            case "stop":
                void stop();
                return true;
            case "channelUp":
            case "channelDown":
                if (session) stepTune(press.action === "channelUp" ? 1 : -1);
                else step(press.action === "channelUp" ? 1 : -1);
                return true;
            case "previousChannel":
                flipBack();
                return true;
            case "info":
                if (shown) setShown(false);
                else show();
                return true;
            case "playPause":
            case "play":
            case "pause":
                togglePause();
                show();
                return true;
            case "forward":
            case "rewind":
                seekBy(press.action === "forward" ? 30_000 : -10_000);
                show();
                return true;
            case "up":
            case "down":
                if (!shown && p.item?.kind === "live") {
                    if (session) stepTune(press.action === "up" ? 1 : -1);
                    else step(press.action === "up" ? 1 : -1);
                    return true;
                }
                show();
                return false;
            case "left":
            case "right":
                if (!shown && !live) {
                    seekBy(press.action === "right" ? 10_000 : -10_000);
                    show();
                    return true;
                }
                show();
                return false;
            case "ok":
                if (!shown) {
                    show();
                    return true;
                }
                show();
                return false;
            default:
                return false;
        }
    });

    if (!p.item) return null;
    const item = p.item;
    const busy = p.state === "opening" || p.buffering;
    const { at, length } = position();
    return (
        <div ref={root} class={shown ? "player shown" : "player"} data-layer>
            {caption ? (
                <div class="caption-layer" aria-live="polite">
                    <span class="caption-overlay" style={captionOverlayStyle(s.captions) as CSSProperties}>
                        {caption}
                    </span>
                </div>
            ) : null}
            {session && !session.found ? (
                <div class="tune-line" role="status">
                    {t.tuning(session.at + 1, session.ids.length)}
                </div>
            ) : null}
            {busy ? (
                <div class="player-spinner" aria-label={t.opening}>
                    <Spinner />
                </div>
            ) : null}
            {p.dial ? <div class="dial">{p.dial}</div> : null}
            {p.state === "failed" && !session ? (
                <div class="player-failed">
                    <p>{t.playFailed}</p>
                    <div class="buttons" data-row>
                        <Button start kind="primary" label={t.tryAgain} onClick={() => void retry()} />
                        <Button label={t.back} onClick={() => void stop()} />
                    </div>
                </div>
            ) : null}
            {shown && p.state !== "failed" ? (
                <>
                    <TopRow
                        live={item.kind === "live"}
                        speed={p.speed}
                        onTiming={() => {
                            setTiming(true);
                            show();
                        }}
                    />
                    <div class="banner">
                        <div class="banner-head">
                            <h2>{item.kind === "live" ? t.channelLine(numbers ? item.number : 0, item.name) : item.name}</h2>
                            <span class="time">{timeOfDay(Date.now())}</span>
                        </div>
                        {session?.found ? (
                            <div class="buttons" data-row>
                                <Button label={t.nextStream} onClick={() => skipTune()} />
                            </div>
                        ) : null}
                        {item.kind === "live" ? (
                            <>
                                {on.now ? (
                                    <div class="programme">
                                        <span class="when">
                                            {t.nowOn} · {timeOfDay(on.now.start)} – {timeOfDay(on.now.stop)}
                                        </span>{" "}
                                        <strong>{on.now.title}</strong>
                                        <Bar done={Date.now() - on.now.start} total={on.now.stop - on.now.start} />
                                    </div>
                                ) : (
                                    <p class="muted">{t.noGuide}</p>
                                )}
                                {on.next ? (
                                    <div class="programme muted">
                                        {t.nextOn} · {timeOfDay(on.next.start)} {on.next.title}
                                    </div>
                                ) : null}
                            </>
                        ) : (
                            <>
                                {nextEpisodeVisible() ? (
                                    <div class="buttons" data-row>
                                        <Button kind="primary" start label={t.nextEpisode} onClick={() => void playNextEpisode()} />
                                    </div>
                                ) : null}
                                <div class="seek">
                                    <span>{clock(at)}</span>
                                    <Bar done={at} total={length} />
                                    <span>{length ? clock(length) : ""}</span>
                                    {p.paused ? <span aria-label={t.paused}>❚❚</span> : null}
                                </div>
                            </>
                        )}
                    </div>
                </>
            ) : null}
            {skipIntroVisible() && !timingOpen.current ? (
                <div class="skip-intro">
                    <Button kind="primary" label={t.skipIntro} onClick={() => skipIntro()} />
                </div>
            ) : null}
            {timingOpen.current ? (
                <TimingPanel
                    offsetMs={p.offsetMs}
                    onClose={() => {
                        setTiming(false);
                        show();
                    }}
                />
            ) : null}
        </div>
    );
}

/**
 * Audio, captions and VOD speed as buttons in the top row, never behind a menu (Melvin, 2026-11-19), with Subtitle
 * timing first while captions are on. Keyed, so the remote stays on Captions when Subtitle timing appears beside it.
 */
function TopRow(props: { live: boolean; speed: number; onTiming: () => void }) {
    const p = useStore(playback);
    const list = tracks();
    const audio = list.filter((x) => x.type === "AUDIO");
    const text = list.filter((x) => x.type === "TEXT");
    const showSpeed = !props.live;
    if (audio.length < 2 && !text.length && !showSpeed) return null;
    const audioAt = Math.max(
        0,
        audio.findIndex((x) => x.index === p.audio),
    );
    const textAt = text.findIndex((x) => x.index === p.text);
    return (
        <div class="top-row" data-row>
            {textAt >= 0 ? <Button key="timing" label={t.subtitleTiming} onClick={props.onTiming} /> : null}
            {audio.length > 1 ? (
                <Button
                    key="audio"
                    label={`${t.audio}: ${audio[audioAt]?.label || t.track(audioAt)}`}
                    onClick={() => chooseTrack("AUDIO", audio[(audioAt + 1) % audio.length].index)}
                />
            ) : null}
            {text.length ? (
                <Button
                    key="captions"
                    label={`${t.captions}: ${textAt < 0 ? t.captionsOff : text[textAt]?.label || t.track(textAt)}`}
                    onClick={() => chooseTrack("TEXT", textAt + 1 >= text.length ? -1 : text[textAt + 1].index)}
                />
            ) : null}
            {showSpeed ? <Button key="speed" label={`${t.speed}: ${t.speedLabel(props.speed)}`} onClick={() => bumpSpeed()} /> : null}
        </div>
    );
}

/** Subtitle timing for this stream only: it goes back in sync when the stream stops (player.md). */
function TimingPanel(props: { offsetMs: number; onClose: () => void }) {
    useKeys((press) => {
        if (press.action !== "back") return false;
        props.onClose();
        return true;
    });
    const label = timingLabel(props.offsetMs, { inSync: t.timingInSync, earlier: t.timingEarlier, later: t.timingLater });
    return (
        <Screen class="timing-panel" layer>
            <h2>{t.subtitleTiming}</h2>
            <p role="status">{label}</p>
            <div class="buttons" data-row>
                <Button label={t.timingSteps.backBig} onClick={() => shiftCaptions(-BIG_STEP_MS)} />
                <Button label={t.timingSteps.backSmall} onClick={() => shiftCaptions(-SMALL_STEP_MS)} />
                <Button start label={t.timingSteps.onSmall} onClick={() => shiftCaptions(SMALL_STEP_MS)} />
                <Button label={t.timingSteps.onBig} onClick={() => shiftCaptions(BIG_STEP_MS)} />
            </div>
            <div class="buttons" data-row>
                <Button label={t.timingReset} onClick={() => shiftCaptions(null)} />
                <Button kind="primary" label={t.done} onClick={props.onClose} />
            </div>
        </Screen>
    );
}
