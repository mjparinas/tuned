// Sleep timer Preact stores only — kept apart from the SleepTimer engine so the player's first-paint
// bundle can watch the button state without pulling `@tuned/shared/sleep-timer` into index-*.js.
import { store } from "./state.ts";

/** Mirrors `@tuned/shared/sleep-timer`'s SleepState without importing that module into the main chunk. */
export type SleepUiState = null | { kind: "at"; deadline: number } | { kind: "end" };

export const sleepState = store<SleepUiState>(null);
export const sleepWarning = store(false);
