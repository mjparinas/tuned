// Voice search on Samsung TVs (tv-parity › Voice search): Samsung's VoiceInteraction API (Bixby / the remote mic,
// Tizen 6.0+) fills Search with what was said; a mic beside the box uses the Web Speech API when the TV has it, else
// the TV's own keyboard (which has a dictation mic on newer sets). Hides cleanly when neither path exists.
import { log } from "./log.ts";
import { playback } from "./player/controller.ts";
import { store } from "./state.ts";
import { language, t } from "./strings.ts";
import { top, setTab } from "./ui/nav.ts";
import { spokenFromSearchTerm } from "./voice-term.ts";

export { spokenFromSearchTerm } from "./voice-term.ts";

export type VoiceApplicationState = "None" | "Home" | "List" | "Player" | "Setting" | "Search" | "Unknown";

type VoiceInteraction = {
    getVersion?(): string;
    setCallback(callback: Record<string, (...args: unknown[]) => unknown>): void;
    listen(): void;
    getDataFromSearchTerm?(term: unknown, key: string): string | undefined;
};

type SpeechRec = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    onerror: (() => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
};

declare global {
    interface Window {
        SpeechRecognition?: new () => SpeechRec;
        webkitSpeechRecognition?: new () => SpeechRec;
    }
}

/** Query spoken through the remote mic / assistant; Search applies it when it opens or while it is open. */
export const voiceQuery = store<string>("");

let interactionOn = false;

function voiceApi(): VoiceInteraction | undefined {
    try {
        return (window.webapis as { voiceinteraction?: VoiceInteraction } | undefined)?.voiceinteraction;
    } catch {
        return undefined;
    }
}

/** True when Samsung's VoiceInteraction plugin is on this TV (usually 2021+, Tizen 6.0). */
export function voiceInteractionAvailable(): boolean {
    return Boolean(voiceApi());
}

/** True when the mic button can listen in-app or fall back to the TV keyboard's dictation. */
export function voiceSearchAvailable(): boolean {
    if (typeof window === "undefined") return false;
    if (voiceInteractionAvailable()) return true;
    if (window.SpeechRecognition || window.webkitSpeechRecognition) return true;
    // Desktop harness and every Samsung TV still have a system keyboard; dictate() opens it when speech is missing.
    return typeof document !== "undefined";
}

function appState(): VoiceApplicationState {
    const playing = playback.get();
    if (playing.item && (playing.state === "playing" || playing.state === "opening")) return "Player";
    const route = top();
    if (route.name === "home") {
        if (route.tab === "search") return "Search";
        if (route.tab === "settings") return "Setting";
        return "List";
    }
    if (route.name === "log" || route.name === "signin" || route.name === "manual" || route.name === "favourite-order") {
        return "Setting";
    }
    return "List";
}

function openSearchWith(query: string): boolean {
    const said = query.trim();
    if (!said) return false;
    setTab("search");
    voiceQuery.set(said);
    return true;
}

/**
 * Registers with Samsung's assistant so holding the remote mic and saying a title opens Search with those words.
 * Safe to call off-TV: returns false and does nothing.
 */
export function startVoiceInteraction(): boolean {
    if (interactionOn) return true;
    const api = voiceApi();
    if (!api) return false;
    try {
        api.setCallback({
            onupdatestate: () => appState(),
            onsearch: (term: unknown) => openSearchWith(spokenFromSearchTerm(term, api)),
            onchangeappstate: (state: unknown) => {
                if (state === "Search") {
                    setTab("search");
                    return true;
                }
                return false;
            },
            // Title picks and free-form titles also land in Search — same matching as typed text.
            ontitleselection: (title: unknown) => (typeof title === "string" ? openSearchWith(title) : false),
        });
        api.listen();
        interactionOn = true;
        log("VoiceSearch", `VoiceInteraction ${api.getVersion?.() ?? "ready"}`);
        return true;
    } catch (error) {
        log("VoiceSearch", `Couldn't start VoiceInteraction: ${String((error as Error)?.message ?? error)}`);
        return false;
    }
}

/** Opens the TV's on-screen keyboard so its own mic (where it has one) can fill the search. */
function keyboardDictate(onResult: (text: string) => void, onDone: () => void): void {
    const field = document.createElement("input");
    field.type = "text";
    field.setAttribute("aria-label", t.voicePrompt);
    field.style.cssText = "position:absolute;left:-2000px;top:0;width:10px;opacity:0;pointer-events:none";
    document.body.appendChild(field);
    const prev = document.activeElement as HTMLElement | null;
    let finished = false;
    const finish = (event: Event) => {
        if (finished) return;
        const key = (event as KeyboardEvent).keyCode;
        // 65376 = Done on Samsung's IME; 65385 = Cancel; blur = keyboard closed.
        if (event.type === "keydown" && key !== 65376 && key !== 65385) return;
        finished = true;
        const said = key === 65385 ? "" : field.value.trim();
        field.removeEventListener("keydown", finish);
        field.removeEventListener("blur", finish);
        field.blur();
        field.remove();
        prev?.focus?.();
        if (said) onResult(said);
        onDone();
    };
    field.value = "";
    field.addEventListener("keydown", finish);
    field.addEventListener("blur", finish);
    field.focus();
}

/**
 * Listens with the Web Speech API when the TV has it; otherwise opens the system keyboard for dictation.
 * Never throws — failures fall through to the keyboard. `onDone` always runs so a listening spinner can clear.
 */
export function dictate(onResult: (text: string) => void, onDone: () => void = () => undefined): void {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
        keyboardDictate(onResult, onDone);
        return;
    }
    let settled = false;
    const fallBack = () => {
        if (settled) return;
        settled = true;
        keyboardDictate(onResult, onDone);
    };
    try {
        const recogniser = new Speech();
        recogniser.lang = language === "zh" ? "zh-CN" : language;
        recogniser.continuous = false;
        recogniser.interimResults = false;
        recogniser.onresult = (event) => {
            if (settled) return;
            settled = true;
            const text = event.results?.[0]?.[0]?.transcript?.trim();
            if (text) onResult(text);
            onDone();
        };
        recogniser.onerror = fallBack;
        recogniser.onend = () => {
            if (!settled) fallBack();
        };
        recogniser.start();
    } catch (error) {
        log("VoiceSearch", `SpeechRecognition failed: ${String((error as Error)?.message ?? error)}`);
        fallBack();
    }
}
