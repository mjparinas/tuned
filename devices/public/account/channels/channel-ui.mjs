// What Channels and guide (/account/channels) and Watch (/watch) draw the same way: a channel's logo with its
// initial behind it, the favourite star, the favourites call into the account backup, and the keyboard shortcuts
// (docs/decisions/web.md › Logos, favourites and keys on both pages). The pure parts are tested in
// devices/lib/channel-ui.test.mjs; the DOM parts only touch `document` when they're called.
import { logoSrc } from "./core.mjs";

/** The letter or digit shown while a logo loads, or when it has none: the name's first, uppercased. */
export function initialOf(name) {
    return (String(name ?? "").match(/[\p{L}\p{N}]/u)?.[0] ?? "•").toUpperCase();
}

/**
 * A channel's logo: its initial on the accent, with the picture over it when it loads. http logos go through
 * /api/account/logo on an https page (core `logoSrc`), as the guide has since 2026-11-21.
 */
export function logo(c, size = "", protocol = location.protocol) {
    const box = document.createElement("span");
    box.className = `logo ${size}`.trim();
    box.setAttribute("aria-hidden", "true");
    box.textContent = initialOf(c.name);
    const src = logoSrc(c.logo, protocol);
    if (src) {
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.src = src;
        img.onerror = () => img.remove();
        box.append(img);
    }
    return box;
}

/** The profile whose favourites the page shows: the chosen one, else the first. Null when none has synced yet. */
export function profileOf(profiles, profileId) {
    return profiles?.find((p) => p.id === profileId) ?? profiles?.[0] ?? null;
}

/** The profile's favourites as a Set of id strings (ids are 64-bit, so never Numbers; AGENTS.md). */
export function favouriteIds(profile) {
    return new Set((profile?.favourites ?? []).map(String));
}

/** The profiles with one favourite switched on or off, for drawing the star before the server answers. */
export function withFavourite(profiles, profileId, itemId, on) {
    const id = String(itemId);
    const target = profileOf(profiles, profileId);
    return (profiles ?? []).map((p) => {
        if (p !== target) return p;
        const rest = (p.favourites ?? []).map(String).filter((f) => f !== id);
        return { ...p, favourites: on ? [...rest, id] : rest };
    });
}

const refusals = {
    unavailable: "Couldn't reach Tuned. Check your connection and try again.",
    "too many": "Too many changes this hour. Try again later.",
    busy: "Another device was saving. Try again.",
    "signed out": "You're signed out. Sign in again on your account page.",
};

/** Words for a favourite that didn't save. */
export function favouriteRefusal(status) {
    return refusals[status] ?? "Couldn't save that favourite. Try again.";
}

/**
 * Switches a favourite in the account backup (the same `favourite` op as a channel's details on Channels and guide),
 * so it syncs to the app. Answers `{ ok: true, library }` or `{ ok: false, text }`.
 */
export async function saveFavourite({ profileId, itemId, on }) {
    let answer;
    try {
        const res = await fetch("/api/account/library", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ op: "favourite", profileId, itemId: String(itemId), on }),
        });
        answer = await res.json().catch(() => ({ status: "unavailable" }));
    } catch {
        answer = { status: "unavailable" };
    }
    if (answer.status && answer.status !== "ok" && !answer.profiles) return { ok: false, text: favouriteRefusal(answer.status) };
    return { ok: true, library: answer };
}

/** The star beside a channel: a toggle button named for the channel, its state given in words as well as by fill. */
export function starButton(c, on, onToggle) {
    const star = document.createElement("button");
    star.type = "button";
    star.className = `star${on ? " on" : ""}`;
    star.setAttribute("aria-pressed", String(on));
    star.setAttribute("aria-label", `Favourite ${c.name}`);
    star.title = on ? `Remove ${c.name} from favourites (F)` : `Add ${c.name} to favourites (F)`;
    star.textContent = on ? "★" : "☆";
    star.onclick = (e) => {
        e.stopPropagation();
        onToggle();
    };
    return star;
}

// ---------- keyboard shortcuts ----------

/** The shortcuts each page lists in its sheet, in the order they're listed. */
export const SHORTCUTS = {
    channels: [
        { keys: ["/"], what: "Search" },
        { keys: ["↑", "↓"], what: "Move through channels" },
        { keys: ["Enter"], what: "Open the channel" },
        { keys: ["F"], what: "Favourite the channel" },
        { keys: ["Esc"], what: "Clear the search, or close details" },
        { keys: ["?"], what: "Show these shortcuts" },
    ],
    watch: [
        { keys: ["/"], what: "Search" },
        { keys: ["↑", "↓"], what: "Move through channels" },
        { keys: ["Enter"], what: "Play the channel" },
        { keys: ["K", "Page Up"], what: "Next channel" },
        { keys: ["J", "Page Down"], what: "Previous channel" },
        { keys: ["Space"], what: "Pause or play" },
        { keys: ["M"], what: "Mute or unmute" },
        { keys: ["F"], what: "Favourite the channel" },
        { keys: ["Esc"], what: "Clear the search" },
        { keys: ["?"], what: "Show these shortcuts" },
    ],
};

const BOTH = { "/": "search", ArrowDown: "down", ArrowUp: "up", f: "favourite", F: "favourite", Escape: "escape", "?": "help" };
const WATCH = {
    m: "mute",
    M: "mute",
    " ": "playpause",
    k: "next",
    K: "next",
    PageUp: "next",
    j: "previous",
    J: "previous",
    PageDown: "previous",
};

/**
 * What a key does on a page ("channels" or "watch"), or "" for nothing. `typing` is true while the focus is in a
 * field that takes the key itself (`ownsKeys`): then only Escape (clear the search) and ↓ (from the search into the
 * list) still count, so typing "f" or "/" into the search never jumps anywhere. A key held with Ctrl, Alt or ⌘ is the
 * browser's.
 */
export function shortcutFor({ key, ctrlKey, metaKey, altKey }, page, typing = false, inSearch = false) {
    if (ctrlKey || metaKey || altKey) return "";
    if (typing) {
        if (!inSearch) return "";
        return key === "Escape" ? "escape" : key === "ArrowDown" ? "down" : "";
    }
    return BOTH[key] ?? (page === "watch" ? (WATCH[key] ?? "") : "");
}

/**
 * True when the focused element takes keys itself: a text field, a select (ours is a combobox button), a radio or
 * checkbox (arrows and Space), a contenteditable, or the video's own controls.
 */
export function ownsKeys(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === "TEXTAREA" || tag === "SELECT" || tag === "VIDEO") return true;
    if (tag === "INPUT") return true;
    if (el.isContentEditable) return true;
    const role = el.getAttribute?.("role");
    return role === "combobox" || role === "listbox" || role === "option" || role === "slider";
}

/** The row to move to from `index` by `delta`, kept inside 0 to `length - 1`; from no row (-1), ↓ goes to the first. */
export function stepRow(index, delta, length) {
    if (length <= 0) return -1;
    if (index < 0) return delta > 0 ? 0 : length - 1;
    return Math.min(length - 1, Math.max(0, index + delta));
}

/** The channel after (or before) the one playing in what's listed, wrapping round, as a remote's channel up. */
export function nextChannel(items, playing, delta, same = (a, b) => a === b) {
    if (!items.length) return null;
    const at = playing ? items.findIndex((c) => same(c, playing)) : -1;
    if (at < 0) return items[delta > 0 ? 0 : items.length - 1];
    return items[(at + delta + items.length) % items.length];
}

/**
 * The index of the channel the focus is in, or -1. Each page marks a channel's row with `data-channel` (its place in the
 * filtered list) and the row's main button, the one Enter opens, with `data-row`.
 */
export function focusedRow() {
    const row = document.activeElement?.closest?.("[data-channel]");
    return row ? Number(row.dataset.channel) : -1;
}

/** Puts the focus on channel `index`'s main button after a redraw, scrolling it into view. */
export function focusRow(index) {
    const button = document.querySelector(`[data-channel="${index}"] [data-row]`);
    if (button) {
        button.focus({ preventScroll: true });
        button.scrollIntoView({ block: "nearest" });
    }
    return Boolean(button);
}

let sheet = null;

/** The shortcuts sheet: a styled modal `<dialog>` built once per page, closed by Esc or its Close button. */
export function openShortcuts(page) {
    if (!sheet) {
        sheet = document.createElement("dialog");
        sheet.className = "keys-dialog";
        sheet.setAttribute("aria-labelledby", "keys-title");
        const title = document.createElement("h2");
        title.id = "keys-title";
        title.textContent = "Keyboard shortcuts";
        const list = document.createElement("dl");
        list.className = "keys-list";
        for (const { keys, what } of SHORTCUTS[page] ?? []) {
            const dt = document.createElement("dt");
            keys.forEach((k, i) => {
                if (i) dt.append(" or ");
                const kbd = document.createElement("kbd");
                kbd.textContent = k;
                dt.append(kbd);
            });
            const dd = document.createElement("dd");
            dd.textContent = what;
            list.append(dt, dd);
        }
        const note = document.createElement("p");
        note.className = "small";
        note.textContent = "Shortcuts wait while you type in a field.";
        const form = document.createElement("form");
        form.method = "dialog";
        form.className = "actions";
        const close = document.createElement("button");
        close.className = "quiet";
        close.value = "close";
        close.textContent = "Close";
        form.append(close);
        sheet.append(title, list, note, form);
        sheet.addEventListener("click", (e) => {
            if (e.target === sheet) sheet.close();
        });
        document.querySelector("main")?.append(sheet) ?? document.body.append(sheet);
    }
    if (!sheet.open) sheet.showModal();
    sheet.querySelector("button")?.focus();
}
