// Settings › Appearance on the Samsung TV: accent, pure black, and overscan calibration applied as CSS variables so
// every screen keeps the calibrated margin while backdrops still fill the canvas (docs/decisions/tv.md).
import {
    ACCENT_LOOK,
    DEFAULT_BG,
    DEFAULT_TV_CALIBRATION,
    PURE_BLACK_BG,
    normalizeCalibration,
    tvMarginPx,
    type Accent,
    type TvCalibration,
} from "@tuned/shared/tv-calibrate";

const PX_PER_DP = 2; // 1920×1080 canvas vs Android TV's 960×540 dp.

export function applyAppearance(options: { accent: Accent; pureBlack: boolean; calibration: TvCalibration }): void {
    const root = document.documentElement;
    const look = ACCENT_LOOK[options.accent] ?? ACCENT_LOOK.VIOLET;
    const cal = normalizeCalibration(options.calibration);
    const margin = tvMarginPx(cal, PX_PER_DP);
    root.style.setProperty("--ink", options.pureBlack ? PURE_BLACK_BG : DEFAULT_BG);
    root.style.setProperty("--ring", look.primary);
    root.style.setProperty("--violet", look.swatch);
    root.style.setProperty("--violet-soft", look.primary);
    root.style.setProperty("--on-primary", look.onPrimary);
    root.style.setProperty("--primary-container", look.container);
    root.style.setProperty("--on-primary-container", look.onContainer);
    root.style.setProperty("--accent-glow", look.glow);
    root.style.setProperty("--safe-top", `${margin.top}px`);
    root.style.setProperty("--safe-right", `${margin.end}px`);
    root.style.setProperty("--safe-bottom", `${margin.bottom}px`);
    root.style.setProperty("--safe-left", `${margin.start}px`);
}

export function calibrationOf(s: { tvOffsetX?: number; tvOffsetY?: number; tvZoom?: number }): TvCalibration {
    return normalizeCalibration({
        offsetX: s.tvOffsetX ?? DEFAULT_TV_CALIBRATION.offsetX,
        offsetY: s.tvOffsetY ?? DEFAULT_TV_CALIBRATION.offsetY,
        zoom: s.tvZoom ?? DEFAULT_TV_CALIBRATION.zoom,
    });
}
