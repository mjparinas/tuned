// What the player shows over the picture without the controls (docs/decisions/vega.md#motion): the compact banner on
// every channel change, as Android's ChannelZap does (logo, number, name, what's on now with how far through it is, and
// next), fading in at once and out about 1.5 s after the picture arrives (8 s at most); and the next-episode countdown
// when an episode ends with auto-play on. Both fade on the native driver.
import * as React from "react";
import { Animated, Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import type { Channel } from "../core/models";
import { Button, ChannelLogo, NowBar } from "./parts";
import { locale, t } from "./strings";
import { colours, SAFE, useDp } from "./theme";

/** After the picture arrives, how long the banner stays. */
export const ZAP_AFTER_PICTURE_MS = 1500;
/** The longest the banner stays when the picture is slow to come (or never does). */
export const ZAP_MAX_MS = 8000;
const FADE_MS = 160;

export interface GuideLine {
    title: string;
    start: number;
    end: number;
}

export const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });

/** The programme on at `now` and the one after it; with nothing on now, the first two the guide has. */
export function onNow(guide: readonly GuideLine[], now: number): { now: GuideLine | null; next: GuideLine | null } {
    const at = guide.findIndex((p) => p.start <= now && p.end > now);
    if (at < 0) return { now: guide[0] ?? null, next: guide[1] ?? null };
    return { now: guide[at] ?? null, next: guide[at + 1] ?? null };
}

/** How far through `p` is at `now`, 0 to 1, or null when it isn't on. */
export function shareOf(p: GuideLine | null, now: number): number | null {
    if (!p || p.start > now || p.end <= now || p.end <= p.start) return null;
    return (now - p.start) / (p.end - p.start);
}

/** Fades its children in while `shown` and out after; nothing is drawn or read aloud once it has faded out. */
export function Fade({ shown, children }: { shown: boolean; children: React.ReactNode }) {
    const opacity = React.useRef(new Animated.Value(shown ? 1 : 0)).current;
    const [drawn, setDrawn] = React.useState(shown);
    React.useEffect(() => {
        if (shown) setDrawn(true);
        const run = Animated.timing(opacity, { toValue: shown ? 1 : 0, duration: FADE_MS, useNativeDriver: true });
        run.start(({ finished }) => {
            if (finished && !shown) setDrawn(false);
        });
        return () => run.stop();
    }, [shown, opacity]);
    if (!drawn) return null;
    return (
        <Animated.View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity }}>
            {children}
        </Animated.View>
    );
}

/** The compact banner on a channel change. */
export function ZapBanner({
    channel,
    guide,
    now,
    showNumber,
}: {
    channel: Channel;
    guide: readonly GuideLine[];
    now: number;
    showNumber: boolean;
}) {
    const dp = useDp();
    const on = onNow(guide, now);
    const share = shareOf(on.now, now);
    const label = [
        showNumber ? String(channel.number) : null,
        channel.name,
        on.now ? `${t.now} ${on.now.title}` : null,
        on.next ? `${t.next} ${on.next.title}` : null,
    ]
        .filter(Boolean)
        .join(", ");
    return (
        <View
            accessibilityLiveRegion="polite"
            accessibilityLabel={label}
            style={{
                position: "absolute",
                left: dp(SAFE.side + 24),
                bottom: dp(SAFE.top + 24),
                width: dp(520),
                flexDirection: "row",
                alignItems: "center",
                gap: dp(14),
                padding: dp(14),
                borderRadius: dp(16),
                backgroundColor: colours.scrim,
            }}
        >
            <ChannelLogo name={channel.name} logo={channel.logo} width={dp(84)} height={dp(48)} />
            <View style={{ flex: 1, gap: dp(4) }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: dp(10) }}>
                    {showNumber ? (
                        <Text style={{ color: colours.muted, fontSize: dp(16), fontVariant: ["tabular-nums"] }}>{channel.number}</Text>
                    ) : null}
                    <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(19), fontWeight: "600", flexShrink: 1 }}>
                        {channel.name}
                    </Text>
                </View>
                {on.now ? (
                    <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(14) }}>
                        {`${t.now} · ${on.now.title}`}
                    </Text>
                ) : null}
                {share !== null ? <NowBar share={share} /> : null}
                {on.next ? (
                    <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(13) }}>
                        {`${t.next} · ${clock(on.next.start)} ${on.next.title}`}
                    </Text>
                ) : null}
            </View>
        </View>
    );
}

/** When to show the zap banner: on every channel change, until the picture has been up a moment (8 s at most). */
export function useZapBanner(channelId: string | null, playing: boolean, initial: boolean): boolean {
    const [shown, setShown] = React.useState(initial);
    const maxTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const afterTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const first = React.useRef(true);
    React.useEffect(() => {
        if (first.current && initial) {
            first.current = false;
            return;
        }
        first.current = false;
        if (!channelId) return setShown(false);
        setShown(true);
        if (afterTimer.current) clearTimeout(afterTimer.current);
        afterTimer.current = null;
        if (maxTimer.current) clearTimeout(maxTimer.current);
        maxTimer.current = setTimeout(() => setShown(false), ZAP_MAX_MS);
    }, [channelId, initial]);
    React.useEffect(() => {
        if (!shown || !playing || initial || afterTimer.current) return;
        afterTimer.current = setTimeout(() => {
            afterTimer.current = null;
            setShown(false);
        }, ZAP_AFTER_PICTURE_MS);
    }, [shown, playing, initial]);
    React.useEffect(
        () => () => {
            if (maxTimer.current) clearTimeout(maxTimer.current);
            if (afterTimer.current) clearTimeout(afterTimer.current);
        },
        [],
    );
    return shown;
}

/** The next-episode countdown: "Next episode in 8", the episode's name, Play now (where the remote starts) and Cancel. */
export function UpNext({ model, state, now }: { model: AppModel; state: State; now?: number }) {
    const dp = useDp();
    const [tick, setTick] = React.useState(() => now ?? Date.now());
    React.useEffect(() => {
        if (now !== undefined) return;
        const timer = setInterval(() => setTick(Date.now()), 250);
        return () => clearInterval(timer);
    }, [now]);
    const up = state.upNext;
    if (!up) return null;
    const seconds = Math.max(0, Math.ceil((up.startsAt - tick) / 1000));
    return (
        <View
            style={{
                position: "absolute",
                right: dp(SAFE.side + 24),
                bottom: dp(SAFE.top + 24),
                width: dp(420),
                gap: dp(10),
                padding: dp(18),
                borderRadius: dp(16),
                backgroundColor: colours.scrim,
            }}
        >
            <Text accessibilityLiveRegion="polite" style={{ color: colours.muted, fontSize: dp(15), fontVariant: ["tabular-nums"] }}>
                {t.nextEpisodeIn(seconds)}
            </Text>
            <Text numberOfLines={2} style={{ color: colours.text, fontSize: dp(19), fontWeight: "600" }}>
                {up.title}
            </Text>
            <View style={{ flexDirection: "row", gap: dp(12), marginTop: dp(4) }}>
                <Button label={t.playNow} filled start onPress={() => void model.playUpNextNow()} />
                <Button label={t.cancel} onPress={() => void model.cancelUpNext()} />
            </View>
        </View>
    );
}
