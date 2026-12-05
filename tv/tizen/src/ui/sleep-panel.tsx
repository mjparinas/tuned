// Sleep timer picker panel on Samsung TV: loaded on demand so it stays out of the first-paint JS budget.
import { SLEEP_PRESETS_MIN, sleepMinutesLeft } from "@tuned/shared/sleep-timer";
import { SLEEP_TIMER_WORDS } from "@tuned/shared/sleep-timer-strings";
import { cancelSleep, extendSleep, setSleepEndOfItem, setSleepMinutes, setSleepUntil, sleepState } from "../sleep-timer.ts";
import { useStore } from "../state.ts";
import { language, t, timeOfDay } from "../strings.ts";
import { useKeys } from "./nav.ts";
import { Button, Screen } from "./parts.tsx";

export function SleepPanel(props: { live: boolean; isEpisode: boolean; programmeEndMs: number | null; onClose: () => void }) {
    const state = useStore(sleepState);
    const w = SLEEP_TIMER_WORDS[language];

    useKeys((press) => {
        if (press.action !== "back") return false;
        props.onClose();
        return true;
    });

    const status =
        state?.kind === "at"
            ? w.stoppingIn(sleepMinutesLeft(state.deadline, Date.now()))
            : state?.kind === "end"
              ? props.isEpisode
                  ? w.stoppingEpisode
                  : w.stoppingMovie
              : null;

    const firstRow = SLEEP_PRESETS_MIN.slice(0, 3);
    const secondRow = SLEEP_PRESETS_MIN.slice(3);

    return (
        <Screen class="timing-panel" layer>
            <h2>{w.title}</h2>
            {status ? <p role="status">{status}</p> : null}
            {state ? (
                <div class="buttons" data-row>
                    {state.kind === "at" ? (
                        <Button
                            start
                            kind="primary"
                            label={w.extend}
                            onClick={() => {
                                extendSleep();
                                props.onClose();
                            }}
                        />
                    ) : null}
                    <Button
                        start={state.kind !== "at"}
                        label={w.turnOff}
                        onClick={() => {
                            cancelSleep();
                            props.onClose();
                        }}
                    />
                </div>
            ) : null}
            {props.live && props.programmeEndMs && props.programmeEndMs > Date.now() ? (
                <div class="buttons" data-row>
                    <Button
                        start={!state}
                        label={w.endProgrammeAt(timeOfDay(props.programmeEndMs))}
                        onClick={() => {
                            setSleepUntil(props.programmeEndMs as number);
                            props.onClose();
                        }}
                    />
                </div>
            ) : null}
            {!props.live ? (
                <div class="buttons" data-row>
                    <Button
                        start={!state}
                        label={props.isEpisode ? w.endEpisode : w.endMovie}
                        onClick={() => {
                            setSleepEndOfItem();
                            props.onClose();
                        }}
                    />
                </div>
            ) : null}
            <div class="buttons" data-row>
                {firstRow.map((m, i) => (
                    <Button
                        key={m}
                        start={!state && i === 0 && (props.live ? !(props.programmeEndMs && props.programmeEndMs > Date.now()) : false)}
                        label={w.preset(m)}
                        onClick={() => {
                            setSleepMinutes(m);
                            props.onClose();
                        }}
                    />
                ))}
            </div>
            <div class="buttons" data-row>
                {secondRow.map((m) => (
                    <Button
                        key={m}
                        label={w.preset(m)}
                        onClick={() => {
                            setSleepMinutes(m);
                            props.onClose();
                        }}
                    />
                ))}
            </div>
            <div class="buttons" data-row>
                <Button label={t.done} onClick={props.onClose} />
            </div>
        </Screen>
    );
}
