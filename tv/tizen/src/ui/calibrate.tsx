// Settings › Appearance › Calibrate screen: L-marks in every corner, then move and stretch with the remote
// (docs/decisions/tv.md). Changes save as they go on this TV; the player stays full screen.
import { DEFAULT_TV_CALIBRATION, stepOffset, stepZoom } from "@tuned/shared/tv-calibrate";
import { saveSettings, settings } from "../app.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { back } from "./nav.ts";
import { Button, Screen } from "./parts.tsx";

function offsetLabel(dp: number): string {
    if (dp === 0) return t.calibrateCentre;
    return dp > 0 ? t.calibratePlus(dp) : t.calibrateMinus(-dp);
}

function Adjust(props: { label: string; value: string; start?: boolean; onLess: () => void; onMore: () => void }) {
    return (
        <div class="calibrate-row" data-row>
            <span class="grow">{props.label}</span>
            <Button label="−" ariaLabel={`${props.label}: ${t.calibrateMinus(1)}`} onClick={props.onLess} />
            <span class="calibrate-value">{props.value}</span>
            <Button start={props.start} label="+" ariaLabel={`${props.label}: ${t.calibratePlus(1)}`} onClick={props.onMore} />
        </div>
    );
}

export function CalibrateScreen() {
    const s = useStore(settings);
    return (
        <Screen class="calibrate">
            <div class="calibrate-marks" aria-label={t.calibrateMarks}>
                <span class="mark tl" />
                <span class="mark tr" />
                <span class="mark bl" />
                <span class="mark br" />
            </div>
            <div class="calibrate-centre">
                <h1>{t.calibrate}</h1>
                <p>{t.calibrateHint}</p>
                <Adjust
                    start
                    label={t.calibrateHorizontal}
                    value={offsetLabel(s.tvOffsetX)}
                    onLess={() => void saveSettings({ tvOffsetX: stepOffset(s.tvOffsetX, false) })}
                    onMore={() => void saveSettings({ tvOffsetX: stepOffset(s.tvOffsetX, true) })}
                />
                <Adjust
                    label={t.calibrateVertical}
                    value={offsetLabel(s.tvOffsetY)}
                    onLess={() => void saveSettings({ tvOffsetY: stepOffset(s.tvOffsetY, false) })}
                    onMore={() => void saveSettings({ tvOffsetY: stepOffset(s.tvOffsetY, true) })}
                />
                <Adjust
                    label={t.calibrateSize}
                    value={`${Math.round(s.tvZoom * 100)}%`}
                    onLess={() => void saveSettings({ tvZoom: stepZoom(s.tvZoom, false) })}
                    onMore={() => void saveSettings({ tvZoom: stepZoom(s.tvZoom, true) })}
                />
                <div class="buttons" data-row>
                    <Button
                        label={t.calibrateReset}
                        onClick={() =>
                            void saveSettings({
                                tvOffsetX: DEFAULT_TV_CALIBRATION.offsetX,
                                tvOffsetY: DEFAULT_TV_CALIBRATION.offsetY,
                                tvZoom: DEFAULT_TV_CALIBRATION.zoom,
                            })
                        }
                    />
                    <Button kind="primary" label={t.calibrateDone} onClick={() => back()} />
                </div>
            </div>
        </Screen>
    );
}
