// Sleep timer picker overlay on Fire TV Vega (docs/decisions/player.md › Sleep timer; Melvin, 2026-12-03).
import { SLEEP_PRESETS_MIN, sleepMinutesLeft, type SleepState } from "@tuned/shared/sleep-timer";
import { SLEEP_TIMER_WORDS } from "@tuned/shared/sleep-timer-strings";
import * as React from "react";
import { Text, View } from "react-native";
import type { AppModel } from "../app/model";
import { Button } from "./parts";
import { language, locale, t } from "./strings";
import { colours, SAFE, useDp } from "./theme";

const formatTime = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });

export function SleepTimerPanel({
    model,
    sleep,
    live,
    isEpisode,
    programmeEndMs,
    onClose,
}: {
    model: AppModel;
    sleep: SleepState;
    live: boolean;
    isEpisode: boolean;
    programmeEndMs: number | null;
    onClose: () => void;
}) {
    const dp = useDp();
    const w = SLEEP_TIMER_WORDS[language];
    const now = Date.now();
    const status =
        sleep?.kind === "at"
            ? w.stoppingIn(sleepMinutesLeft(sleep.deadline, now))
            : sleep?.kind === "end"
              ? isEpisode
                  ? w.stoppingEpisode
                  : w.stoppingMovie
              : null;
    const hasProgrammeEnd = live && programmeEndMs !== null && programmeEndMs > now;
    const firstRow = SLEEP_PRESETS_MIN.slice(0, 3);
    const secondRow = SLEEP_PRESETS_MIN.slice(3);

    return (
        <View
            style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: colours.scrim,
                justifyContent: "center",
                alignItems: "center",
                paddingHorizontal: dp(SAFE.side + 24),
                paddingVertical: dp(SAFE.top + 16),
            }}
        >
            <View
                style={{
                    backgroundColor: colours.card,
                    borderRadius: dp(14),
                    padding: dp(24),
                    gap: dp(14),
                    minWidth: dp(460),
                    maxWidth: dp(640),
                }}
            >
                <Text style={{ color: colours.text, fontSize: dp(24), fontWeight: "700" }}>{w.title}</Text>
                {status ? <Text style={{ color: colours.primary, fontSize: dp(16), fontWeight: "600" }}>{status}</Text> : null}
                {sleep ? (
                    <View style={{ flexDirection: "row", gap: dp(10), flexWrap: "wrap" }}>
                        {sleep.kind === "at" ? (
                            <Button
                                label={w.extend}
                                filled
                                start
                                onPress={() => {
                                    model.extendSleep();
                                    onClose();
                                }}
                            />
                        ) : null}
                        <Button
                            label={w.turnOff}
                            start={sleep.kind !== "at"}
                            onPress={() => {
                                model.cancelSleep();
                                onClose();
                            }}
                        />
                    </View>
                ) : null}
                {hasProgrammeEnd ? (
                    <View style={{ flexDirection: "row", gap: dp(10) }}>
                        <Button
                            label={w.endProgrammeAt(formatTime(programmeEndMs))}
                            start={!sleep}
                            onPress={() => {
                                model.setSleepUntil(programmeEndMs);
                                onClose();
                            }}
                        />
                    </View>
                ) : null}
                {!live ? (
                    <View style={{ flexDirection: "row", gap: dp(10) }}>
                        <Button
                            label={isEpisode ? w.endEpisode : w.endMovie}
                            start={!sleep}
                            onPress={() => {
                                model.setSleepEndOfItem();
                                onClose();
                            }}
                        />
                    </View>
                ) : null}
                <View style={{ flexDirection: "row", gap: dp(10), flexWrap: "wrap" }}>
                    {firstRow.map((m, i) => (
                        <Button
                            key={m}
                            label={w.preset(m)}
                            start={!sleep && i === 0 && live && !hasProgrammeEnd}
                            onPress={() => {
                                model.setSleepMinutes(m);
                                onClose();
                            }}
                        />
                    ))}
                </View>
                <View style={{ flexDirection: "row", gap: dp(10), flexWrap: "wrap" }}>
                    {secondRow.map((m) => (
                        <Button
                            key={m}
                            label={w.preset(m)}
                            onPress={() => {
                                model.setSleepMinutes(m);
                                onClose();
                            }}
                        />
                    ))}
                </View>
                <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                    <Button label={t.back} onPress={onClose} />
                </View>
            </View>
        </View>
    );
}
