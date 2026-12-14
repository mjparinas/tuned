// Settings › Guide time offset on the remote: left/right (or OK) steps half hours then whole hours. Own file so the
// remap dialog and its guide-fix-copy pack stay out of Settings' first load.
import { OFFSETS, label } from "@tuned/shared/guide-apply";
import { GUIDE_FIX_COPY } from "@tuned/shared/strings/guide-fix-copy";
import { saveSettings, settings } from "../app.ts";
import { useStore } from "../state.ts";
import { language } from "../strings.ts";

const gfc = GUIDE_FIX_COPY[language];

function stepOffset(current: number, delta: -1 | 1): number {
    const at = OFFSETS.indexOf(current);
    const from = at >= 0 ? at : OFFSETS.indexOf(0);
    return OFFSETS[Math.min(OFFSETS.length - 1, Math.max(0, from + delta))] ?? 0;
}

/** Settings › Guide time offset: left/right (or OK) steps half hours then whole hours. */
export function GuideOffsetRow() {
    const s = useStore(settings);
    const value = s.guideOffsetMinutes;
    return (
        <>
            <button
                type="button"
                class="row"
                data-focus
                aria-label={gfc.settingsGuideOffset}
                onClick={() => void saveSettings({ guideOffsetMinutes: stepOffset(value, 1) })}
                onKeyDown={(e) => {
                    if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        void saveSettings({ guideOffsetMinutes: stepOffset(value, -1) });
                    } else if (e.key === "ArrowRight") {
                        e.preventDefault();
                        void saveSettings({ guideOffsetMinutes: stepOffset(value, 1) });
                    }
                }}
            >
                <span class="grow">{gfc.settingsGuideOffset}</span>
                <span>{value === 0 ? gfc.guideFixNoOffset : label(value)}</span>
            </button>
            <p class="muted small">{gfc.settingsGuideOffsetHint}</p>
            <p class="muted small">{gfc.settingsExtraGuidesPhone}</p>
        </>
    );
}
