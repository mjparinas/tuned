// Tuned's dark TV look (docs/decisions/branding.md): the app's Material 3 dark colours, the accent outline on whatever
// the remote is on, and the overscan margin (12 dp sides, 16 dp top and bottom; docs/decisions/tv.md). Sizes are in
// Android TV's 960 × 540 dp and scaled to the screen, so the stick and the preview look the same. Accent and pure black
// come from Settings › Appearance; calibrate shifts and scales the safe margin per device.
import * as React from "react";
import { useWindowDimensions } from "react-native";
import {
    ACCENT_LOOK,
    DEFAULT_BG,
    DEFAULT_TV_CALIBRATION,
    PURE_BLACK_BG,
    normalizeCalibration,
    tvMargin,
    type Accent,
    type TvCalibration,
    type TvMargin,
} from "@tuned/shared/tv-calibrate";

export type Colours = {
    bg: string;
    glow: string;
    card: string;
    card2: string;
    line: string;
    text: string;
    muted: string;
    primary: string;
    onPrimary: string;
    primarySoft: string;
    onPrimarySoft: string;
    violet: string;
    teal: string;
    danger: string;
    focus: string;
    scrim: string;
};

const BASE: Omit<Colours, "bg" | "glow" | "primary" | "onPrimary" | "focus" | "violet"> = {
    card: "#1e1c25",
    card2: "#29262f",
    line: "#34313a",
    text: "#e6e1ea",
    muted: "#cac4d0",
    primarySoft: "#4325d6",
    onPrimarySoft: "#e6deff",
    teal: "#5fdcc3",
    danger: "#ffb4ab",
    scrim: "rgba(14, 11, 26, 0.78)",
};

/** Default violet look before Settings have loaded. */
export const colours: Colours = {
    ...BASE,
    bg: DEFAULT_BG,
    glow: ACCENT_LOOK.VIOLET.glow,
    primary: ACCENT_LOOK.VIOLET.primary,
    onPrimary: ACCENT_LOOK.VIOLET.onPrimary,
    violet: ACCENT_LOOK.VIOLET.swatch,
    focus: ACCENT_LOOK.VIOLET.primary,
};

export function coloursFor(accent: Accent, pureBlack: boolean): Colours {
    const look = ACCENT_LOOK[accent] ?? ACCENT_LOOK.VIOLET;
    return {
        ...BASE,
        bg: pureBlack ? PURE_BLACK_BG : DEFAULT_BG,
        glow: look.glow,
        primary: look.primary,
        onPrimary: look.onPrimary,
        violet: look.swatch,
        focus: look.primary,
        primarySoft: look.swatch,
        onPrimarySoft: look.primary,
    };
}

/** dp to the screen's units: 1 dp is 1/960 of the width. */
export function useDp(): (dp: number) => number {
    const { width } = useWindowDimensions();
    const scale = (width || 960) / 960;
    return (dp: number) => Math.round(dp * scale * 100) / 100;
}

/** Default overscan margin before calibration (player overlays keep this; screens use Appearance). */
export const SAFE = { side: 12, top: 16 } as const;

export type Appearance = {
    colours: Colours;
    margin: TvMargin;
    calibration: TvCalibration;
};

const DEFAULT_APPEARANCE: Appearance = {
    colours,
    margin: tvMargin(DEFAULT_TV_CALIBRATION),
    calibration: DEFAULT_TV_CALIBRATION,
};

const AppearanceContext = React.createContext<Appearance>(DEFAULT_APPEARANCE);

export function AppearanceProvider({
    accent,
    pureBlack,
    calibration,
    children,
}: {
    accent: Accent;
    pureBlack: boolean;
    calibration: TvCalibration;
    children: React.ReactNode;
}) {
    const value = React.useMemo<Appearance>(() => {
        const cal = normalizeCalibration(calibration);
        return { colours: coloursFor(accent, pureBlack), margin: tvMargin(cal), calibration: cal };
    }, [accent, pureBlack, calibration.offsetX, calibration.offsetY, calibration.zoom]);
    return React.createElement(AppearanceContext.Provider, { value }, children);
}

export function useAppearance(): Appearance {
    return React.useContext(AppearanceContext);
}

/** Live colours from Appearance (falls back to the violet default). */
export function useColours(): Colours {
    return useAppearance().colours;
}
