// Settings › Playback: seek steps, controls timeout, video fit, and resume prompt (docs/decisions/tv-parity.md ›
// Player preferences). Kept in its own file so parallel Settings threads don't collide.
import { CONTROLS_TIMEOUT_CHOICES, SEEK_BACK_CHOICES, SEEK_FORWARD_CHOICES, VIDEO_FITS, nextOf, stepOf } from "@tuned/shared/player-prefs";
import { saveSettings, settings } from "../app.ts";
import { applyVideoFit } from "../player/controller.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";

function ChoiceRow<T>(props: { label: string; value: string; choices: readonly T[]; current: T; onPick: (next: T) => void }) {
    return (
        <button
            type="button"
            class="row"
            data-focus
            onClick={() => props.onPick(nextOf(props.choices, props.current))}
            onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                    e.preventDefault();
                    e.stopPropagation();
                    props.onPick(stepOf(props.choices, props.current, e.key === "ArrowRight" ? 1 : -1));
                }
            }}
        >
            <span class="grow">{props.label}</span>
            <span>{props.value}</span>
        </button>
    );
}

export function PlayerSettings() {
    const s = useStore(settings);
    return (
        <section>
            <h2>{t.playerSettings}</h2>
            <ChoiceRow
                label={t.seekBack}
                value={t.seconds(Math.round(s.seekBackMs / 1000))}
                choices={SEEK_BACK_CHOICES}
                current={s.seekBackMs}
                onPick={(seekBackMs) => void saveSettings({ seekBackMs })}
            />
            <ChoiceRow
                label={t.seekForward}
                value={t.seconds(Math.round(s.seekForwardMs / 1000))}
                choices={SEEK_FORWARD_CHOICES}
                current={s.seekForwardMs}
                onPick={(seekForwardMs) => void saveSettings({ seekForwardMs })}
            />
            <ChoiceRow
                label={t.controlsTimeout}
                value={t.seconds(Math.round(s.controlsTimeoutMs / 1000))}
                choices={CONTROLS_TIMEOUT_CHOICES}
                current={s.controlsTimeoutMs}
                onPick={(controlsTimeoutMs) => void saveSettings({ controlsTimeoutMs })}
            />
            <ChoiceRow
                label={t.videoFit}
                value={t.fitModes[s.videoFit]}
                choices={VIDEO_FITS}
                current={s.videoFit}
                onPick={(videoFit) => {
                    applyVideoFit(videoFit);
                    void saveSettings({ videoFit });
                }}
            />
            <button
                type="button"
                class="row toggle"
                data-focus
                role="switch"
                aria-checked={s.resumePlayback}
                onClick={() => void saveSettings({ resumePlayback: !s.resumePlayback })}
            >
                <span>{t.resumePlayback}</span>
                <span class={s.resumePlayback ? "switch on" : "switch"}>{s.resumePlayback ? t.on : t.off}</span>
            </button>
        </section>
    );
}
