// The player: only the picture until a key is pressed (player.md › get out of the way). OK or Info shows the banner
// (channel, what's on now and next, the time) and the top row's buttons; they hide again after a few seconds. Live:
// up and down or channel up and down change channel, number keys type one, the flip-back key returns to the last,
// Guide opens the mini guide overlay. Movies: left and right skip 10 seconds, play/pause pauses. Back hides the
// controls or the mini guide, then stops and closes the stream.
import type { CSSProperties } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Item, Programme } from "@tuned/shared";
import { captionOverlayStyle } from "@tuned/shared/captions";
import { SubtitleFailed, type Result, type Search } from "@tuned/shared/opensubtitles";
import { BIG_STEP_MS, SMALL_STEP_MS, timingLabel } from "@tuned/shared/subtitleOffset";
import { kindItems, nowNext, settings, visibleItems } from "../app.ts";
import { focus } from "../focus.ts";
import {
    bumpSpeed,
    chooseTrack,
    cue,
    dial,
    flipBack,
    goLive,
    liveBehind,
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
import { isRecordingInstant, recordingBusy, recordingMessage, toggleInstantRecord } from "../recording.ts";
import { useStore } from "../state.ts";
import { clock, t, timeOfDay } from "../strings.ts";
import {
    applyResult,
    clearExternal,
    externalLine,
    externalSubs,
    loadSaved,
    maybeAutoFind,
    onDemand,
    problemMessage,
    searchFor,
    subtitleSearchOn,
} from "../subtitles.ts";
import { skipTune, stepTune, tune } from "../tune.ts";
import { MiniGuide } from "./mini-guide.tsx";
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
    const [guideOpen, setGuideOpen] = useState(false);
    const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const [on, setOn] = useState<{ now: Programme | null; next: Programme | null }>({ now: null, next: null });
    const [, tick] = useState(0);
    const root = useRef<HTMLDivElement>(null);
    const ext = useStore(externalSubs);
    const { at } = position();
    const line = ext && p.item && ext.itemId === p.item.id ? externalLine(at) : null;

    const show = () => {
        setShown(true);
        clearTimeout(hideTimer.current);
        // The controls stay up while Subtitle timing is open, so the remote never lands on nothing.
        hideTimer.current = setTimeout(() => !timingOpen.current && setShown(false), HIDE_AFTER);
    };
    const closeGuide = () => setGuideOpen(false);
    const toggleGuide = () => {
        if (p.item?.kind !== "live" || p.list.length < 2) return;
        setGuideOpen((open) => !open);
        setShown(false);
        clearTimeout(hideTimer.current);
    };
    useEffect(() => {
        if (p.text < 0) setTiming(false);
    }, [p.text]);
    useEffect(() => {
        show();
        setGuideOpen(false);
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
            setGuideOpen(false);
            requestAnimationFrame(() => focus(root.current?.querySelector<HTMLElement>("[data-start]")));
        }
    }, [p.state]);

    // Saved OpenSubtitles for this film/episode, then quiet auto-find when the stream has no captions.
    useEffect(() => {
        const item = p.item;
        if (!item || p.state !== "playing" || !onDemand(item) || !subtitleSearchOn()) {
            if (!item || !onDemand(item)) clearExternal();
            return;
        }
        let cancelled = false;
        void (async () => {
            const s = settings.get();
            if (externalSubs.get()?.itemId === item.id) return;
            const saved = await loadSaved(item);
            if (cancelled) return;
            if (saved) return;
            const hasText = tracks().some((x) => x.type === "TEXT");
            await maybeAutoFind(item, hasText, { autoSubtitles: s.autoSubtitles, captionLanguage: s.captionLanguage });
        })();
        return () => {
            cancelled = true;
        };
    }, [p.item?.id, p.state]);

    useKeys((press) => {
        const live = p.item?.kind === "live";
        if (guideOpen) {
            if (press.action === "back" || press.action === "guide") {
                closeGuide();
                return true;
            }
            // Arrows move the mini guide's list; everything else stays with it.
            return false;
        }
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
            case "guide":
                if (live && p.list.length > 1) {
                    toggleGuide();
                    return true;
                }
                show();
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
                // Movies always; live only when Premium and the provider keeps a DVR window.
                if (!shown && (!live || position().length > 0)) {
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

    const rec = useStore(recordingBusy);
    const recNote = useStore(recordingMessage);
    if (!p.item && !rec) return null;
    const item = p.item;
    const busy = p.state === "opening" || p.buffering;
    const length = position().length;
    return (
        <div ref={root} class={shown || guideOpen ? "player shown" : "player"} data-layer>
            {caption ? (
                <div class="caption-layer" aria-live="polite">
                    <span class="caption-overlay" style={captionOverlayStyle(s.captions) as CSSProperties}>
                        {caption}
                    </span>
                </div>
            ) : null}
            {rec ? (
                <div class="rec-mark" role="status" aria-live="polite">
                    REC · {rec.title}
                </div>
            ) : null}
            {recNote ? (
                <div class="tune-line" role="status">
                    {recNote}
                </div>
            ) : null}
            {session && !session.found ? (
                <div class="tune-line" role="status">
                    {t.tuning(session.at + 1, session.ids.length)}
                </div>
            ) : p.note ? (
                <div class="tune-line" role="status">
                    {p.note}
                </div>
            ) : null}
            {busy || p.note ? (
                <div class="player-spinner" aria-label={p.note ?? t.opening}>
                    <Spinner />
                </div>
            ) : null}
            {p.dial ? <div class="dial">{p.dial}</div> : null}
            {line ? (
                <div class="subtitle-overlay" role="status">
                    {line}
                </div>
            ) : null}
            {p.state === "failed" && !session ? (
                <div class="player-failed">
                    <p>{t.playFailed}</p>
                    <div class="buttons" data-row>
                        <Button start kind="primary" label={t.tryAgain} onClick={() => void retry()} />
                        <Button label={t.back} onClick={() => void stop()} />
                    </div>
                </div>
            ) : null}
            {guideOpen && item?.kind === "live" ? <MiniGuide list={p.list} currentId={item.id} onClose={closeGuide} /> : null}
            {shown && !guideOpen && p.state !== "failed" && (item || rec) ? (
                <>
                    <TopRow
                        item={item}
                        onBusy={show}
                        live={item?.kind === "live" || !!rec}
                        speed={p.speed}
                        onChannels={item?.kind === "live" && p.list.length > 1 ? toggleGuide : undefined}
                        onTiming={() => {
                            setTiming(true);
                            show();
                        }}
                    />
                    <div class="banner">
                        <div class="banner-head">
                            <h2>
                                {rec
                                    ? `${t.recording} · ${rec.title}`
                                    : item!.kind === "live"
                                      ? t.channelLine(numbers ? item!.number : 0, item!.name)
                                      : item!.name}
                            </h2>
                            <span class="time">{timeOfDay(Date.now())}</span>
                        </div>
                        {rec ? <p class="muted">{t.recordingInstantNote}</p> : null}
                        {session?.found ? (
                            <div class="buttons" data-row>
                                <Button label={t.nextStream} onClick={() => skipTune()} />
                            </div>
                        ) : null}
                        {item?.kind === "live" ? (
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
                                {p.paused ? <p class="muted">{t.paused}</p> : null}
                                {length > 0 ? (
                                    <div class="seek">
                                        <span>{clock(at)}</span>
                                        <Bar done={at} total={length} />
                                        <span>{t.liveEdge}</span>
                                        {liveBehind() ? <Button kind="primary" label={t.goLive} onClick={() => goLive()} /> : null}
                                    </div>
                                ) : null}
                            </>
                        ) : item ? (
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
                        ) : null}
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
/**
 * Player tools as buttons in the top row, never behind a menu (Melvin, 2026-11-19): OpenSubtitles search first (when the
 * key is built in), Subtitle timing while captions are on, Channels / Record on live, then Audio, Captions and VOD speed.
 * Keyed, so the remote stays on Captions when Subtitle timing appears beside it.
 */
function TopRow(props: {
    item: Item | null;
    onBusy: () => void;
    live: boolean;
    speed: number;
    onChannels?: () => void;
    onTiming: () => void;
}) {
    const p = useStore(playback);
    const list = tracks();
    const audio = list.filter((x) => x.type === "AUDIO");
    const text = list.filter((x) => x.type === "TEXT");
    const [searchOpen, setSearchOpen] = useState(false);
    const recording = isRecordingInstant();
    const showSearch = !!props.item && subtitleSearchOn() && onDemand(props.item);
    const showSpeed = !props.live && !recording;
    if (!props.onChannels && audio.length < 2 && !text.length && !showSearch && !props.live && !recording && !showSpeed) return null;
    const audioAt = Math.max(
        0,
        audio.findIndex((x) => x.index === p.audio),
    );
    const textAt = text.findIndex((x) => x.index === p.text);
    return (
        <>
            <div class="top-row" data-row>
                {showSearch ? <Button key="search" start label={t.subtitleSearch} onClick={() => setSearchOpen(true)} /> : null}
                {textAt >= 0 ? <Button key="timing" label={t.subtitleTiming} onClick={props.onTiming} /> : null}
                {props.onChannels ? <Button key="channels" label={t.channels} onClick={props.onChannels} /> : null}
                {props.live || recording ? (
                    <Button key="record" label={recording ? t.stopRecording : t.record} onClick={() => void toggleInstantRecord()} />
                ) : null}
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
            {searchOpen && props.item ? (
                <SubtitleSearchDialog item={props.item} onClose={() => setSearchOpen(false)} onBusy={props.onBusy} />
            ) : null}
        </>
    );
}

type SearchStage =
    | { kind: "searching" }
    | { kind: "results"; search: Search; results: Result[] }
    | { kind: "downloading"; search: Search; result: Result }
    | { kind: "failed"; message: string; retry: () => void }
    | { kind: "none" };

function SubtitleSearchDialog(props: { item: Item; onClose: () => void; onBusy: () => void }) {
    const [stage, setStage] = useState<SearchStage>({ kind: "searching" });
    const run = useRef(0);

    const startSearch = () => {
        const mine = ++run.current;
        setStage({ kind: "searching" });
        props.onBusy();
        void (async () => {
            try {
                const { search, results } = await searchFor(props.item, settings.get().captionLanguage);
                if (mine !== run.current) return;
                if (!results.length) setStage({ kind: "none" });
                else setStage({ kind: "results", search, results });
            } catch (error) {
                if (mine !== run.current) return;
                const problem = error instanceof SubtitleFailed ? error.problem : "offline";
                setStage({ kind: "failed", message: problemMessage(problem), retry: startSearch });
            }
        })();
    };

    useEffect(() => {
        startSearch();
        return () => {
            run.current++;
        };
    }, [props.item.id]);

    const pick = (search: Search, result: Result) => {
        const mine = ++run.current;
        setStage({ kind: "downloading", search, result });
        props.onBusy();
        void (async () => {
            try {
                await applyResult(props.item, search, result);
                if (mine !== run.current) return;
                props.onClose();
            } catch (error) {
                if (mine !== run.current) return;
                const problem = error instanceof SubtitleFailed ? error.problem : "offline";
                setStage({
                    kind: "failed",
                    message: problemMessage(problem),
                    retry: () => pick(search, result),
                });
            }
        })();
    };

    const label = (r: Result) => {
        const parts = [
            r.language || "?",
            t.subtitleSearchDownloads(r.downloads),
            r.hearingImpaired ? t.subtitleSearchHearingImpaired : null,
            r.machine ? t.subtitleSearchMachine : null,
        ].filter(Boolean);
        return `${r.release || t.subtitleSearch}\n${parts.join(" · ")}`;
    };

    return (
        <div class="dialog-backdrop">
            <Screen class="dialog subtitle-search" layer>
                <h2>{t.subtitleSearch}</h2>
                {stage.kind === "searching" ? (
                    <p class="muted">
                        <Spinner small /> {t.subtitleSearchSearching}
                    </p>
                ) : null}
                {stage.kind === "downloading" ? (
                    <p class="muted">
                        <Spinner small /> {t.subtitleSearchDownloading}
                    </p>
                ) : null}
                {stage.kind === "none" ? <p>{t.subtitleSearchNone}</p> : null}
                {stage.kind === "failed" ? (
                    <>
                        <p class="error">{stage.message}</p>
                        <div class="buttons" data-row>
                            <Button start kind="primary" label={t.tryAgain} onClick={stage.retry} />
                            <Button label={t.cancel} onClick={props.onClose} />
                        </div>
                    </>
                ) : null}
                {stage.kind === "results" ? (
                    <div class="subtitle-results" data-col>
                        {stage.results.map((r) => (
                            <button
                                type="button"
                                key={r.fileId}
                                class="row subtitle-result"
                                data-focus
                                data-start={r === stage.results[0] ? "" : undefined}
                                onClick={() => pick(stage.search, r)}
                            >
                                <span class="grow pre">{label(r)}</span>
                            </button>
                        ))}
                        <div class="buttons" data-row>
                            <Button label={t.cancel} onClick={props.onClose} />
                        </div>
                    </div>
                ) : null}
                {stage.kind === "searching" || stage.kind === "downloading" || stage.kind === "none" ? (
                    <div class="buttons" data-row>
                        <Button start label={t.cancel} onClick={props.onClose} />
                    </div>
                ) : null}
            </Screen>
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
