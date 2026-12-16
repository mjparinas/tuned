// The player (docs/decisions/player.md): only video until a key. OK shows the channel, now and next, which hide
// themselves after a few seconds; up and down change channel while they're hidden; number keys jump to a channel;
// Last channel flips back; Back hides them, then closes the player. A movie or episode shows its name and where it is
// instead: OK pauses and plays, left and right skip 10 seconds back and forward, and where it was left is kept. A
// stream that won't start says so in words, with Try again. Top-row tools: OpenSubtitles (when built in) → Timing (when
// captions are on) → Audio → CC → speed; Skip back can show captions for the replay. Remembered picks go through
// model.rememberTrack / restoreTracks (docs/decisions/vega.md#captions) — no second store.
import { KeplerVideoSurfaceView } from "@amazon-devices/react-native-w3cmedia";
import { useTVEventHandler, type HWEvent } from "@amazon-devices/react-native-kepler";
import { NUMBER_WAIT_MS, typeDigit } from "@tuned/shared/channel-dial";
import type { OfferedTrack } from "@tuned/shared/playbackTracks";
import { VIDEO_FITS, nextOf, type VideoFit } from "@tuned/shared/player-prefs";
import { sleepMinutesLeft } from "@tuned/shared/sleep-timer";
import { SLEEP_TIMER_WORDS } from "@tuned/shared/sleep-timer-strings";
import { EMPTY_STREAM_PILLS, hasAnyPill, type StreamPills } from "@tuned/shared/stream-info";
import { BIG_STEP_MS, SMALL_STEP_MS, step } from "@tuned/shared/subtitleOffset";
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { SubtitleFailed, type Result, type Search } from "@tuned/shared/opensubtitles";
import type { AppModel, State } from "../app/model";
import { hasPremium } from "../app/model";
import { lineAt, onDemand, problemMessage, resultLabel } from "../app/subtitles";
import type { Playable } from "../core/models";
import type { PlaybackState, VegaPlayer } from "../platform/VegaPlayer";
import { CaptionLine, TimingPanel, type TimingRow } from "./Captions";
import { LockPin } from "./Locks";
import { MiniGuide } from "./MiniGuide";
import { SleepTimerPanel } from "./SleepTimerPanel";
import { clock, Fade, onNow, shareOf, UpNext, useZapBanner, ZapBanner } from "./ChannelBanner";
import { Button, ChannelLogo, Focusable, NowBar, ProgressBar, Spinner } from "./parts";
import { language, t } from "./strings";
import { colours, SAFE, useDp } from "./theme";
import { clockTime } from "../core/progress";

const trackName = (track: OfferedTrack | undefined, index: number) => track?.label?.trim() || track?.language?.trim() || t.track(index);

const NOTE_MS = 4000;
const KEEP_MS = 15_000;
const CAPTION_TICK_MS = 250;

function vegaScalingMode(fit: VideoFit): "fit" | "fill" | "strech" {
    if (fit === "ZOOM") return "fill";
    if (fit === "STRETCH") return "strech";
    return "fit";
}

export interface PlayerHandle {
    /** Back: true when it was used to hide the controls, so the player stays open. */
    back(): boolean;
}

export const PlayerScreen = React.forwardRef<
    PlayerHandle,
    {
        model: AppModel;
        state: State;
        player: VegaPlayer;
        shown?: {
            controls?: boolean;
            playback?: PlaybackState;
            position?: { at: number; length: number };
            paused?: boolean;
            /** A caption line on screen; the timing panel open at this offset. */
            caption?: string;
            timing?: number;
            /** Preview: seed Audio / CC lists (URL mode often leaves them empty). */
            tracks?: { audio: OfferedTrack[]; text: OfferedTrack[] };
            /** Preview: seed stream info pills (resolution, fps, codec, speakers). */
            pills?: StreamPills;
            /** Preview: the channel-change banner on screen. */
            zap?: boolean;
            /** Preview: the time of day, for the guide's progress and the clock. */
            now?: number;
        };
    }
>(function PlayerScreen({ model, state, player, shown }, ref) {
    const dp = useDp();
    const [playback, setPlayback] = React.useState<PlaybackState>(shown?.playback ?? "starting");
    const [controls, setControls] = React.useState(!!shown?.controls);
    const [guideOpen, setGuideOpen] = React.useState(false);
    const [digits, setDigits] = React.useState("");
    const [dialNote, setDialNote] = React.useState<string | null>(null);
    const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const digitTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const noteTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const vod = state.vod;
    const channel = vod ? null : (state.lineup?.channels.find((c) => c.id === state.channelId) ?? null);
    const guide = channel ? (state.guide[channel.id] ?? []) : [];
    const [position, setPosition] = React.useState(shown?.position ?? { at: 0, length: 0 });
    const [paused, setPaused] = React.useState(!!shown?.paused);
    const [searchOpen, setSearchOpen] = React.useState(false);
    const [sleepOpen, setSleepOpen] = React.useState(false);
    const tune = vod ? null : state.tune;
    const [cue, setCue] = React.useState(shown?.caption ?? "");
    const [captionsOn, setCaptionsOn] = React.useState(!!shown?.caption);
    const [offsetMs, setOffsetMs] = React.useState(shown?.timing ?? 0);
    const offset = React.useRef(offsetMs);
    offset.current = offsetMs;
    const [timing, setTiming] = React.useState(shown?.timing !== undefined);
    const [timingRow, setTimingRow] = React.useState<TimingRow>(0);
    const [audioTracks, setAudioTracks] = React.useState<OfferedTrack[]>(shown?.tracks?.audio ?? []);
    const [textTracks, setTextTracks] = React.useState<OfferedTrack[]>(shown?.tracks?.text ?? []);
    const [audioAt, setAudioAt] = React.useState(() => Math.max(0, shown?.tracks?.audio?.findIndex((x) => x.selected) ?? 0));
    const [textAt, setTextAt] = React.useState(() => shown?.tracks?.text?.findIndex((x) => x.selected) ?? -1);
    const [pills, setPills] = React.useState<StreamPills>(shown?.pills ?? EMPTY_STREAM_PILLS);
    const audioCheckedFor = React.useRef<string | null>(null);
    const itemKey = vod?.id ?? state.channelId;
    const zapShown = useZapBanner(vod || shown ? null : state.channelId, playback === "playing", !!shown?.zap);

    const syncTrackButtons = React.useCallback(() => {
        if (shown?.tracks) {
            setAudioTracks(shown.tracks.audio);
            setTextTracks(shown.tracks.text);
            setAudioAt(
                Math.max(
                    0,
                    shown.tracks.audio.findIndex((x) => x.selected),
                ),
            );
            setTextAt(shown.tracks.text.findIndex((x) => x.selected));
            return;
        }
        const audio = player.tracks.audio();
        const text = player.tracks.text();
        setAudioTracks(audio);
        setTextTracks(text);
        setAudioAt(
            Math.max(
                0,
                audio.findIndex((x) => x.selected),
            ),
        );
        setTextAt(player.tracks.textIndex());
    }, [player, shown]);

    // Subtitle timing belongs to one video (Android keeps it until the player closes), so another starts in sync.
    React.useEffect(() => {
        if (shown) return;
        setOffsetMs(0);
        setTiming(false);
    }, [itemKey, shown]);

    // The caption line, the show's remembered tracks once the stream lists them, and the end of a replay.
    React.useEffect(() => {
        if (shown) return;
        const tracks = player.tracks;
        let listed = "";
        const tick = setInterval(() => {
            const on = tracks.textIndex() >= 0;
            setCaptionsOn(on);
            setCue(on ? tracks.cueAt(offset.current) : "");
            const counts = `${tracks.audio().length}/${tracks.text().length}`;
            if (counts !== listed && counts !== "0/0") {
                void model.restoreTracks().then(() => syncTrackButtons());
            } else {
                syncTrackButtons();
            }
            listed = counts;
            if (vod) model.tickCaptions(player.position().at);
        }, CAPTION_TICK_MS);
        return () => clearInterval(tick);
    }, [player, model, shown, itemKey, vod, syncTrackButtons]);
    const showNumbers = state.prefs.channelNumbers;
    const canFlip = !vod && model.canFlipBack();

    const flash = React.useCallback((line: string) => {
        setDialNote(line);
        if (noteTimer.current) clearTimeout(noteTimer.current);
        noteTimer.current = setTimeout(() => setDialNote(null), NOTE_MS);
    }, []);

    const settleDigits = React.useCallback(
        (typed: string) => {
            setDigits("");
            void model.jumpToNumber(typed).then((result) => {
                if (result === "locked") flash(t.lockRefused);
                else if (result === "missing") {
                    const n = Number(typed);
                    if (Number.isFinite(n) && n > 0) flash(t.noChannel(n));
                }
            });
        },
        [model, flash],
    );
    const canGuide = !!channel && model.visibleChannels().length > 1;
    const canSearch = !!vod && onDemand(vod) && model.subtitleSearchOn();
    const subtitleLine = lineAt(state.externalSubs, vod?.id, position.at);

    React.useEffect(() => {
        setGuideOpen(false);
    }, [state.channelId, vod]);

    // A movie's time moves while its controls show, and where it is gets kept every few seconds.
    React.useEffect(() => {
        if (shown || !vod) return;
        const tick = setInterval(() => setPosition(player.position()), 500);
        const keep = setInterval(() => void model.rememberPosition().catch(() => undefined), KEEP_MS);
        return () => {
            clearInterval(tick);
            clearInterval(keep);
        };
    }, [player, model, vod, shown]);

    React.useEffect(() => {
        if (shown) return;
        player.onState = (next) => {
            setPlayback(next);
            model.playback(next);
        };
        player.onEnded = () => {
            void model.streamEnded();
        };
        return () => {
            player.onState = () => {};
            player.onEnded = () => {};
        };
    }, [player, model, shown]);

    // Stream info pills and one-time silent-channel check once the stream is playing.
    React.useEffect(() => {
        if (shown) return;
        if (playback !== "playing") {
            setPills(EMPTY_STREAM_PILLS);
            return;
        }
        setPills(player.streamInfo());
        if (itemKey && audioCheckedFor.current !== itemKey) {
            audioCheckedFor.current = itemKey;
            const codec = player.checkAudio();
            if (codec) flash(t.noSound(codec));
        }
        const poll = setInterval(() => setPills(player.streamInfo()), 1500);
        return () => clearInterval(poll);
    }, [player, playback, itemKey, shown, flash]);

    const controlsTimeoutMs = state.prefs.controlsTimeoutMs;
    const showControls = React.useCallback(() => {
        setControls(true);
        if (hideTimer.current) clearTimeout(hideTimer.current);
        hideTimer.current = setTimeout(() => setControls(false), controlsTimeoutMs);
    }, [controlsTimeoutMs]);

    const cycleFit = React.useCallback(() => {
        const next = nextOf(VIDEO_FITS, state.prefs.videoFit);
        void model.setPrefs({ videoFit: next });
        flash(t.fitModes[next]);
        showControls();
    }, [state.prefs.videoFit, model, flash, showControls]);

    React.useEffect(
        () => () => {
            if (hideTimer.current) clearTimeout(hideTimer.current);
            if (digitTimer.current) clearTimeout(digitTimer.current);
            if (noteTimer.current) clearTimeout(noteTimer.current);
        },
        [],
    );

    // A channel auto-tune found shows its controls, with Next stream, for a few seconds.
    const found = !!tune?.found;
    React.useEffect(() => {
        if (found && !shown) showControls();
    }, [found, shown, showControls]);

    const openTiming = () => {
        if (hideTimer.current) clearTimeout(hideTimer.current);
        setControls(false);
        setTimingRow(0);
        setTiming(true);
    };

    const cycleAudio = () => {
        if (audioTracks.length < 2) return;
        const at = Math.max(0, audioAt);
        const next = (at + 1) % audioTracks.length;
        const chosen = audioTracks[next];
        if (!shown) {
            player.tracks.selectAudio(next);
            void model.rememberTrack("audio", chosen ? { ...chosen, index: next, selected: true } : null);
        }
        setAudioAt(next);
        showControls();
    };

    const cycleText = () => {
        if (!textTracks.length) return;
        const next = textAt < 0 ? 0 : textAt + 1 >= textTracks.length ? -1 : textAt + 1;
        if (!shown) {
            player.tracks.selectText(next);
            void model.rememberTrack("text", next < 0 ? null : { ...textTracks[next]!, index: next, selected: true });
        }
        setTextAt(next);
        setCaptionsOn(next >= 0);
        showControls();
    };

    const sleepWords = SLEEP_TIMER_WORDS[language];
    const sleepLabel =
        state.sleepTimer?.kind === "at"
            ? sleepWords.buttonActive(sleepWords.badgeMin(sleepMinutesLeft(state.sleepTimer.deadline, Date.now())))
            : state.sleepTimer?.kind === "end"
              ? sleepWords.buttonActive(sleepWords.badgeEnd)
              : sleepWords.title;
    const nowMs = shown?.now ?? Date.now();
    const programmeEndMs = guide.find((p) => p.start <= nowMs && p.end > nowMs)?.end ?? null;
    const nowNext = onNow(guide, nowMs);
    const nowShare = shareOf(nowNext.now, nowMs);
    const audioLabel = audioTracks.length >= 2 ? `${t.audio}: ${trackName(audioTracks[audioAt] ?? audioTracks[0], audioAt)}` : t.audio;
    const textLabel =
        textTracks.length >= 1 ? `${t.captions}: ${textAt < 0 ? t.captionsOff : trackName(textTracks[textAt], textAt)}` : t.captions;

    React.useImperativeHandle(ref, () => ({
        back() {
            if (state.upNext) {
                void model.cancelUpNext();
                return true;
            }
            if (sleepOpen) {
                setSleepOpen(false);
                return true;
            }
            if (timing) {
                setTiming(false);
                return true;
            }
            if (guideOpen) {
                setGuideOpen(false);
                return true;
            }
            if (searchOpen) {
                setSearchOpen(false);
                return true;
            }
            if (!controls) return false;
            setControls(false);
            return true;
        },
    }));

    const canLiveRewind = !vod && hasPremium(state.account) && !!player.liveWindow();

    useTVEventHandler((event: HWEvent) => {
        if (shown || event.eventKeyAction === 1 || searchOpen || sleepOpen || state.lockAsk || state.upNext) return;
        const type = event.eventType;
        if (timing) {
            if (type === "up") setTimingRow((r) => (r > 0 ? ((r - 1) as TimingRow) : r));
            else if (type === "down") setTimingRow((r) => (r < 2 ? ((r + 1) as TimingRow) : r));
            else if ((type === "left" || type === "right") && timingRow < 2) {
                setOffsetMs((now) => step(now, (type === "left" ? -1 : 1) * (timingRow === 0 ? SMALL_STEP_MS : BIG_STEP_MS)));
            } else if (type === "select") {
                if (timingRow === 2) setOffsetMs(0);
                else setTiming(false);
            }
            return;
        }
        if (guideOpen) {
            if (type === "menu") setGuideOpen(false);
            return;
        }
        if (controls && captionsOn && type === "down") return openTiming();
        if (vod) {
            if (type === "select" || type === "play_pause" || type === "playpause") {
                if (controls || type !== "select") {
                    const now = player.togglePause();
                    setPaused(now);
                    model.pauseChanged(now);
                }
                showControls();
            } else if (type === "left" || type === "rewind") {
                const where = player.position();
                model.skipBackCaptions(where.at, where.length);
                const from = where.at;
                player.seekBy(-(state.prefs.seekBackMs / 1000));
                model.noteSeek(from, player.position().at);
                showControls();
            } else if (type === "right" || type === "fast_forward") {
                const from = player.position().at;
                player.seekBy(state.prefs.seekForwardMs / 1000);
                model.noteSeek(from, player.position().at);
                showControls();
            } else if (type === "up" || type === "down" || type === "menu" || type === "info") showControls();
            return;
        }
        if (/^num_\d$/.test(type)) {
            const next = typeDigit(digits, Number(type.slice(4)));
            setDigits(next);
            setDialNote(null);
            if (digitTimer.current) clearTimeout(digitTimer.current);
            // Always wait after the last digit, as Android's ChannelDial does (even at five digits).
            digitTimer.current = setTimeout(() => settleDigits(next), NUMBER_WAIT_MS);
            return;
        }
        // Android KEYCODE_LAST_CHANNEL / a remote's flip-back; sticks without that key use the on-screen button.
        if (type === "last_channel" || type === "previous_channel" || type === "channel_last") {
            void model.flipBack();
            return;
        }
        if (type === "play_pause" || type === "playpause") {
            const now = player.togglePause();
            setPaused(now);
            showControls();
            return;
        }
        if (canLiveRewind && (type === "left" || type === "rewind")) {
            player.seekLiveBy(-(state.prefs.seekBackMs / 1000));
            showControls();
            return;
        }
        if (canLiveRewind && (type === "right" || type === "fast_forward")) {
            player.seekLiveBy(state.prefs.seekForwardMs / 1000);
            showControls();
            return;
        }
        if (!controls && (type === "up" || type === "channel_up")) return void model.zap(-1);
        if (!controls && (type === "down" || type === "channel_down")) return void model.zap(1);
        // Fire TV has no Guide key: Menu opens the mini guide on live, as Android's Fire TV build does.
        if (type === "menu" && canGuide) {
            setControls(false);
            setGuideOpen(true);
            return;
        }
        if (type === "select" || type === "menu" || type === "info" || type === "left" || type === "right") showControls();
    });

    return (
        <View style={{ flex: 1, backgroundColor: "#000" }}>
            <KeplerVideoSurfaceView
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                scalingmode={vegaScalingMode(state.prefs.videoFit)}
                onSurfaceViewCreated={(handle: string) => player.setSurface(handle)}
                onSurfaceViewDestroyed={() => player.setSurface(null)}
            />
            <CaptionLine
                style={
                    controls
                        ? { ...state.captions.captions, bottomPadding: Math.max(state.captions.captions.bottomPadding, 0.34) }
                        : state.captions.captions
                }
                text={cue}
                size={dp(26)}
            />
            {playback === "starting" || playback === "buffering" ? (
                <View
                    style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}
                >
                    <Spinner
                        line={
                            tune && !tune.found && !tune.failed
                                ? t.tuning(tune.at + 1, tune.ids.length)
                                : state.playerNote
                                  ? state.playerNote
                                  : playback === "starting"
                                    ? t.starting
                                    : t.buffering
                        }
                    />
                </View>
            ) : null}
            {state.playerNote && playback !== "starting" && playback !== "buffering" && !(tune && !tune.found && !tune.failed) ? (
                <View
                    style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}
                >
                    <Spinner line={state.playerNote} />
                </View>
            ) : null}
            {tune?.failed || (playback === "failed" && !tune && !state.playerNote) ? (
                <View
                    style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: colours.scrim,
                        gap: dp(16),
                        padding: dp(48),
                    }}
                >
                    <Text style={{ color: colours.text, fontSize: dp(18), textAlign: "center", maxWidth: dp(520), lineHeight: dp(26) }}>
                        {tune ? t.tuneNone(tune.title) : vod ? t.movieDidntStart : t.didntStart}
                    </Text>
                    <View style={{ flexDirection: "row", gap: dp(12) }}>
                        <Button
                            label={t.tryAgain}
                            filled
                            start
                            onPress={() =>
                                tune
                                    ? void model.retryTune()
                                    : vod
                                      ? void model.playVod(vod, state.positions[vod.id] ?? 0)
                                      : channel && void model.play(channel)
                            }
                        />
                        <Button label={t.back} onPress={() => void model.stopPlaying()} />
                    </View>
                </View>
            ) : null}
            {state.recordingBusy ? (
                <Text
                    style={{
                        position: "absolute",
                        top: dp(SAFE.top + 12),
                        left: dp(SAFE.side + 24),
                        color: "#fff",
                        backgroundColor: "#c62828",
                        paddingHorizontal: dp(10),
                        paddingVertical: dp(4),
                        borderRadius: dp(4),
                        fontSize: dp(14),
                        fontWeight: "700",
                        overflow: "hidden",
                    }}
                >
                    {`REC · ${state.recordingBusy.title}`}
                </Text>
            ) : null}
            {digits || dialNote || state.notice?.text ? (
                <Text
                    style={{
                        position: "absolute",
                        top: dp(SAFE.top + 12),
                        right: dp(SAFE.side + 24),
                        maxWidth: dp(560),
                        textAlign: "right",
                        color: colours.text,
                        fontSize: digits ? dp(40) : dp(22),
                        fontWeight: "700",
                        fontVariant: ["tabular-nums"],
                    }}
                >
                    {digits || dialNote || state.notice?.text}
                </Text>
            ) : null}
            {guideOpen && channel ? <MiniGuide model={model} state={state} channel={channel} onClose={() => setGuideOpen(false)} /> : null}
            {subtitleLine ? (
                <Text
                    accessibilityRole="text"
                    style={{
                        position: "absolute",
                        left: "10%",
                        right: "10%",
                        bottom: dp(SAFE.top + (controls && vod ? 140 : 48)),
                        color: "#fff",
                        fontSize: dp(22),
                        lineHeight: dp(30),
                        textAlign: "center",
                        textShadowColor: "#000",
                        textShadowOffset: { width: 0, height: 2 },
                        textShadowRadius: 4,
                    }}
                >
                    {subtitleLine}
                </Text>
            ) : null}
            {searchOpen && vod ? <SubtitleSearchPanel model={model} vod={vod} onClose={() => setSearchOpen(false)} /> : null}
            {sleepOpen ? (
                <SleepTimerPanel
                    model={model}
                    sleep={state.sleepTimer}
                    live={!vod}
                    isEpisode={!!vod?.titleId}
                    programmeEndMs={programmeEndMs}
                    onClose={() => {
                        setSleepOpen(false);
                        showControls();
                    }}
                />
            ) : null}
            {state.sleepWarning && !sleepOpen ? (
                <View
                    style={{
                        position: "absolute",
                        bottom: dp(SAFE.top + 36),
                        alignSelf: "center",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: dp(12),
                        backgroundColor: colours.card,
                        paddingHorizontal: dp(20),
                        paddingVertical: dp(12),
                        borderRadius: dp(12),
                    }}
                >
                    <Text style={{ color: colours.text, fontSize: dp(16), fontWeight: "600" }}>{sleepWords.stoppingSoon}</Text>
                    <Button label={sleepWords.extend} filled start onPress={() => model.extendSleep()} />
                    <Button label={sleepWords.turnOff} onPress={() => model.cancelSleep()} />
                </View>
            ) : null}
            {controls && !guideOpen && !searchOpen && !sleepOpen ? (
                // Top row: OpenSubtitles → Timing (when captions are on) → Audio → CC → speed → Sleep timer.
                <View
                    style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        flexDirection: "row",
                        justifyContent: "flex-end",
                        alignItems: "center",
                        gap: dp(10),
                        paddingHorizontal: dp(SAFE.side + 24),
                        paddingTop: dp(SAFE.top + 12),
                    }}
                >
                    {canSearch ? <Button label={t.subtitleSearch} start filled onPress={() => setSearchOpen(true)} /> : null}
                    {captionsOn ? <Button label={t.subtitleTiming} onPress={openTiming} /> : null}
                    <Button label={`${t.fitButton}: ${t.fitModes[state.prefs.videoFit]}`} onPress={cycleFit} />
                    <Button label={audioLabel} disabled={audioTracks.length < 2} onPress={cycleAudio} />
                    <Button label={textLabel} disabled={textTracks.length < 1} onPress={cycleText} />
                    {vod ? (
                        <Button
                            label={`${t.speed}: ${t.speedLabel(state.vodSpeed)}`}
                            onPress={() => {
                                model.bumpSpeed();
                                showControls();
                            }}
                        />
                    ) : null}
                    <Button
                        label={sleepLabel}
                        filled={!!state.sleepTimer}
                        onPress={() => {
                            if (hideTimer.current) clearTimeout(hideTimer.current);
                            setControls(false);
                            setSleepOpen(true);
                        }}
                    />
                </View>
            ) : null}
            {controls && !guideOpen && channel ? (
                <View
                    style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        paddingHorizontal: dp(SAFE.side + 24),
                        paddingBottom: dp(SAFE.top + 16),
                        paddingTop: dp(28),
                        backgroundColor: colours.scrim,
                        gap: dp(8),
                    }}
                >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14) }}>
                        <ChannelLogo name={channel.name} logo={channel.logo} width={dp(72)} height={dp(40)} />
                        {showNumbers ? (
                            <Text style={{ color: colours.muted, fontSize: dp(18), fontVariant: ["tabular-nums"] }}>{channel.number}</Text>
                        ) : null}
                        <Text
                            numberOfLines={1}
                            style={{ color: colours.text, fontSize: dp(24), fontWeight: "600", flexShrink: 1, flexGrow: 1 }}
                        >
                            {channel.name}
                        </Text>
                        <Text style={{ color: colours.text, fontSize: dp(20), fontWeight: "500", fontVariant: ["tabular-nums"] }}>
                            {clock(nowMs)}
                        </Text>
                    </View>
                    <StreamPillsRow pills={pills} />
                    {[nowNext.now, nowNext.next].map((p, i) =>
                        p ? (
                            <View key={`${p.start}`} style={{ gap: dp(6) }}>
                                <Text numberOfLines={1} style={{ color: i === 0 ? colours.text : colours.muted, fontSize: dp(15) }}>
                                    {`${i === 0 ? t.now : t.next}  ${clock(p.start)}–${clock(p.end)}  ${p.title}`}
                                </Text>
                                {i === 0 && nowShare !== null ? (
                                    <View style={{ maxWidth: dp(520) }}>
                                        <NowBar share={nowShare} />
                                    </View>
                                ) : null}
                            </View>
                        ) : null,
                    )}
                    {paused ? <Text style={{ color: colours.primary, fontSize: dp(15), fontWeight: "600" }}>{t.paused}</Text> : null}
                    {canLiveRewind && player.liveBehind() ? (
                        <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                            <Button
                                label={t.goLive}
                                filled
                                start
                                onPress={() => {
                                    player.goLive();
                                    setPaused(false);
                                    showControls();
                                }}
                            />
                        </View>
                    ) : null}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12), justifyContent: "flex-end" }}>
                        {canGuide ? (
                            <Button
                                label={t.channelList}
                                onPress={() => {
                                    setControls(false);
                                    setGuideOpen(true);
                                }}
                            />
                        ) : null}
                        <Button label={state.recordingBusy ? t.stopRecording : t.record} onPress={() => void model.toggleInstantRecord()} />
                        {tune?.found ? (
                            // Auto-tune found a picture; if it's the wrong event, Next stream carries on down the list.
                            <>
                                <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(14), flexShrink: 1 }}>
                                    {`${t.autoTune}: ${tune.title} · ${tune.at + 1}/${tune.ids.length}`}
                                </Text>
                                <Button label={t.nextStream} filled start onPress={() => void model.nextStream()} />
                            </>
                        ) : null}
                        {canFlip ? <Button label={t.flipBack} start={!tune?.found} onPress={() => void model.flipBack()} /> : null}
                    </View>
                </View>
            ) : null}
            {controls && vod ? (
                <View
                    style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        paddingHorizontal: dp(SAFE.side + 24),
                        paddingBottom: dp(SAFE.top + 16),
                        paddingTop: dp(28),
                        backgroundColor: colours.scrim,
                        gap: dp(10),
                    }}
                >
                    <View style={{ flexDirection: "row", alignItems: "baseline", gap: dp(14) }}>
                        <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(24), fontWeight: "600", flexShrink: 1 }}>
                            {vod.title}
                        </Text>
                        {paused ? <Text style={{ color: colours.primary, fontSize: dp(15), fontWeight: "600" }}>{t.paused}</Text> : null}
                    </View>
                    <StreamPillsRow pills={pills} />
                    {vod.subtitle ? (
                        <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(15) }}>
                            {vod.subtitle}
                        </Text>
                    ) : null}
                    {model.nextEpisodeVisible(position.at, position.length) ? (
                        <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                            <Button
                                label={t.nextEpisode}
                                filled
                                start
                                onPress={() => {
                                    void model.playNextEpisode();
                                    showControls();
                                }}
                            />
                        </View>
                    ) : null}
                    {position.length > 0 ? (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14) }}>
                            <Text style={{ color: colours.text, fontSize: dp(14), fontVariant: ["tabular-nums"] }}>
                                {clockTime(position.at)}
                            </Text>
                            <View style={{ flex: 1 }}>
                                <ProgressBar share={position.at / position.length} />
                            </View>
                            <Text style={{ color: colours.muted, fontSize: dp(14), fontVariant: ["tabular-nums"] }}>
                                {clockTime(position.length)}
                            </Text>
                        </View>
                    ) : null}
                </View>
            ) : null}
            {vod && !timing && model.skipIntroVisible(position.at, position.length, paused, controls) ? (
                <View
                    style={{
                        position: "absolute",
                        right: dp(SAFE.side + 24),
                        bottom: dp(SAFE.top + 112),
                    }}
                >
                    <Button label={t.skipIntro} filled start onPress={() => model.skipIntro()} />
                </View>
            ) : null}
            {vod && !timing && model.skipRecapVisible(position.at, position.length, paused) ? (
                <View
                    style={{
                        position: "absolute",
                        right: dp(SAFE.side + 24),
                        bottom: dp(SAFE.top + 112),
                    }}
                >
                    <Button label={t.skipRecap} filled start onPress={() => model.skipRecap()} />
                </View>
            ) : null}
            {vod && !timing && model.skipCreditsVisible(position.at, position.length, paused, controls) ? (
                <View
                    style={{
                        position: "absolute",
                        right: dp(SAFE.side + 24),
                        bottom: dp(SAFE.top + 112),
                    }}
                >
                    <Button label={t.skipCredits} filled start onPress={() => model.skipCredits()} />
                </View>
            ) : null}
            {channel ? (
                <Fade shown={zapShown && !controls && !guideOpen && !state.lockAsk}>
                    <ZapBanner channel={channel} guide={guide} now={nowMs} showNumber={showNumbers} />
                </Fade>
            ) : null}
            {vod && state.upNext ? <UpNext model={model} state={state} now={shown?.now} /> : null}
            {timing ? <TimingPanel offsetMs={offsetMs} row={timingRow} /> : null}
            {state.lockAsk ? (
                <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
                    <LockPin model={model} state={state} />
                </View>
            ) : null}
        </View>
    );
});

function StreamPillsRow({ pills }: { pills: StreamPills }) {
    const dp = useDp();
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
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: dp(6) }}>
            {entries.map((entry) => (
                <Text
                    key={entry.text}
                    accessibilityLabel={entry.spoken}
                    style={{
                        color: "#fff",
                        backgroundColor: "rgba(255,255,255,0.2)",
                        borderColor: "rgba(255,255,255,0.4)",
                        borderWidth: 1,
                        borderRadius: dp(4),
                        paddingHorizontal: dp(7),
                        paddingVertical: dp(2),
                        fontSize: dp(11),
                        fontWeight: "700",
                        letterSpacing: 0.4,
                        overflow: "hidden",
                    }}
                >
                    {entry.text}
                </Text>
            ))}
        </View>
    );
}

type SearchStage =
    | { kind: "searching" }
    | { kind: "results"; search: Search; results: Result[] }
    | { kind: "downloading" }
    | { kind: "failed"; message: string; retry: () => void }
    | { kind: "none" };

function SubtitleSearchPanel({ model, vod, onClose }: { model: AppModel; vod: Playable; onClose: () => void }) {
    const dp = useDp();
    const [stage, setStage] = React.useState<SearchStage>({ kind: "searching" });
    const run = React.useRef(0);

    const startSearch = React.useCallback(() => {
        const mine = ++run.current;
        setStage({ kind: "searching" });
        void (async () => {
            try {
                const { search, results } = await model.searchSubtitles(vod);
                if (mine !== run.current) return;
                if (!results.length) setStage({ kind: "none" });
                else setStage({ kind: "results", search, results });
            } catch (error) {
                if (mine !== run.current) return;
                const problem = error instanceof SubtitleFailed ? error.problem : "offline";
                setStage({ kind: "failed", message: problemMessage(problem), retry: startSearch });
            }
        })();
    }, [model, vod]);

    React.useEffect(() => {
        startSearch();
        return () => {
            run.current++;
        };
    }, [startSearch]);

    const pick = (search: Search, result: Result) => {
        const mine = ++run.current;
        setStage({ kind: "downloading" });
        void (async () => {
            try {
                await model.applySubtitle(vod, search, result);
                if (mine !== run.current) return;
                onClose();
            } catch (error) {
                if (mine !== run.current) return;
                const problem = error instanceof SubtitleFailed ? error.problem : "offline";
                setStage({ kind: "failed", message: problemMessage(problem), retry: () => pick(search, result) });
            }
        })();
    };

    return (
        <View
            style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                bottom: 0,
                backgroundColor: colours.scrim,
                paddingHorizontal: dp(SAFE.side + 48),
                paddingVertical: dp(SAFE.top + 32),
                gap: dp(12),
            }}
        >
            <Text style={{ color: colours.text, fontSize: dp(22), fontWeight: "600" }}>{t.subtitleSearch}</Text>
            {stage.kind === "searching" || stage.kind === "downloading" ? (
                <Spinner line={stage.kind === "searching" ? t.subtitleSearchSearching : t.subtitleSearchDownloading} />
            ) : null}
            {stage.kind === "none" ? <Text style={{ color: colours.text, fontSize: dp(16) }}>{t.subtitleSearchNone}</Text> : null}
            {stage.kind === "failed" ? (
                <View style={{ gap: dp(12) }}>
                    <Text style={{ color: colours.danger, fontSize: dp(16), lineHeight: dp(24) }}>{stage.message}</Text>
                    <View style={{ flexDirection: "row", gap: dp(12) }}>
                        <Button label={t.tryAgain} filled start onPress={stage.retry} />
                        <Button label={t.back} onPress={onClose} />
                    </View>
                </View>
            ) : null}
            {stage.kind === "results" ? (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: dp(8) }}>
                    {stage.results.map((r, i) => (
                        <Focusable
                            key={r.fileId}
                            start={i === 0}
                            onPress={() => pick(stage.search, r)}
                            accessibilityRole="button"
                            accessibilityLabel={resultLabel(r)}
                            style={{
                                minHeight: dp(56),
                                borderRadius: dp(14),
                                paddingHorizontal: dp(14),
                                paddingVertical: dp(10),
                                backgroundColor: colours.card2,
                            }}
                            focusedStyle={{ backgroundColor: colours.line }}
                        >
                            {() => <Text style={{ color: colours.text, fontSize: dp(15), lineHeight: dp(22) }}>{resultLabel(r)}</Text>}
                        </Focusable>
                    ))}
                </ScrollView>
            ) : null}
            {stage.kind !== "failed" ? (
                <View style={{ flexDirection: "row" }}>
                    <Button label={t.back} start={stage.kind !== "results"} onPress={onClose} />
                </View>
            ) : null}
        </View>
    );
}
