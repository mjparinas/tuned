// What captions look like on the stick (docs/decisions/vega.md#captions): the line Tuned draws over the video in
// Settings › Captions' style, the preview beside those settings, and the subtitle timing panel in the player. The
// stick's own caption renderer is never used, so the style applies to every line the player hands over.
import { argbCss, withOpacity, type CaptionFont, type CaptionStyle } from "@tuned/shared/captions";
import { timingLabel } from "@tuned/shared/subtitleOffset";
import * as React from "react";
import { Text, View, type TextStyle } from "react-native";
import { locale, t } from "./strings";
import { colours, SAFE, useDp } from "./theme";

/** React Native has one text shadow, so Outline is a soft halo rather than Android's four-sided stroke. */
const FONTS: Record<CaptionFont, string | undefined> = {
    DEFAULT: undefined,
    SANS: "sans-serif",
    SERIF: "serif",
    MONO: "monospace",
    CASUAL: "casual",
};

export function captionTextStyle(style: CaptionStyle, size: number): TextStyle {
    const fontSize = Math.round(size * style.textScale);
    const unit = fontSize / 24;
    const edge = argbCss((style.edgeColor | 0xff000000) >>> 0);
    const shadow: TextStyle =
        style.edge === "OUTLINE"
            ? { textShadowColor: edge, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 3 * unit }
            : style.edge === "DROP_SHADOW"
              ? { textShadowColor: edge, textShadowOffset: { width: 2 * unit, height: 2 * unit }, textShadowRadius: 4 * unit }
              : style.edge === "RAISED"
                ? { textShadowColor: edge, textShadowOffset: { width: -unit, height: -unit }, textShadowRadius: unit }
                : style.edge === "DEPRESSED"
                  ? { textShadowColor: edge, textShadowOffset: { width: unit, height: unit }, textShadowRadius: unit }
                  : {};
    return {
        color: argbCss(style.textColor),
        backgroundColor: argbCss(withOpacity(style.backgroundColor, style.backgroundOpacity)),
        fontFamily: FONTS[style.font],
        fontWeight: style.bold ? "700" : "400",
        fontSize,
        lineHeight: Math.round(fontSize * 1.3),
        paddingHorizontal: Math.round(fontSize * 0.4),
        textAlign: "center",
        ...shadow,
    };
}

/** The caption line over the video, `bottomPadding` of the height up from the bottom. */
export function CaptionLine({ style, text, size }: { style: CaptionStyle; text: string; size: number }) {
    const dp = useDp();
    if (!text) return null;
    return (
        <View
            pointerEvents="none"
            style={{
                position: "absolute",
                left: dp(SAFE.side + 48),
                right: dp(SAFE.side + 48),
                bottom: `${Math.round(style.bottomPadding * 100)}%`,
                alignItems: "center",
            }}
        >
            <Text accessibilityLiveRegion="polite" style={captionTextStyle(style, size)}>
                {text}
            </Text>
        </View>
    );
}

/** Settings › Captions' live preview: a dark frame standing in for the video, with a line in the chosen style. */
export function CaptionPreview({ style }: { style: CaptionStyle }) {
    const dp = useDp();
    return (
        <View
            accessibilityLabel={t.captionSample}
            style={{ height: dp(120), borderRadius: dp(14), overflow: "hidden", backgroundColor: "#2b3440", justifyContent: "flex-end" }}
        >
            <View
                style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: "#3a5b7a",
                    opacity: 0.45,
                }}
            />
            <CaptionLine style={style} text={t.captionSample} size={dp(16)} />
        </View>
    );
}

/** The language's own name where the stick's `Intl` knows it ("Français"), else its code. */
export function languageName(code: string): string {
    if (!code) return t.languageAny;
    try {
        const names = new (
            Intl as unknown as { DisplayNames: new (l: string[], o: object) => { of(c: string): string | undefined } }
        ).DisplayNames([locale()], { type: "language" });
        const name = names.of(code);
        if (name && name !== code) return name.charAt(0).toLocaleUpperCase(locale()) + name.slice(1);
    } catch {
        // Hermes builds without Intl.DisplayNames: the code it is.
    }
    return code.toUpperCase();
}

/** Summary for a synced priority list (`en,fr` → "English, Français"), or Stream default when empty. */
export function languagePriorityName(stored: string): string {
    const codes = stored.split(",").map((c) => c.trim());
    if (!codes.length || (codes.length === 1 && !codes[0])) return languageName("");
    return codes.map((c) => languageName(c)).join(", ");
}

export function timingWords(offsetMs: number): string {
    return timingLabel(offsetMs, { inSync: t.timingInSync, earlier: t.timingEarlier, later: t.timingLater });
}

export type TimingRow = 0 | 1 | 2;

/**
 * The subtitle timing panel: up and down pick a row, left and right move the captions by its step, OK on Back in sync
 * resets. The player's key handler drives it, so it never fights the stick's focus for the remote.
 */
export function TimingPanel({ offsetMs, row }: { offsetMs: number; row: TimingRow }) {
    const dp = useDp();
    const rows = [t.timingSmall, t.timingBig, t.timingReset];
    return (
        <View
            accessibilityRole="adjustable"
            accessibilityLabel={`${t.subtitleTiming}: ${timingWords(offsetMs)}`}
            style={{
                position: "absolute",
                top: dp(SAFE.top + 24),
                right: dp(SAFE.side + 24),
                width: dp(340),
                borderRadius: dp(20),
                padding: dp(20),
                gap: dp(10),
                backgroundColor: colours.scrim,
            }}
        >
            <Text style={{ color: colours.text, fontSize: dp(18), fontWeight: "600" }}>{t.subtitleTiming}</Text>
            <Text style={{ color: colours.primary, fontSize: dp(24), fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {timingWords(offsetMs)}
            </Text>
            {rows.map((label, i) => (
                <View
                    key={label}
                    style={{
                        minHeight: dp(44),
                        borderRadius: dp(12),
                        borderWidth: dp(2),
                        borderColor: i === row ? colours.focus : "transparent",
                        backgroundColor: i === row ? colours.card2 : colours.card,
                        paddingHorizontal: dp(14),
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                    }}
                >
                    {i < 2 ? <Text style={{ color: colours.muted, fontSize: dp(18) }}>‹</Text> : null}
                    <Text style={{ color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{label}</Text>
                    {i < 2 ? <Text style={{ color: colours.muted, fontSize: dp(18) }}>›</Text> : null}
                </View>
            ))}
            <Text style={{ color: colours.muted, fontSize: dp(13), lineHeight: dp(19) }}>{t.timingHint}</Text>
        </View>
    );
}
