// Caption style and prefs, matching Android's CaptionStyle + SettingFields `cc_*` / `audio_language` keys
// (docs/decisions/player.md, settings.md). Synced through the account backup when present; otherwise kept on the TV.
export type CaptionEdge = "NONE" | "OUTLINE" | "DROP_SHADOW" | "RAISED" | "DEPRESSED";
export type CaptionFont = "DEFAULT" | "SANS" | "SERIF" | "MONO" | "CASUAL";

export interface CaptionStyle {
    readonly enabled: boolean;
    readonly language: string;
    readonly replay: boolean;
    readonly textScale: number;
    readonly textColor: number;
    readonly backgroundColor: number;
    readonly backgroundOpacity: number;
    readonly windowColor: number;
    readonly edge: CaptionEdge;
    readonly edgeColor: number;
    readonly font: CaptionFont;
    readonly bold: boolean;
    /** Ignore colours and fonts the stream brings. */
    readonly overrideStreamStyle: boolean;
    /** Distance from the bottom of the video, as a fraction of its height. */
    readonly bottomPadding: number;
}

export const DEFAULT_CAPTIONS: CaptionStyle = {
    enabled: false,
    language: "",
    replay: false,
    textScale: 1,
    textColor: 0xffffffff,
    backgroundColor: 0xff000000,
    backgroundOpacity: 0.6,
    windowColor: 0x00000000,
    edge: "OUTLINE",
    edgeColor: 0xff000000,
    font: "DEFAULT",
    bold: false,
    overrideStreamStyle: true,
    bottomPadding: 0.08,
};

export const CAPTION_EDGES: readonly CaptionEdge[] = ["NONE", "OUTLINE", "DROP_SHADOW", "RAISED", "DEPRESSED"];
export const CAPTION_FONTS: readonly CaptionFont[] = ["DEFAULT", "SANS", "SERIF", "MONO", "CASUAL"];

/** SettingFields keys for captions + preferred audio language. */
export const CAPTION_SETTING_KEYS = [
    "audio_language",
    "cc_enabled",
    "cc_language",
    "cc_replay",
    "cc_scale",
    "cc_text",
    "cc_background",
    "cc_background_opacity",
    "cc_window",
    "cc_edge",
    "cc_edge_color",
    "cc_font",
    "cc_bold",
    "cc_override",
    "cc_bottom",
] as const;

export type CaptionSettingKey = (typeof CAPTION_SETTING_KEYS)[number];

export interface CaptionPrefs {
    readonly captions: CaptionStyle;
    readonly audioLanguage: string;
}

export const DEFAULT_CAPTION_PREFS: CaptionPrefs = {
    captions: DEFAULT_CAPTIONS,
    audioLanguage: "",
};

function asBool(value: unknown, fallback: boolean): boolean {
    if (typeof value === "boolean") return value;
    if (value === "true") return true;
    if (value === "false") return false;
    return fallback;
}

function asNumber(value: unknown, fallback: number): number {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
        const n = Number(value);
        if (Number.isFinite(n)) return n;
    }
    return fallback;
}

/** Keeps ARGB as an unsigned 32-bit value (0xffffffff stays 4294967295, not -1). */
function asArgb(value: unknown, fallback: number): number {
    return asNumber(value, fallback) >>> 0;
}

function asString(value: unknown, fallback: string): string {
    return typeof value === "string" ? value : fallback;
}

function asEdge(value: unknown, fallback: CaptionEdge): CaptionEdge {
    return typeof value === "string" && (CAPTION_EDGES as readonly string[]).includes(value) ? (value as CaptionEdge) : fallback;
}

function asFont(value: unknown, fallback: CaptionFont): CaptionFont {
    return typeof value === "string" && (CAPTION_FONTS as readonly string[]).includes(value) ? (value as CaptionFont) : fallback;
}

/** Reads caption prefs from a backup `settings` map (or a flat local store). Missing keys keep defaults. */
export function parseCaptionPrefs(settings: Record<string, unknown> | null | undefined): CaptionPrefs {
    const s = settings ?? {};
    const base = DEFAULT_CAPTIONS;
    return {
        audioLanguage: asString(s.audio_language, ""),
        captions: {
            enabled: asBool(s.cc_enabled, base.enabled),
            language: asString(s.cc_language, base.language),
            replay: asBool(s.cc_replay, base.replay),
            textScale: asNumber(s.cc_scale, base.textScale),
            textColor: asArgb(s.cc_text, base.textColor),
            backgroundColor: asArgb(s.cc_background, base.backgroundColor),
            backgroundOpacity: asNumber(s.cc_background_opacity, base.backgroundOpacity),
            windowColor: asArgb(s.cc_window, base.windowColor),
            edge: asEdge(s.cc_edge, base.edge),
            edgeColor: asArgb(s.cc_edge_color, base.edgeColor),
            font: asFont(s.cc_font, base.font),
            bold: asBool(s.cc_bold, base.bold),
            overrideStreamStyle: asBool(s.cc_override, base.overrideStreamStyle),
            bottomPadding: asNumber(s.cc_bottom, base.bottomPadding),
        },
    };
}

/** Flat map for writing back into local settings / backup-shaped JSON. */
export function captionPrefsToSettings(prefs: CaptionPrefs): Record<CaptionSettingKey, string | number | boolean> {
    const c = prefs.captions;
    return {
        audio_language: prefs.audioLanguage,
        cc_enabled: c.enabled,
        cc_language: c.language,
        cc_replay: c.replay,
        cc_scale: c.textScale,
        cc_text: c.textColor,
        cc_background: c.backgroundColor,
        cc_background_opacity: c.backgroundOpacity,
        cc_window: c.windowColor,
        cc_edge: c.edge,
        cc_edge_color: c.edgeColor,
        cc_font: c.font,
        cc_bold: c.bold,
        cc_override: c.overrideStreamStyle,
        cc_bottom: c.bottomPadding,
    };
}

/** Keeps enabled / language / replay; restores the look to Android's CaptionStyle defaults. */
export function resetCaptionStyle(style: CaptionStyle): CaptionStyle {
    return {
        ...DEFAULT_CAPTIONS,
        enabled: style.enabled,
        language: style.language,
        replay: style.replay,
    };
}

export function withOpacity(color: number, opacity: number): number {
    const alpha = Math.round(Math.max(0, Math.min(1, opacity)) * 255);
    return (color & 0x00ffffff) | (alpha << 24);
}

export function argbCss(color: number): string {
    const a = ((color >>> 24) & 0xff) / 255;
    const r = (color >>> 16) & 0xff;
    const g = (color >>> 8) & 0xff;
    const b = color & 0xff;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function fontFamilyCss(font: CaptionFont): string {
    switch (font) {
        case "SANS":
            return "sans-serif";
        case "SERIF":
            return "serif";
        case "MONO":
            return "monospace";
        case "CASUAL":
            return "Comic Sans MS, cursive";
        default:
            return "system-ui, sans-serif";
    }
}

export function edgeCss(edge: CaptionEdge, edgeColor: number): string {
    const c = argbCss(edgeColor | 0xff000000);
    switch (edge) {
        case "NONE":
            return "none";
        case "OUTLINE":
            return `-1px -1px 0 ${c}, 1px -1px 0 ${c}, -1px 1px 0 ${c}, 1px 1px 0 ${c}`;
        case "DROP_SHADOW":
            return `2px 2px 4px ${c}`;
        case "RAISED":
            return `-1px -1px 0 ${c}, 1px 1px 0 rgba(0,0,0,0.6)`;
        case "DEPRESSED":
            return `1px 1px 0 ${c}, -1px -1px 0 rgba(255,255,255,0.35)`;
        default:
            return "none";
    }
}

/** CSS properties for an app-drawn caption overlay (Tizen / Vega when the player paints cues in HTML/RN). */
export function captionOverlayStyle(style: CaptionStyle): Record<string, string> {
    return {
        color: argbCss(style.textColor),
        backgroundColor: argbCss(withOpacity(style.backgroundColor, style.backgroundOpacity)),
        fontFamily: fontFamilyCss(style.font),
        fontWeight: style.bold ? "700" : "400",
        fontSize: `${Math.round(100 * style.textScale)}%`,
        textShadow: edgeCss(style.edge, style.edgeColor),
        bottom: `${Math.round(style.bottomPadding * 100)}%`,
        padding: "0.15em 0.4em",
    };
}

/** Cycles a discrete caption choice (edge / font) forward. */
export function nextChoice<T>(list: readonly T[], current: T): T {
    const i = list.indexOf(current);
    return list[(i + 1) % list.length]!;
}
