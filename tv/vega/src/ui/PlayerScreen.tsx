// The player (docs/decisions/player.md): only video until a key. OK shows the channel, now and next, which hide
// themselves after a few seconds; up and down change channel while they're hidden; number keys jump to a channel;
// Back hides them, then closes the player. A movie or episode shows its name and where it is instead: OK pauses and
// plays, left and right skip 10 seconds back and forward, and where it was left is kept. A stream that won't start
// says so in words, with Try again. Audio and in-band CC sit in the top row (timing before Audio when captions are
// on, then Audio → CC → speed); Skip back can show captions for the replay. Remembered picks go through
// model.rememberTrack / restoreTracks (docs/decisions/vega.md#captions) — no second store.
import { KeplerVideoSurfaceView } from "@amazon-devices/react-native-w3cmedia";
import { useTVEventHandler, type HWEvent } from "@amazon-devices/react-native-kepler";
import type { OfferedTrack } from "@tuned/shared/playbackTracks";
import { BIG_STEP_MS, SMALL_STEP_MS, step } from "@tuned/shared/subtitleOffset";
import * as React from "react";
import { Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import type { PlaybackState, VegaPlayer } from "../platform/VegaPlayer";
import { CaptionLine, TimingPanel, type TimingRow } from "./Captions";
import { Button, ProgressBar, Spinner } from "./parts";
import { locale, t } from "./strings";
import { colours, SAFE, useDp } from "./theme";
import { clockTime } from "../core/progress";

const trackName = (track: OfferedTrack | undefined, index: number) => track?.label?.trim() || track?.language?.trim() || t.track(index);

const HIDE_MS = 5000;
const DIGITS_MS = 1500;
const SKIP_S = 10;
const KEEP_MS = 15_000;
const CAPTION_TICK_MS = 250;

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
            /** A caption line on screen; the timing panel open at this offset. */
            caption?: string;
            timing?: number;
            /** Preview: seed Audio / CC lists (URL mode often leaves them empty). */
            tracks?: { audio: OfferedTrack[]; text: OfferedTrack[] };
        };
    }
>(function PlayerScreen({ model, state, player, shown }, ref) {
    const dp = useDp();
    const [playback, setPlayback] = React.useState<PlaybackState>(shown?.playback ?? "starting");
    const [controls, setControls] = React.useState(!!shown?.controls);
    const [digits, setDigits] = React.useState("");
    const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const digitTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const vod = state.vod;
    const channel = vod ? null : (state.lineup?.channels.find((c) => c.id === state.channelId) ?? null);
    const guide = channel ? (state.guide[channel.id] ?? []) : [];
    const [position, setPosition] = React.useState(shown?.position ?? { at: 0, length: 0 });
    const [paused, setPaused] = React.useState(!!shown?.paused);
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
    const itemKey = vod?.id ?? state.channelId;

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
            void model.vodEnded();
        };
        return () => {
            player.onState = () => {};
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

    const audioLabel = audioTracks.length >= 2 ? `${t.audio}: ${trackName(audioTracks[audioAt] ?? audioTracks[0], audioAt)}` : t.audio;
    const textLabel =
        textTracks.length >= 1 ? `${t.captions}: ${textAt < 0 ? t.captionsOff : trackName(textTracks[textAt], textAt)}` : t.captions;

    React.useImperativeHandle(ref, () => ({
        back() {
            if (timing) {
                setTiming(false);
                return true;
            }
            if (!controls) return false;
            setControls(false);
            return true;
        },
    }));

    useTVEventHandler((event: HWEvent) => {
        if (shown || event.eventKeyAction === 1) return;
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
            const next = (digits + type.slice(4)).slice(-4);
            setDigits(next);
            if (digitTimer.current) clearTimeout(digitTimer.current);
            digitTimer.current = setTimeout(() => {
                setDigits("");
                const found = state.lineup?.channels.find((c) => c.number === Number(next));
                if (found) void model.play(found);
            }, DIGITS_MS);
            return;
        }
        if (!controls && (type === "up" || type === "channel_up")) return void model.zap(-1);
        if (!controls && (type === "down" || type === "channel_down")) return void model.zap(1);
        if (type === "select" || type === "menu" || type === "info" || type === "left" || type === "right") showControls();
    });

    return (
        <View style={{ flex: 1, backgroundColor: "#000" }}>
            <KeplerVideoSurfaceView
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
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
                                : playback === "starting"
                                  ? t.starting
                                  : t.buffering
                        }
                    />
                </View>
            ) : null}
            {tune?.failed || (playback === "failed" && !tune) ? (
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
            {digits ? (
                <Text
                    style={{
                        position: "absolute",
                        top: dp(SAFE.top + 12),
                        right: dp(SAFE.side + 24),
                        color: colours.text,
                        fontSize: dp(40),
                        fontWeight: "700",
                        fontVariant: ["tabular-nums"],
                    }}
                >
                    {digits}
                </Text>
            ) : null}
            {controls ? (
                // Top row: OpenSubtitles (other thread) → Timing (when captions on) → Audio → CC → speed.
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
                    {captionsOn ? <Button label={t.subtitleTiming} onPress={openTiming} /> : null}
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
                </View>
            ) : null}
            {controls && channel ? (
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
                        <Text style={{ color: colours.muted, fontSize: dp(18), fontVariant: ["tabular-nums"] }}>{channel.number}</Text>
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
                    {tune && tune.found ? (
                        // Auto-tune found a picture; if it's the wrong event, Next stream carries on down the list.
                        <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14), justifyContent: "flex-end" }}>
                            <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(14), flexShrink: 1 }}>
                                {`${t.autoTune}: ${tune.title} · ${tune.at + 1}/${tune.ids.length}`}
                            </Text>
                            <Button label={t.nextStream} filled start onPress={() => void model.nextStream()} />
                        </View>
                    ) : null}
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
            {vod && !timing && model.skipIntroVisible(position.at, position.length, paused) ? (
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
            {timing ? <TimingPanel offsetMs={offsetMs} row={timingRow} /> : null}
        </View>
    );
});
