// Settings › Appearance › Calibrate screen: L-marks in every corner of the safe area, then move and stretch with the
// remote (docs/decisions/tv.md). Changes save as they go on this device; the player stays full screen.
import { useTVEventHandler, type HWEvent } from "@amazon-devices/react-native-kepler";
import { DEFAULT_TV_CALIBRATION, stepOffset, stepZoom, type TvCalibration } from "@tuned/shared/tv-calibrate";
import * as React from "react";
import { Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import { Button, Focusable, Screen } from "./parts";
import { t } from "./strings";
import { useAppearance, useColours, useDp } from "./theme";

function offsetLabel(dp: number): string {
    if (dp === 0) return t.calibrateCentre;
    return dp > 0 ? t.calibratePlus(dp) : t.calibrateMinus(-dp);
}

function zoomLabel(zoom: number): string {
    return `${Math.round(zoom * 100)}%`;
}

/** One remote-friendly slider: left/right steps while focused; up/down leave to the next row. */
function SliderRow({ label, value, start, onStep }: { label: string; value: string; start?: boolean; onStep: (more: boolean) => void }) {
    const dp = useDp();
    const colours = useColours();
    const [focused, setFocused] = React.useState(false);
    useTVEventHandler((event: HWEvent) => {
        if (!focused || event.eventKeyAction === 1) return;
        if (event.eventType === "left") onStep(false);
        if (event.eventType === "right") onStep(true);
    });
    return (
        <Focusable
            start={start}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onPress={() => onStep(true)}
            accessibilityRole="adjustable"
            accessibilityLabel={`${label}: ${value}`}
            style={{
                minHeight: dp(52),
                borderRadius: dp(14),
                paddingHorizontal: dp(16),
                paddingVertical: dp(12),
                backgroundColor: colours.card2,
            }}
            focusedStyle={{ backgroundColor: colours.line }}
        >
            {() => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14) }}>
                    <Text style={{ flex: 1, color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{label}</Text>
                    <Text style={{ color: colours.primary, fontSize: dp(15), fontWeight: "600" }}>{value}</Text>
                </View>
            )}
        </Focusable>
    );
}

function CornerMarks() {
    const dp = useDp();
    const colours = useColours();
    const arm = dp(48);
    const stroke = dp(3);
    const mark = (style: object) => (
        <View
            pointerEvents="none"
            style={[
                {
                    position: "absolute",
                    width: arm,
                    height: arm,
                    borderColor: colours.primary,
                },
                style,
            ]}
            accessibilityElementsHidden
        />
    );
    return (
        <View
            pointerEvents="none"
            style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
            accessibilityLabel={t.calibrateMarks}
        >
            {mark({ left: 0, top: 0, borderTopWidth: stroke, borderLeftWidth: stroke })}
            {mark({ right: 0, top: 0, borderTopWidth: stroke, borderRightWidth: stroke })}
            {mark({ left: 0, bottom: 0, borderBottomWidth: stroke, borderLeftWidth: stroke })}
            {mark({ right: 0, bottom: 0, borderBottomWidth: stroke, borderRightWidth: stroke })}
        </View>
    );
}

export function CalibrateScreen({ model }: { model: AppModel; state: State }) {
    const dp = useDp();
    const colours = useColours();
    const { calibration } = useAppearance();
    const setCal = (next: TvCalibration) => void model.setPrefs({ tvOffsetX: next.offsetX, tvOffsetY: next.offsetY, tvZoom: next.zoom });

    React.useEffect(() => {
        model.onBack = () => {
            model.go("settings");
            return true;
        };
        return () => {
            model.onBack = null;
        };
    }, [model]);

    return (
        <Screen glow={false}>
            <CornerMarks />
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: "100%", maxWidth: dp(560), gap: dp(12) }}>
                    <Text style={{ color: colours.text, fontSize: dp(26), fontWeight: "600", textAlign: "center" }}>{t.calibrate}</Text>
                    <Text style={{ color: colours.text, fontSize: dp(15), lineHeight: dp(22), textAlign: "center" }}>
                        {t.calibrateHint}
                    </Text>
                    <View style={{ gap: dp(10), marginTop: dp(12) }}>
                        <SliderRow
                            start
                            label={t.calibrateHorizontal}
                            value={offsetLabel(calibration.offsetX)}
                            onStep={(more) => setCal({ ...calibration, offsetX: stepOffset(calibration.offsetX, more) })}
                        />
                        <SliderRow
                            label={t.calibrateVertical}
                            value={offsetLabel(calibration.offsetY)}
                            onStep={(more) => setCal({ ...calibration, offsetY: stepOffset(calibration.offsetY, more) })}
                        />
                        <SliderRow
                            label={t.calibrateSize}
                            value={zoomLabel(calibration.zoom)}
                            onStep={(more) => setCal({ ...calibration, zoom: stepZoom(calibration.zoom, more) })}
                        />
                    </View>
                    <View style={{ flexDirection: "row", gap: dp(12), marginTop: dp(16), justifyContent: "center" }}>
                        <Button
                            label={t.calibrateReset}
                            onPress={() =>
                                void model.setPrefs({
                                    tvOffsetX: DEFAULT_TV_CALIBRATION.offsetX,
                                    tvOffsetY: DEFAULT_TV_CALIBRATION.offsetY,
                                    tvZoom: DEFAULT_TV_CALIBRATION.zoom,
                                })
                            }
                        />
                        <Button label={t.calibrateDone} filled onPress={() => model.go("settings")} />
                    </View>
                </View>
            </View>
        </Screen>
    );
}
