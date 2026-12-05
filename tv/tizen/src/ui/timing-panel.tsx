// Subtitle timing for this stream only: it goes back in sync when the stream stops (player.md). Loaded when Timing
// opens, so its panel stays out of the first-screen JS budget.
import { BIG_STEP_MS, SMALL_STEP_MS, timingLabel } from "@tuned/shared/subtitleOffset";
import { shiftCaptions } from "../player/controller.ts";
import { t } from "../strings.ts";
import { useKeys } from "./nav.ts";
import { Button, Screen } from "./parts.tsx";

export function TimingPanel(props: { offsetMs: number; onClose: () => void }) {
    useKeys((press) => {
        if (press.action !== "back") return false;
        props.onClose();
        return true;
    });
    const label = timingLabel(props.offsetMs, { inSync: t.timingInSync, earlier: t.timingEarlier, later: t.timingLater });
    return (
        <Screen class="timing-panel" layer>
            <h2>{t.subtitleTiming}</h2>
            <p role="status">{label}</p>
            <div class="buttons" data-row>
                <Button label={t.timingSteps.backBig} onClick={() => shiftCaptions(-BIG_STEP_MS)} />
                <Button label={t.timingSteps.backSmall} onClick={() => shiftCaptions(-SMALL_STEP_MS)} />
                <Button start label={t.timingSteps.onSmall} onClick={() => shiftCaptions(SMALL_STEP_MS)} />
                <Button label={t.timingSteps.onBig} onClick={() => shiftCaptions(BIG_STEP_MS)} />
            </div>
            <div class="buttons" data-row>
                <Button label={t.timingReset} onClick={() => shiftCaptions(null)} />
                <Button kind="primary" label={t.done} onClick={props.onClose} />
            </div>
        </Screen>
    );
}
