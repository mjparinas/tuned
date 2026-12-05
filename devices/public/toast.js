// The website's one toast (docs/decisions/website.md#a-shared-toast): a line at the bottom of the
// screen that says what a click did, wherever the page is scrolled. One live region for the whole page, made when
// this file loads so a screen reader is already listening before the first message. It pauses while the pointer or
// focus is on it, Escape hides it, and an error stays up longer than a done line.
const SHOW_MS = { ok: 6000, error: 10000 };

let region = null;
let line = null;
let timer = 0;
let left = 0;

function make() {
    if (region || !document.body) return;
    region = document.createElement("div");
    region.className = "toast-region";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    region.setAttribute("aria-atomic", "true");
    line = document.createElement("p");
    line.className = "message toast";
    line.hidden = true;
    region.append(line);
    document.body.append(region);
    const hold = () => clearTimeout(timer);
    const resume = () => line.hidden || wait(left);
    line.addEventListener("pointerenter", hold);
    line.addEventListener("pointerleave", resume);
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !line.hidden) hide();
    });
}

function wait(ms) {
    clearTimeout(timer);
    left = ms;
    timer = setTimeout(hide, ms);
}

/** Hides the toast now. */
export function hide() {
    clearTimeout(timer);
    if (line) line.hidden = true;
}

/** Shows `text` as a done line (`tone` "ok", teal) or an error (red), replacing any toast already up. */
export function toast(text, tone = "ok") {
    make();
    if (!line) return;
    clearTimeout(timer);
    line.dataset.tone = tone === "error" ? "error" : "ok";
    // Emptied first, so the same words twice in a row are still read out.
    line.textContent = "";
    line.hidden = false;
    requestAnimationFrame(() => {
        line.textContent = text ?? "";
    });
    wait(SHOW_MS[line.dataset.tone]);
}

/** Copies `text` to the clipboard, falling back to the old copy command where the Clipboard API is refused. */
export async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const box = document.createElement("textarea");
        box.value = text;
        box.setAttribute("readonly", "");
        box.style.position = "fixed";
        box.style.opacity = "0";
        document.body.append(box);
        box.select();
        let ok = false;
        try {
            ok = document.execCommand("copy");
        } catch {
            ok = false;
        }
        box.remove();
        return ok;
    }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", make, { once: true });
else make();
