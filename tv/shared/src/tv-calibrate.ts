// TV overscan calibration, matching Android's TvSafeArea / TvScreenCalibrate (docs/decisions/tv.md): default 12 dp
// sides and 16 dp top and bottom, shifted and scaled by Settings › Appearance › Calibrate screen. Pure helpers so both
// TV apps share one formula; each app persists the values on the device.

/** Default side margin on a TV before calibration, in dp. */
export const TV_SIDE_MARGIN = 12;

/** Default top and bottom margin on a TV before calibration, in dp. */
export const TV_VERTICAL_MARGIN = 16;

/** How far left/right or up/down calibration can shift, in dp. */
export const TV_OFFSET_MAX = 40;

/** Smallest size against the default margins (more padding). */
export const TV_ZOOM_MIN = 0.7;

/** Largest size against the default margins (less padding). */
export const TV_ZOOM_MAX = 1.4;

/** One step of the stretch/shrink slider (14 stops from 0.7 to 1.4, as Android's 13 steps). */
export const TV_ZOOM_STEP = 0.05;

/** How far and how large the TV safe area is. */
export interface TvCalibration {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly zoom: number;
}

export const DEFAULT_TV_CALIBRATION: TvCalibration = { offsetX: 0, offsetY: 0, zoom: 1 };

/** The padding a screen keeps after calibration; never negative. */
export interface TvMargin {
    readonly start: number;
    readonly top: number;
    readonly end: number;
    readonly bottom: number;
}

export function clampOffset(n: number): number {
    if (!Number.isFinite(n)) return 0;
    return Math.max(-TV_OFFSET_MAX, Math.min(TV_OFFSET_MAX, Math.round(n)));
}

export function clampZoom(n: number): number {
    if (!Number.isFinite(n)) return 1;
    const snapped = Math.round(n / TV_ZOOM_STEP) * TV_ZOOM_STEP;
    return Math.max(TV_ZOOM_MIN, Math.min(TV_ZOOM_MAX, Math.round(snapped * 100) / 100));
}

export function normalizeCalibration(raw: Partial<TvCalibration> | null | undefined): TvCalibration {
    return {
        offsetX: clampOffset(typeof raw?.offsetX === "number" ? raw.offsetX : 0),
        offsetY: clampOffset(typeof raw?.offsetY === "number" ? raw.offsetY : 0),
        zoom: clampZoom(typeof raw?.zoom === "number" ? raw.zoom : 1),
    };
}

/** The padding [TvSafeArea] keeps, in the same units as the margins (dp when called with dp constants). */
export function tvMargin(cal: TvCalibration): TvMargin {
    const c = normalizeCalibration(cal);
    const side = TV_SIDE_MARGIN / c.zoom;
    const vertical = TV_VERTICAL_MARGIN / c.zoom;
    return {
        start: Math.max(0, side - c.offsetX),
        top: Math.max(0, vertical - c.offsetY),
        end: Math.max(0, side + c.offsetX),
        bottom: Math.max(0, vertical + c.offsetY),
    };
}

/** Scales a dp margin to pixels (Tizen's 1920×1080 canvas uses 2 px per dp). */
export function tvMarginPx(cal: TvCalibration, pxPerDp: number): TvMargin {
    const m = tvMargin(cal);
    const s = Math.max(0, pxPerDp);
    return {
        start: Math.round(m.start * s),
        top: Math.round(m.top * s),
        end: Math.round(m.end * s),
        bottom: Math.round(m.bottom * s),
    };
}

export function stepOffset(value: number, more: boolean): number {
    return clampOffset(value + (more ? 1 : -1));
}

export function stepZoom(value: number, more: boolean): number {
    return clampZoom(value + (more ? TV_ZOOM_STEP : -TV_ZOOM_STEP));
}

/** Accent colours Settings › Appearance offers, matching Android's `Accent` enum names in the backup. */
export const ACCENTS = ["VIOLET", "BLUE", "TEAL", "GREEN", "ORANGE", "PINK", "RED"] as const;
export type Accent = (typeof ACCENTS)[number];

export function isAccent(value: unknown): value is Accent {
    return typeof value === "string" && (ACCENTS as readonly string[]).includes(value);
}

/**
 * Dark-theme action and selection colours from Android's Theme.kt, plus the Appearance swatches and TV glow.
 */
export const ACCENT_LOOK: Record<
    Accent,
    { primary: string; onPrimary: string; container: string; onContainer: string; swatch: string; glow: string }
> = {
    VIOLET: {
        primary: "#c9beff",
        onPrimary: "#2b10a0",
        container: "#4325d6",
        onContainer: "#e6deff",
        swatch: "#6d4aff",
        glow: "rgba(109, 74, 255, 0.22)",
    },
    BLUE: {
        primary: "#b0c6ff",
        onPrimary: "#002d6e",
        container: "#00449b",
        onContainer: "#d9e2ff",
        swatch: "#1b57c4",
        glow: "rgba(27, 87, 196, 0.22)",
    },
    TEAL: {
        primary: "#5fdcc3",
        onPrimary: "#00382f",
        container: "#005045",
        onContainer: "#9ff2df",
        swatch: "#006b5c",
        glow: "rgba(0, 107, 92, 0.22)",
    },
    GREEN: {
        primary: "#9cd67d",
        onPrimary: "#0b3900",
        container: "#205107",
        onContainer: "#b8f397",
        swatch: "#386a20",
        glow: "rgba(56, 106, 32, 0.22)",
    },
    ORANGE: {
        primary: "#ffb68b",
        onPrimary: "#532200",
        container: "#763300",
        onContainer: "#ffdbc8",
        swatch: "#9a4600",
        glow: "rgba(154, 70, 0, 0.22)",
    },
    PINK: {
        primary: "#ffb0cf",
        onPrimary: "#640039",
        container: "#8c0053",
        onContainer: "#ffd8e7",
        swatch: "#b0136e",
        glow: "rgba(176, 19, 110, 0.22)",
    },
    RED: {
        primary: "#ffb3b1",
        onPrimary: "#680011",
        container: "#92001c",
        onContainer: "#ffdad9",
        swatch: "#bb1a2c",
        glow: "rgba(187, 26, 44, 0.22)",
    },
};

export const DEFAULT_BG = "#121018";
export const PURE_BLACK_BG = "#000000";

export function nextAccent(current: Accent): Accent {
    const at = ACCENTS.indexOf(current);
    return ACCENTS[(at + 1) % ACCENTS.length] ?? "VIOLET";
}
