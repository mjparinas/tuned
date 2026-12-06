// The landing page's small delights (docs/decisions/website.md › Small delights on the landing page). The hero phone
// changes channel like a TV: a click or tap, Up and Down while it has focus, or 1 to 5 while it is on screen, with the
// channel's number shown in the corner for a moment. On Live TV, the first channel's progress bar follows the clock.
// Tuned's mark settles in once a visit. Without this script the page shows the same Live TV picture, unchanged.

/** The hero phone's channels, in the order 1 to 5. Each picture has a -light twin for a light page. */
export const CHANNELS = [
    { name: "Live TV", src: "/img/live-tv", alt: "Tuned's Live TV on a phone: channels with what's on now, favourites and quick filters" },
    { name: "Shows", src: "/img/shows", alt: "Tuned's Shows on a phone, with Continue watching and posters" },
    { name: "Guide", src: "/img/guide", alt: "A channel's guide in Tuned, with reminders" },
    {
        name: "Search",
        src: "/img/search",
        alt: "Searching Tuned for hockey: the programme, on now and later, on every channel in the guide",
    },
    { name: "Profiles", src: "/img/profiles", alt: "Who's watching, with two profiles" },
];

/** The channel a key goes to from [current] (0-based), or -1 for a key that isn't a channel key. */
export function channelForKey(key, current, count = CHANNELS.length) {
    if (key === "ArrowDown" || key === "PageDown") return (current + 1) % count;
    if (key === "ArrowUp" || key === "PageUp") return (current - 1 + count) % count;
    if (/^[1-9]$/.test(key) && Number(key) <= count) return Number(key) - 1;
    return -1;
}

/** How far through the hour [date] is, 0 to 1: the sample's first programme runs on the hour, like most news. */
export function hourProgress(date) {
    return (date.getMinutes() * 60 + date.getSeconds()) / 3600;
}

const BADGE_MS = 1600;
const CLOCK_MS = 30_000;

function start() {
    const phone = document.querySelector(".hero .tuner");
    const img = phone?.querySelector("img");
    const source = phone?.querySelector("source");
    if (!phone || !img || !source) return;
    const bar = phone.querySelector(".now-bar > span");
    const badge = phone.querySelector(".osd");
    const light = matchMedia("(prefers-color-scheme: light)");
    let current = 0;
    let hideBadge = 0;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "tuner-flip";
    button.setAttribute("aria-label", "Change channel on the phone");
    button.setAttribute("aria-describedby", "tuner-hint");
    const live = document.createElement("p");
    live.className = "sr-only";
    live.setAttribute("aria-live", "polite");
    const hint = document.createElement("p");
    hint.id = "tuner-hint";
    hint.className = "tuner-hint muted";
    hint.textContent = matchMedia("(hover: hover)").matches
        ? "Click the phone or press 1 to 5 to change channel."
        : "Tap the phone to change channel.";
    phone.querySelector(".tuner-screen").append(button);
    phone.after(hint);
    phone.append(live);

    const file = (channel) => `${channel.src}${light.matches ? "-light" : ""}.webp`;
    // The other screens load the first time someone reaches for the phone, never with the page.
    let warmed = false;
    const warm = () => {
        if (warmed) return;
        warmed = true;
        CHANNELS.forEach((c) => (new Image().src = file(c)));
    };
    button.addEventListener("pointerenter", warm, { once: true });
    button.addEventListener("focus", warm, { once: true });

    const tick = () => bar?.style.setProperty("--progress", hourProgress(new Date()).toFixed(4));
    tick();
    setInterval(tick, CLOCK_MS);
    requestAnimationFrame(() => phone.classList.add("is-live"));

    async function tune(index) {
        if (index === current) return;
        current = index;
        const channel = CHANNELS[index];
        const next = new Image();
        next.src = file(channel);
        await next.decode().catch(() => {});
        if (current !== index) return;
        source.srcset = `${channel.src}-light.webp`;
        img.src = `${channel.src}.webp`;
        img.alt = channel.alt;
        phone.dataset.channel = String(index + 1);
        phone.classList.remove("is-flipping");
        void phone.offsetWidth;
        phone.classList.add("is-flipping");
        badge.textContent = `${index + 1} ${channel.name}`;
        badge.classList.add("is-shown");
        clearTimeout(hideBadge);
        hideBadge = setTimeout(() => badge.classList.remove("is-shown"), BADGE_MS);
        live.textContent = `Channel ${index + 1}: ${channel.name}`;
    }

    button.addEventListener("click", () => tune((current + 1) % CHANNELS.length));
    button.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        tune(channelForKey(e.key, current));
    });

    // Number keys work anywhere while the phone is on screen, as on a TV, except while typing or with a shortcut held.
    let inView = false;
    new IntersectionObserver(([entry]) => (inView = entry.isIntersecting)).observe(phone);
    document.addEventListener("keydown", (e) => {
        if (!inView || e.altKey || e.ctrlKey || e.metaKey || !/^[1-9]$/.test(e.key)) return;
        if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
        const index = channelForKey(e.key, current);
        if (index < 0) return;
        warm();
        tune(index);
    });

    // Tuned's mark settles in once a visit, so moving between pages never repeats it.
    try {
        if (!sessionStorage.getItem("tuned-settled")) {
            sessionStorage.setItem("tuned-settled", "1");
            document.querySelector("header.top .logo img")?.classList.add("tune-in");
        }
    } catch {
        // Storage can be off (private windows, blocked cookies); the mark then simply stays still.
    }
}

if (typeof document !== "undefined") start();
