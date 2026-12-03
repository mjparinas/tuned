// The player (docs/decisions/player.md): only video until a key. OK shows the channel, now and next, which hide
// themselves after a few seconds; up and down change channel while they're hidden; number keys jump to a channel;
// Last channel flips back; Back hides them, then closes the player. A movie or episode shows its name and where it is
// instead: OK pauses and plays, left and right skip 10 seconds back and forward, and where it was left is kept. A
// stream that won't start says so in words, with Try again. Top-row tools: OpenSubtitles (when built in) → timing
// (other) → Audio → CC → speed. Caption styling, subtitle timing and remembered-track match/save are other threads.
import { KeplerCaptionsView, KeplerVideoSurfaceView } from "@amazon-devices/react-native-w3cmedia";
import { useTVEventHandler, type HWEvent } from "@amazon-devices/react-native-kepler";
import { NUMBER_WAIT_MS, typeDigit } from "@tuned/shared/channel-dial";
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { SubtitleFailed, type Result, type Search } from "@tuned/shared/opensubtitles";
import type { AppModel, State } from "../app/model";
import { hasPremium } from "../app/model";
import { lineAt, onDemand, problemMessage, resultLabel } from "../app/subtitles";
import type { Playable } from "../core/models";
import type { PlaybackState, VegaPlayer } from "../platform/VegaPlayer";
import {
    hasAudioChoice,
    hasTextChoice,
    nextAudioIndex,
    nextTextIndex,
    selectedAudioIndex,
    selectedTextIndex,
    trackDisplayName,
    type PlaybackTrack,
} from "../platform/playbackTracks";
import { MiniGuide } from "./MiniGuide";
import { Button, Focusable, ProgressBar, Spinner } from "./parts";
import { locale, t } from "./strings";
import { colours, SAFE, useDp } from "./theme";
import { clockTime } from "../core/progress";

const HIDE_MS = 5000;
const SKIP_S = 10;
const KEEP_MS = 15_000;

const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });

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
            /** Preview / tests: seed the track lists (URL mode usually leaves them empty). */
            tracks?: { audio: PlaybackTrack[]; text: PlaybackTrack[] };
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
    const [tracks, setTracks] = React.useState<{ audio: PlaybackTrack[]; text: PlaybackTrack[] }>(shown?.tracks ?? { audio: [], text: [] });
    const [audioAt, setAudioAt] = React.useState(() => selectedAudioIndex(shown?.tracks?.audio ?? []));
    const [textAt, setTextAt] = React.useState(() => selectedTextIndex(shown?.tracks?.text ?? []));
    const [searchOpen, setSearchOpen] = React.useState(false);
    const tune = vod ? null : state.tune;
    const showNumbers = state.prefs.channelNumbers;
    const canFlip = !vod && model.canFlipBack();

    const flash = React.useCallback((line: string) => {
        setDialNote(line);
        if (noteTimer.current) clearTimeout(noteTimer.current);
        noteTimer.current = setTimeout(() => setDialNote(null), HIDE_MS);
    }, []);

    const settleDigits = React.useCallback(
        (typed: string) => {
            setDigits("");
            void model.jumpToNumber(typed).then((result) => {
                if (result === "missing") {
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
        player.onTracks = () => {
            const next = player.tracks();
            setTracks(next);
            setAudioAt(selectedAudioIndex(next.audio));
            setTextAt(selectedTextIndex(next.text));
        };
        player.onEnded = () => {
            void model.streamEnded();
        };
        player.onTracks();
        return () => {
            player.onState = () => {};
            player.onTracks = () => {};
            player.onEnded = () => {};
        };
    }, [player, model, shown]);

    const showControls = React.useCallback(() => {
        setControls(true);
        if (hideTimer.current) clearTimeout(hideTimer.current);
        hideTimer.current = setTimeout(() => setControls(false), HIDE_MS);
    }, []);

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

    React.useImperativeHandle(ref, () => ({
        back() {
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
        if (shown || event.eventKeyAction === 1 || searchOpen) return;
        const type = event.eventType;
        if (guideOpen) {
            if (type === "menu") setGuideOpen(false);
            return;
        }
        if (vod) {
            if (type === "select" || type === "play_pause" || type === "playpause") {
                if (controls || type !== "select") {
                    const now = player.togglePause();
                    setPaused(now);
                    model.pauseChanged(now);
                }
                showControls();
            } else if (type === "left" || type === "rewind") {
                const from = player.position().at;
                player.seekBy(-SKIP_S);
                model.noteSeek(from, player.position().at);
                showControls();
            } else if (type === "right" || type === "fast_forward") {
                const from = player.position().at;
                player.seekBy(SKIP_S);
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
            player.seekLiveBy(-SKIP_S);
            showControls();
            return;
        }
        if (canLiveRewind && (type === "right" || type === "fast_forward")) {
            player.seekLiveBy(SKIP_S);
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

    const cycleAudio = () => {
        if (!hasAudioChoice(tracks.audio)) return;
        const next = nextAudioIndex(tracks.audio, audioAt);
        setAudioAt(next);
        if (!shown) player.selectAudio(next);
        showControls();
    };

    const cycleText = () => {
        if (!hasTextChoice(tracks.text)) return;
        const next = nextTextIndex(tracks.text, textAt);
        setTextAt(next);
        if (!shown) player.selectText(next);
        showControls();
    };

    const audioLabel = hasAudioChoice(tracks.audio)
        ? `${t.audio}: ${trackDisplayName(tracks.audio[audioAt] ?? tracks.audio[0]!, audioAt, t.track)}`
        : t.audio;
    const textLabel = hasTextChoice(tracks.text)
        ? `${t.captions}: ${textAt < 0 ? t.captionsOff : trackDisplayName(tracks.text[textAt]!, textAt, t.track)}`
        : t.captions;

    return (
        <View style={{ flex: 1, backgroundColor: "#000" }}>
            <KeplerVideoSurfaceView
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                onSurfaceViewCreated={(handle: string) => player.setSurface(handle)}
                onSurfaceViewDestroyed={() => player.setSurface(null)}
            />
            <KeplerCaptionsView
                show
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                onCaptionViewCreated={(handle: string) => player.setCaptions(handle)}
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
            {digits || dialNote ? (
                <Text
                    style={{
                        position: "absolute",
                        top: dp(SAFE.top + 12),
                        right: dp(SAFE.side + 24),
                        color: colours.text,
                        fontSize: digits ? dp(40) : dp(22),
                        fontWeight: "700",
                        fontVariant: ["tabular-nums"],
                    }}
                >
                    {digits || dialNote}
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
            {controls && !guideOpen && !searchOpen ? (
                // Top row: OpenSubtitles first, then timing (other thread), Audio, CC, speed.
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
                    <Button label={audioLabel} disabled={!hasAudioChoice(tracks.audio)} onPress={cycleAudio} />
                    <Button label={textLabel} disabled={!hasTextChoice(tracks.text)} onPress={cycleText} />
                    {vod ? (
                        <Button
                            label={`${t.speed}: ${t.speedLabel(state.vodSpeed)}`}
                            onPress={() => {
                                model.bumpSpeed();
                                showControls();
                            }}
                        />
                    ) : null}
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
                    <View style={{ flexDirection: "row", alignItems: "baseline", gap: dp(14) }}>
                        {showNumbers ? (
                            <Text style={{ color: colours.muted, fontSize: dp(18), fontVariant: ["tabular-nums"] }}>{channel.number}</Text>
                        ) : null}
                        <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(24), fontWeight: "600", flexShrink: 1 }}>
                            {channel.name}
                        </Text>
                    </View>
                    {guide.slice(0, 2).map((p, i) => (
                        <Text
                            key={`${p.start}`}
                            numberOfLines={1}
                            style={{ color: i === 0 ? colours.text : colours.muted, fontSize: dp(15) }}
                        >
                            {`${i === 0 ? t.now : t.next}  ${clock(p.start)}–${clock(p.end)}  ${p.title}`}
                        </Text>
                    ))}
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
            {vod && model.skipIntroVisible(position.at, position.length, paused) ? (
                <View
                    style={{
                        position: "absolute",
                        right: dp(SAFE.side + 24),
                        bottom: dp(SAFE.top + 112),
                    }}
                >
                    <Button label={t.skipIntro} filled onPress={() => model.skipIntro()} />
                </View>
            ) : null}
        </View>
    );
});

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
