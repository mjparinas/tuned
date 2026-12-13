// The pieces every screen shares: the focusable button and row with the accent outline (docs/decisions/tv.md), the
// brand in the upper left, the screen frame inside the overscan margin with its glow filling the whole screen, the
// spinner with its line, the progress bar, and a code that never wraps (AGENTS.md: OneLineCode). Motion is short and
// runs on the native driver (docs/decisions/vega.md#motion): a focused poster grows a little as its outline fades in,
// pictures fade in once they load, and lists still loading show grey shapes where their rows will be.
import * as React from "react";
import {
    AccessibilityInfo,
    ActivityIndicator,
    Animated,
    Easing,
    Image,
    Pressable,
    StyleSheet,
    Text,
    View,
    type ImageProps,
    type PressableProps,
    type StyleProp,
    type ViewStyle,
} from "react-native";
import MARK from "../../assets/brand.png";
import { useAppearance, useColours, useDp } from "./theme";

export function Screen({ children, glow = true, backdrop }: { children: React.ReactNode; glow?: boolean; backdrop?: string | null }) {
    const dp = useDp();
    const { colours, margin } = useAppearance();
    // Backdrop and glow sit on a full-bleed layer (Android bleedIntoTvMargin); content keeps the calibrated margin.
    const glowStyle = {
        experimental_backgroundImage: `radial-gradient(circle at 12% 0%, ${colours.glow} 0%, transparent 55%)`,
        backgroundImage: `radial-gradient(circle at 12% 0%, ${colours.glow} 0%, transparent 55%)`,
    } as unknown as ViewStyle;
    const scrimStyle = {
        experimental_backgroundImage: `linear-gradient(90deg, ${colours.bg} 30%, rgba(18, 16, 24, 0.82) 60%, rgba(18, 16, 24, 0.55) 100%)`,
        backgroundImage: `linear-gradient(90deg, ${colours.bg} 30%, rgba(18, 16, 24, 0.82) 60%, rgba(18, 16, 24, 0.55) 100%)`,
    } as unknown as ViewStyle;
    return (
        <View style={[styles.fill, { backgroundColor: colours.bg }]}>
            {backdrop ? (
                <>
                    <Image source={{ uri: backdrop }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
                    <View pointerEvents="none" style={[StyleSheet.absoluteFill, scrimStyle]} />
                </>
            ) : null}
            {glow && !backdrop ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, glowStyle]} /> : null}
            <View
                style={[
                    styles.fill,
                    {
                        paddingLeft: dp(margin.start + 24),
                        paddingRight: dp(margin.end + 24),
                        paddingTop: dp(margin.top + 12),
                        paddingBottom: dp(margin.bottom + 12),
                    },
                ]}
            >
                {children}
            </View>
        </View>
    );
}

export function Brand() {
    const dp = useDp();
    const colours = useColours();
    return (
        <View style={[styles.row, { gap: dp(10) }]} accessibilityRole="header" accessibilityLabel="Tuned">
            <Image source={MARK} style={{ width: dp(28), height: dp(28), borderRadius: dp(7) }} />
            <Text style={{ color: colours.text, fontSize: dp(18), fontWeight: "600" }}>Tuned</Text>
        </View>
    );
}

/** How long focus takes to move: short enough that a held key never waits on it. */
export const FOCUS_MS = 110;
/** How much a focused poster or card grows. */
export const FOCUS_SCALE = 1.04;

/** 0 to 1 as `on` turns on, eased over FOCUS_MS on the native driver (snaps when the stick asks for reduced motion). */
export function useFocusMotion(on: boolean): Animated.Value {
    const value = React.useRef(new Animated.Value(on ? 1 : 0)).current;
    const [reduce, setReduce] = React.useState(false);
    React.useEffect(() => {
        let alive = true;
        void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
            if (alive) setReduce(v);
        });
        const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
        return () => {
            alive = false;
            sub.remove();
        };
    }, []);
    React.useEffect(() => {
        const run = Animated.timing(value, {
            toValue: on ? 1 : 0,
            duration: reduce ? 0 : FOCUS_MS,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
        });
        run.start();
        return () => run.stop();
    }, [on, value, reduce]);
    return value;
}

type FocusableProps = Omit<PressableProps, "style" | "children"> & {
    style?: StyleProp<ViewStyle>;
    focusedStyle?: StyleProp<ViewStyle>;
    children: (focused: boolean) => React.ReactNode;
    /** The remote starts here (TvFocus on Android). */
    start?: boolean;
    /** Shown focused without a remote, for the preview's screenshots. */
    showFocused?: boolean;
    /**
     * "scale": a poster or card grows a little as its outline fades in. "fade": the outline fades in without growing,
     * for a long row that would spill past its list. Without it, the outline switches at once (buttons, chips).
     */
    motion?: "scale" | "fade";
    /** The outline's corner, when `motion` draws it (12 dp otherwise). */
    radius?: number;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const Focusable = React.forwardRef<View, FocusableProps>(function Focusable(
    { style, focusedStyle, children, start, showFocused, onFocus, onBlur, motion, radius, ...rest },
    ref,
) {
    const dp = useDp();
    const colours = useColours();
    const [focused, setFocused] = React.useState(false);
    const on = focused || !!showFocused;
    const grow = useFocusMotion(on);
    const handlers = {
        onFocus: (e: Parameters<NonNullable<PressableProps["onFocus"]>>[0]) => {
            setFocused(true);
            onFocus?.(e);
        },
        onBlur: (e: Parameters<NonNullable<PressableProps["onBlur"]>>[0]) => {
            setFocused(false);
            onBlur?.(e);
        },
    };
    if (motion) {
        const corner = radius ?? dp(12);
        return (
            <AnimatedPressable
                ref={ref as React.Ref<React.ComponentRef<typeof Pressable>>}
                focusable
                hasTVPreferredFocus={start}
                {...handlers}
                style={[
                    { borderRadius: corner },
                    style,
                    on ? focusedStyle : null,
                    motion === "scale"
                        ? { transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [1, FOCUS_SCALE] }) }] }
                        : null,
                ]}
                {...rest}
            >
                {children(on)}
                <Animated.View
                    pointerEvents="none"
                    style={[
                        StyleSheet.absoluteFill,
                        { borderRadius: corner, borderWidth: dp(2), borderColor: colours.focus, opacity: grow },
                    ]}
                />
            </AnimatedPressable>
        );
    }
    return (
        <Pressable
            ref={ref}
            focusable
            hasTVPreferredFocus={start}
            {...handlers}
            style={[
                { borderRadius: dp(12), borderWidth: dp(2), borderColor: "transparent" },
                style,
                on ? [{ borderColor: colours.focus, backgroundColor: colours.card2 }, focusedStyle] : null,
            ]}
            {...rest}
        >
            {children(on)}
        </Pressable>
    );
});

/** A picture that fades in once it has loaded, rather than popping in over its grey card. */
export function FadeImage({ onLoad, style, ...rest }: ImageProps) {
    const shown = React.useRef(new Animated.Value(0)).current;
    return (
        <Animated.Image
            {...rest}
            style={[style, { opacity: shown }]}
            onLoad={(e) => {
                Animated.timing(shown, { toValue: 1, duration: 180, useNativeDriver: true }).start();
                onLoad?.(e);
            }}
        />
    );
}

/** A channel's logo, or the first three letters of its name on the same card when it has none. */
export function ChannelLogo({ name, logo, width, height }: { name: string; logo?: string | null; width: number; height: number }) {
    const dp = useDp();
    const colours = useColours();
    const [broken, setBroken] = React.useState(false);
    return (
        <View
            style={{
                width,
                height,
                borderRadius: dp(6),
                backgroundColor: colours.card2,
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
            }}
        >
            {logo && !broken ? (
                <FadeImage
                    source={{ uri: logo }}
                    resizeMode="contain"
                    style={{ width: width - dp(4), height: height - dp(4) }}
                    onError={() => setBroken(true)}
                />
            ) : (
                <Text style={{ color: colours.muted, fontSize: Math.max(dp(12), height * 0.36), fontWeight: "600" }}>
                    {name.slice(0, 3).toUpperCase()}
                </Text>
            )}
        </View>
    );
}

/** A full, round button, as on Android: filled for the likely choice, outlined for the rest. */
export function Button({
    label,
    onPress,
    filled,
    start,
    busy,
    disabled,
    showFocused,
}: {
    label: string;
    onPress: () => void;
    filled?: boolean;
    start?: boolean;
    busy?: boolean;
    /** Greyed out and not pressable (Android's usable(false) on Audio / CC with no choice). */
    disabled?: boolean;
    showFocused?: boolean;
}) {
    const dp = useDp();
    const colours = useColours();
    const off = !!disabled || !!busy;
    return (
        <Focusable
            start={start}
            showFocused={showFocused}
            onPress={off ? undefined : onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ busy: !!busy, disabled: !!disabled }}
            style={{
                minHeight: dp(44),
                paddingHorizontal: dp(22),
                borderRadius: dp(22),
                justifyContent: "center",
                alignItems: "center",
                flexDirection: "row",
                gap: dp(10),
                backgroundColor: filled ? colours.primary : colours.card2,
                opacity: disabled ? 0.45 : 1,
            }}
            focusedStyle={{ backgroundColor: filled ? colours.primary : colours.line }}
        >
            {() => (
                <>
                    {busy ? <ActivityIndicator size="small" color={filled ? colours.onPrimary : colours.primary} /> : null}
                    <Text
                        style={{
                            color: disabled ? colours.muted : filled ? colours.onPrimary : colours.text,
                            fontSize: dp(15),
                            fontWeight: "600",
                        }}
                    >
                        {label}
                    </Text>
                </>
            )}
        </Focusable>
    );
}

export function Spinner({ line }: { line?: string }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <View style={[styles.row, { gap: dp(12) }]} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colours.primary} />
            {line ? <Text style={{ color: colours.muted, fontSize: dp(14) }}>{line}</Text> : null}
        </View>
    );
}

/** A bar for a known share (0 to 1), or a short moving stripe when it isn't known. */
export function ProgressBar({ share }: { share: number | null }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <View
            style={{ height: dp(6), borderRadius: dp(3), backgroundColor: colours.card2, overflow: "hidden" }}
            accessibilityRole="progressbar"
        >
            <View
                style={{
                    height: "100%",
                    width: share === null ? "18%" : `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`,
                    backgroundColor: colours.primary,
                    borderRadius: dp(3),
                }}
            />
        </View>
    );
}

/** A thin bar for how far through the programme on now is, under its name. */
export function NowBar({ share, width }: { share: number; width?: number }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <View
            style={{ height: dp(3), width, borderRadius: dp(2), backgroundColor: colours.line, overflow: "hidden" }}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
        >
            <View
                style={{
                    height: "100%",
                    width: `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`,
                    backgroundColor: colours.primary,
                }}
            />
        </View>
    );
}

/** The grey shapes' slow pulse, one loop for every shape on screen. */
function usePulse(): Animated.Value {
    const pulse = React.useRef(new Animated.Value(0.55)).current;
    React.useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
                Animated.timing(pulse, { toValue: 0.55, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [pulse]);
    return pulse;
}

/**
 * Grey shapes where a list's rows or a grid's posters will be, with the line saying what is loading above them, so a
 * screen keeps its shape while it fills (rows: guide and episode lists; posters: a filmography or a grid).
 */
export function Skeleton({ kind, line, count }: { kind: "rows" | "posters"; line?: string; count?: number }) {
    const dp = useDp();
    const colours = useColours();
    const pulse = usePulse();
    const n = count ?? (kind === "rows" ? 5 : 6);
    const block = { backgroundColor: colours.card2, borderRadius: dp(8) };
    return (
        <View style={{ gap: dp(12) }} accessibilityLiveRegion="polite" accessibilityLabel={line} accessibilityRole="progressbar">
            {line ? <Text style={{ color: colours.muted, fontSize: dp(14) }}>{line}</Text> : null}
            <Animated.View
                style={[{ opacity: pulse }, kind === "rows" ? { gap: dp(8) } : { flexDirection: "row", flexWrap: "wrap", gap: dp(12) }]}
                importantForAccessibility="no-hide-descendants"
            >
                {Array.from({ length: n }, (_, i) =>
                    kind === "rows" ? (
                        <View
                            key={i}
                            style={[block, { height: dp(56), flexDirection: "row", alignItems: "center", gap: dp(14), padding: dp(12) }]}
                        >
                            <View style={{ width: dp(56), height: dp(32), borderRadius: dp(6), backgroundColor: colours.line }} />
                            <View style={{ flex: 1, gap: dp(8) }}>
                                <View
                                    style={{
                                        width: `${70 - (i % 3) * 15}%`,
                                        height: dp(10),
                                        borderRadius: dp(5),
                                        backgroundColor: colours.line,
                                    }}
                                />
                                <View
                                    style={{
                                        width: `${45 - (i % 2) * 10}%`,
                                        height: dp(8),
                                        borderRadius: dp(4),
                                        backgroundColor: colours.line,
                                    }}
                                />
                            </View>
                        </View>
                    ) : (
                        <View key={i} style={{ gap: dp(6) }}>
                            <View style={[block, { width: dp(110), height: dp(165), borderRadius: dp(10) }]} />
                            <View
                                style={{ width: dp(80 - (i % 3) * 12), height: dp(9), borderRadius: dp(5), backgroundColor: colours.card2 }}
                            />
                        </View>
                    ),
                )}
            </Animated.View>
        </View>
    );
}

/** A code to type elsewhere: one line, never wrapped; it shrinks to fit instead (Melvin, 2026-11-20). */
export function OneLineCode({ code, size }: { code: string; size: number }) {
    const colours = useColours();
    return (
        <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ color: colours.text, fontSize: size, fontWeight: "700", letterSpacing: size * 0.08, fontVariant: ["tabular-nums"] }}
        >
            {code}
        </Text>
    );
}

export const styles = StyleSheet.create({
    fill: { flex: 1 },
    row: { flexDirection: "row", alignItems: "center" },
});
