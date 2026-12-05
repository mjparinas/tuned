// Voice search query store only: kept tiny and in the first-paint graph so Search can subscribe without pulling
// VoiceInteraction / SpeechRecognition into the Chromium 69 index budget (scripts/check-build.mjs).
import { store } from "./state.ts";

/** Query spoken through the remote mic / assistant; Search applies it when it opens or while it is open. */
export const voiceQuery = store<string>("");
