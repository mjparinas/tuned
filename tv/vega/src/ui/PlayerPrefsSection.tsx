// Settings › Playback rows for player preferences: seek steps, controls timeout, video fit, and resume prompt
// (docs/decisions/tv-parity.md › Player preferences). Kept in its own file so parallel Settings threads don't collide.
import { CONTROLS_TIMEOUT_CHOICES, SEEK_BACK_CHOICES, SEEK_FORWARD_CHOICES, VIDEO_FITS, nextOf } from "@tuned/shared/player-prefs";
import * as React from "react";
import { Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import { Focusable } from "./parts";
import { t } from "./strings";
import { useColours, useDp } from "./theme";

function ChoiceRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <Focusable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${value}`}
            style={{
                minHeight: dp(48),
                borderRadius: dp(14),
                paddingHorizontal: dp(14),
                paddingVertical: dp(10),
                backgroundColor: colours.card2,
                flexDirection: "row",
                alignItems: "center",
            }}
            focusedStyle={{ backgroundColor: colours.line }}
        >
            {() => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14), flex: 1 }}>
                    <Text style={{ flex: 1, color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{label}</Text>
                    <Text style={{ color: colours.primary, fontSize: dp(15), fontWeight: "600" }}>{value}</Text>
                </View>
            )}
        </Focusable>
    );
}

function ToggleRow({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <Focusable
            onPress={() => onChange(!on)}
            accessibilityRole="switch"
            accessibilityLabel={label}
            accessibilityState={{ checked: on }}
            style={{
                minHeight: dp(48),
                borderRadius: dp(14),
                paddingHorizontal: dp(14),
                paddingVertical: dp(10),
                backgroundColor: colours.card2,
            }}
            focusedStyle={{ backgroundColor: colours.line }}
        >
            {() => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14) }}>
                    <Text style={{ flex: 1, color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{label}</Text>
                    <View
                        style={{
                            minWidth: dp(56),
                            minHeight: dp(28),
                            borderRadius: dp(14),
                            paddingHorizontal: dp(10),
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: on ? colours.primary : colours.card,
                        }}
                    >
                        <Text style={{ color: on ? colours.onPrimary : colours.muted, fontSize: dp(13), fontWeight: "700" }}>
                            {on ? t.on : t.off}
                        </Text>
                    </View>
                </View>
            )}
        </Focusable>
    );
}

export function PlayerPrefsRows({ model, state }: { model: AppModel; state: State }) {
    const { prefs } = state;
    return (
        <>
            <ChoiceRow
                label={t.seekBack}
                value={t.seconds(Math.round(prefs.seekBackMs / 1000))}
                onPress={() => void model.setPrefs({ seekBackMs: nextOf(SEEK_BACK_CHOICES, prefs.seekBackMs) })}
            />
            <ChoiceRow
                label={t.seekForward}
                value={t.seconds(Math.round(prefs.seekForwardMs / 1000))}
                onPress={() => void model.setPrefs({ seekForwardMs: nextOf(SEEK_FORWARD_CHOICES, prefs.seekForwardMs) })}
            />
            <ChoiceRow
                label={t.controlsTimeout}
                value={t.seconds(Math.round(prefs.controlsTimeoutMs / 1000))}
                onPress={() => void model.setPrefs({ controlsTimeoutMs: nextOf(CONTROLS_TIMEOUT_CHOICES, prefs.controlsTimeoutMs) })}
            />
            <ChoiceRow
                label={t.videoFit}
                value={t.fitModes[prefs.videoFit]}
                onPress={() => void model.setPrefs({ videoFit: nextOf(VIDEO_FITS, prefs.videoFit) })}
            />
            <ToggleRow
                label={t.resumePlayback}
                on={prefs.resumePlayback}
                onChange={(resumePlayback) => void model.setPrefs({ resumePlayback })}
            />
        </>
    );
}
