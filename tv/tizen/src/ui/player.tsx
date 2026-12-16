// The player: only the picture until a key is pressed (player.md › get out of the way). OK or Info shows the banner
// (channel, what's on now and next, the time) and the top row's buttons; they hide again after a few seconds. Live:
// up and down or channel up and down change channel, number keys type one, the flip-back key returns to the last,
// Guide opens the mini guide overlay. Movies: left and right skip 10 seconds, play/pause pauses. Back hides the
// controls or the mini guide, then stops and closes the stream.
import type { CSSProperties } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Item, Programme } from "@tuned/shared";
import type { ComponentChildren, ComponentType } from "preact";
import { captionOverlayStyle } from "@tuned/shared/captions";
import { VIDEO_FITS, nextOf } from "@tuned/shared/player-prefs";
import { hasAnyPill, type StreamPills } from "@tuned/shared/stream-info";
import { kindItems, nowNext, saveSettings, settings, visibleItems } from "../app.ts";
import { focus } from "../focus.ts";
import {
    applyVideoFit,
    bumpSpeed,
    cancelUpNext,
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
    skipCredits,
    skipCreditsVisible,
    skipIntro,
    skipIntroVisible,
    skipRecap,
    skipRecapVisible,
    step,
    stop,
    streamInfo,
    togglePause,
    tracks,
    upNext,
} from "../player/controller.ts";
import { ensureSleepTimer } from "../sleep-bridge.ts";
import { sleepState, sleepWarning } from "../sleep-stores.ts";
import { store, useStore } from "../state.ts";
import { clock, t, timeOfDay } from "../strings.ts";
import { clearExternal, externalLine, externalSubs, loadSaved, maybeAutoFind, onDemand, subtitleSearchOn } from "../subtitles.ts";
import { skipTune, stepTune, tune } from "../tune.ts";
import { LazyMiniGuide } from "./lazy-mini-guide.tsx";
import { useKeys } from "./nav.ts";
import { Bar, Button, Logo, Spinner } from "./parts.tsx";

const FIT_NOTE_MS = 2500;
/** How long the controls take to fade in or out (styles.css `.controls`). */
const FADE_MS = 150;

/**
 * Keeps the controls on the page for a short fade after they hide, so they ease out rather than snap. Only `shown`
 * decides what the remote's keys do, so a fading banner never takes a key.
 */
function useFade(shown: boolean): { mounted: boolean; visible: boolean } {
    const [mounted, setMounted] = useState(shown);
    const [visible, setVisible] = useState(shown);
    useEffect(() => {
        if (shown) {
            setMounted(true);
            const id = requestAnimationFrame(() => setVisible(true));
            return () => cancelAnimationFrame(id);
        }
        setVisible(false);
        const id = setTimeout(() => setMounted(false), FADE_MS);
        return () => clearTimeout(id);
    }, [shown]);
    return { mounted: shown || mounted, visible: shown && visible };
}

type RecordingApi = typeof import("../recording.ts");

// Placeholders until the recording chunk loads (keeps `@tuned/shared/recording` out of first paint).
const idleRecordingBusy = store<{ kind: "instant" | "scheduled"; title: string } | null>(null);
const idleRecordingMessage = store<string | null>(null);

/** Recording (and `@tuned/shared/recording`) stay out of the first-paint `index-*` chunk. */
function useRecordingApi(): RecordingApi | null {
    const [api, setApi] = useState<RecordingApi | null>(null);
    useEffect(() => {
        let live = true;
        void import("../recording.ts").then((mod) => {
            if (live) setApi(mod);
        });
        return () => {
            live = false;
        };
    }, []);
    return api;
}

export function Player() {
    const p = useStore(playback);
    const session = useStore(tune);
    const s = useStore(settings);
    const numbers = s.channelNumbers;
    const caption = useStore(cue);
    const waiting = useStore(upNext);
    const UpNext = useUpNext(p.item?.kind === "series");
    const [shown, setShown] = useState(true);
    const [timing, setTiming] = useState(false);
    const timingOpen = useRef(false);
    timingOpen.current = timing && p.text >= 0;
    const [TimingPanel, setTimingPanel] = useState<ComponentType<{ offsetMs: number; onClose: () => void }> | null>(null);
    useTimingPanel(timingOpen.current, setTimingPanel);
    const [sleepOpen, setSleepOpen] = useState(false);
    const sleepOpenRef = useRef(false);
    sleepOpenRef.current = sleepOpen;
    const [SleepPanel, setSleepPanel] = useState<ComponentType<{
        live: boolean;
        isEpisode: boolean;
        programmeEndMs: number | null;
        onClose: () => void;
    }> | null>(null);
    useSleepPanel(sleepOpen, setSleepPanel);
    const sleepWarn = useStore(sleepWarning);
    const [guideOpen, setGuideOpen] = useState(false);
    const [fitNote, setFitNote] = useState<string | null>(null);
    const fitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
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
        // The controls stay up while Subtitle timing or Sleep timer is open, so the remote never lands on nothing.
        hideTimer.current = setTimeout(
            () => !timingOpen.current && !sleepOpenRef.current && setShown(false),
            settings.get().controlsTimeoutMs,
        );
    };
    const cycleFit = () => {
        const next = nextOf(VIDEO_FITS, settings.get().videoFit);
        applyVideoFit(next);
        void saveSettings({ videoFit: next });
        setFitNote(t.fitModes[next]);
        clearTimeout(fitTimer.current);
        fitTimer.current = setTimeout(() => setFitNote(null), FIT_NOTE_MS);
        show();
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
        return () => {
            clearTimeout(hideTimer.current);
            clearTimeout(fitTimer.current);
        };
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
        // The Next episode countdown keeps the remote: Back or Stop cancels it, OK and the arrows work its buttons.
        if (waiting) {
            if (press.action === "back" || press.action === "stop") {
                cancelUpNext();
                return true;
            }
            return false;
        }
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
                // Controls up: hide them and keep playing. The next Back leaves. A failed stream has no controls.
                if (shown && p.state !== "failed") {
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
                seekBy(press.action === "forward" ? settings.get().seekForwardMs : -settings.get().seekBackMs);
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
                    seekBy(press.action === "right" ? settings.get().seekForwardMs : -settings.get().seekBackMs);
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

    const recordingApi = useRecordingApi();
    const rec = useStore(recordingApi?.recordingBusy ?? idleRecordingBusy);
    const recNote = useStore(recordingApi?.recordingMessage ?? idleRecordingMessage);
    if (!p.item && !rec) return null;
    const item = p.item;
    const busy = p.state === "opening" || p.buffering;
    const length = position().length;
    const controlsWanted = shown && !guideOpen && !waiting && p.state !== "failed" && !!(item || rec);
    return (
        <div ref={root} class={shown || guideOpen || waiting ? "player shown" : "player"} data-layer>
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
            ) : fitNote ? (
                <div class="tune-line" role="status">
                    {fitNote}
                </div>
            ) : p.noSound && p.state === "playing" ? (
                <div class="tune-line" role="status">
                    {t.noSound(p.noSound)}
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
            {guideOpen && item?.kind === "live" ? <LazyMiniGuide list={p.list} currentId={item.id} onClose={closeGuide} /> : null}
            {waiting && UpNext ? <UpNext item={waiting.item} at={waiting.at} /> : null}
            <Controls wanted={controlsWanted}>
                <>
                    <TopRow
                        item={item}
                        onBusy={show}
                        live={item?.kind === "live" || !!rec}
                        speed={p.speed}
                        fit={s.videoFit}
                        onFit={cycleFit}
                        onChannels={item?.kind === "live" && p.list.length > 1 ? toggleGuide : undefined}
                        onTiming={() => {
                            setTiming(true);
                            show();
                        }}
                        onSleep={() => {
                            setSleepOpen(true);
                            show();
                        }}
                    />
                    <div class="banner">
                        <div class="banner-head">
                            <div class="banner-title">
                                {!rec && item?.kind === "live" ? <Logo item={item} size={72} /> : null}
                                <h2>
                                    {rec
                                        ? `${t.recording} · ${rec.title}`
                                        : item?.kind === "live"
                                          ? t.channelLine(numbers ? item.number : 0, item.name)
                                          : (item?.name ?? "")}
                                </h2>
                            </div>
                            <span class="time">{timeOfDay(Date.now())}</span>
                        </div>
                        {p.state === "playing" && !rec ? <PillsRow pills={streamInfo()} /> : null}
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
            </Controls>
            {skipIntroVisible(shown) && !timingOpen.current ? <SkipOffer label={t.skipIntro} onClick={() => skipIntro()} /> : null}
            {skipRecapVisible() && !timingOpen.current ? <SkipOffer label={t.skipRecap} onClick={() => skipRecap()} /> : null}
            {skipCreditsVisible(shown) && !timingOpen.current ? <SkipOffer label={t.skipCredits} onClick={() => skipCredits()} /> : null}
            {timingOpen.current && TimingPanel ? (
                <TimingPanel
                    offsetMs={p.offsetMs}
                    onClose={() => {
                        setTiming(false);
                        show();
                    }}
                />
            ) : null}
            {sleepOpen && SleepPanel ? (
                <SleepPanel
                    live={item?.kind === "live" || !!rec}
                    isEpisode={item?.kind === "series"}
                    programmeEndMs={on.now?.stop ?? null}
                    onClose={() => {
                        setSleepOpen(false);
                        show();
                    }}
                />
            ) : null}
            {sleepWarn && !sleepOpen ? (
                <div class="tune-line" role="status" aria-live="polite">
                    <span>{t.sleepTimerStoppingSoon}</span>
                    <div class="buttons" data-row>
                        <Button
                            kind="primary"
                            label={t.sleepTimerExtend}
                            onClick={() => void ensureSleepTimer().then((sleep) => sleep.extendSleep())}
                        />
                        <Button label={t.sleepTimerTurnOff} onClick={() => void ensureSleepTimer().then((sleep) => sleep.cancelSleep())} />
                    </div>
                </div>
            ) : null}
        </div>
    );
}

/**
 * Skip intro / Skip credits: when the offer appears, the remote lands on it so OK alone skips (as Android's
 * setSkipVisible and the Up next countdown).
 */
function SkipOffer(props: { label: string; onClick: () => void }) {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        requestAnimationFrame(() => focus(box.current?.querySelector<HTMLElement>("[data-start]")));
    }, []);
    return (
        <div ref={box} class="skip-intro">
            <Button start kind="primary" label={props.label} onClick={props.onClick} />
        </div>
    );
}

/** The top row and banner, fading in and out over FADE_MS rather than snapping (Melvin's "gets out of your way"). */
function Controls(props: { wanted: boolean; children: ComponentChildren }) {
    const { mounted, visible } = useFade(props.wanted);
    if (!mounted) return null;
    return <div class={visible ? "controls in" : "controls"}>{props.children}</div>;
}

/** The Next episode countdown is its own chunk, fetched while an episode plays so it is ready when the episode ends. */
function useUpNext(episode: boolean): ComponentType<{ item: Item; at: number }> | null {
    const [panel, setPanel] = useState<ComponentType<{ item: Item; at: number }> | null>(null);
    useEffect(() => {
        if (!episode || panel) return;
        let live = true;
        void import("./up-next.tsx").then((mod) => {
            if (live) setPanel(() => mod.UpNext);
        });
        return () => {
            live = false;
        };
    }, [episode, panel]);
    return panel;
}

function useSleepPanel(
    open: boolean,
    setPanel: (
        update: (
            prev: ComponentType<{ live: boolean; isEpisode: boolean; programmeEndMs: number | null; onClose: () => void }> | null,
        ) => ComponentType<{ live: boolean; isEpisode: boolean; programmeEndMs: number | null; onClose: () => void }> | null,
    ) => void,
) {
    useEffect(() => {
        // Warm the SleepTimer engine while the player is up so a preset starts without waiting on the network chunk.
        void ensureSleepTimer();
    }, []);
    useEffect(() => {
        if (!open) return;
        let live = true;
        void import("./sleep-panel.tsx").then((mod) => {
            if (live) setPanel(() => mod.SleepPanel);
        });
        return () => {
            live = false;
        };
    }, [open, setPanel]);
}

/** Timing panel loads when the button is pressed (same budget pattern as Settings / Find subtitles). */
function useTimingPanel(
    open: boolean,
    setPanel: (
        update: (
            prev: ComponentType<{ offsetMs: number; onClose: () => void }> | null,
        ) => ComponentType<{ offsetMs: number; onClose: () => void }> | null,
    ) => void,
) {
    useEffect(() => {
        if (!open) return;
        let live = true;
        void import("./timing-panel.tsx").then((mod) => {
            if (live) setPanel(() => mod.TimingPanel);
        });
        return () => {
            live = false;
        };
    }, [open, setPanel]);
}

function PillsRow(props: { pills: StreamPills }) {
    const { pills } = props;
    if (!hasAnyPill(pills)) return null;
    const speakers =
        pills.speakers === "MONO"
            ? { text: t.pillMono, spoken: t.pillMonoSpoken }
            : pills.speakers === "STEREO"
              ? { text: t.pillStereo, spoken: t.pillStereoSpoken }
              : pills.speakers === "SURROUND_5_1"
                ? { text: t.pill51, spoken: t.pill51Spoken }
                : pills.speakers === "SURROUND_7_1"
                  ? { text: t.pill71, spoken: t.pill71Spoken }
                  : pills.speakers === "OTHER"
                    ? { text: t.pillChannels(pills.channels), spoken: t.pillChannelsSpoken(pills.channels) }
                    : null;
    const entries: { text: string; spoken?: string }[] = [];
    if (pills.resolution) entries.push({ text: pills.resolution });
    if (pills.frameRate) entries.push({ text: t.pillFps(pills.frameRate), spoken: t.pillFpsSpoken(pills.frameRate) });
    if (pills.codec) entries.push({ text: pills.codec });
    if (speakers) entries.push(speakers);
    return (
        <div class="stream-pills">
            {entries.map((entry) => (
                <span key={entry.text} class="stream-pill" aria-label={entry.spoken}>
                    {entry.text}
                </span>
            ))}
        </div>
    );
}

/**
 * Player tools as buttons in the top row, never behind a menu (Melvin, 2026-11-19): OpenSubtitles search first (when the
 * key is built in), Subtitle timing while captions are on, Channels / Record on live, Fit, then Audio, Captions and VOD speed.
 * Keyed, so the remote stays on Captions when Subtitle timing appears beside it.
 */
function TopRow(props: {
    item: Item | null;
    onBusy: () => void;
    live: boolean;
    speed: number;
    fit: "FIT" | "ZOOM" | "STRETCH";
    onFit: () => void;
    onChannels?: () => void;
    onTiming: () => void;
    onSleep: () => void;
}) {
    const p = useStore(playback);
    const sleep = useStore(sleepState);
    const sleepLabel =
        sleep?.kind === "at"
            ? t.sleepTimerActive(t.sleepTimerBadgeMin(Math.max(1, Math.ceil((sleep.deadline - Date.now()) / 60_000))))
            : sleep?.kind === "end"
              ? t.sleepTimerActive(t.sleepTimerBadgeEnd)
              : t.sleepTimer;
    const list = tracks();
    const audio = list.filter((x) => x.type === "AUDIO");
    const text = list.filter((x) => x.type === "TEXT");
    const [searchOpen, setSearchOpen] = useState(false);
    const [SearchDialog, setSearchDialog] = useState<ComponentType<{
        item: Item;
        onClose: () => void;
        onBusy: () => void;
    }> | null>(null);
    const recordingApi = useRecordingApi();
    const recording = recordingApi?.isRecordingInstant() ?? false;
    const showSearch = !!props.item && subtitleSearchOn() && onDemand(props.item);
    const showSpeed = !props.live && !recording;
    useEffect(() => {
        if (!searchOpen || SearchDialog) return;
        let live = true;
        void import("./subtitle-search.tsx").then((mod) => {
            if (live) setSearchDialog(() => mod.SubtitleSearchDialog);
        });
        return () => {
            live = false;
        };
    }, [searchOpen, SearchDialog]);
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
                    <Button
                        key="record"
                        label={recording ? t.stopRecording : t.record}
                        onClick={() => void recordingApi?.toggleInstantRecord()}
                    />
                ) : null}
                {!recording ? <Button key="fit" label={`${t.fitButton}: ${t.fitModes[props.fit]}`} onClick={props.onFit} /> : null}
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
                <Button key="sleep" kind={sleep ? "primary" : undefined} label={sleepLabel} onClick={props.onSleep} />
            </div>
            {searchOpen && props.item && SearchDialog ? (
                <SearchDialog item={props.item} onClose={() => setSearchOpen(false)} onBusy={props.onBusy} />
            ) : null}
        </>
    );
}
