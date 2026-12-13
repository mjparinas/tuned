// Home: Tuned's mark atop a rail (Search, For you, Live TV, Movies, Shows, Settings, as Android TV's) and the section
// beside it. Landing on a rail item opens its section, so the remote needs no OK to move between them.
import { useEffect } from "preact/hooks";
import type { Tab } from "./nav.ts";
import { open, setTab } from "./nav.ts";
import { currentProfile, profileId, profiles, rememberHomeTab } from "../app.ts";
import { useStore } from "../state.ts";
import { Avatar } from "./profiles.tsx";
import { t } from "../strings.ts";
import { Brand, Screen } from "./parts.tsx";
import { LiveTv } from "./live.tsx";
import { Posters } from "./posters.tsx";
import { LazyForYou, LazySearch, LazySettings } from "./lazy.tsx";

// Material's filled icons, the same ones Android TV's rail uses (HomeScreen.kt tabs, HomeLayout.kt): Home, Tv, Movie,
// VideoLibrary, TravelExplore and Settings. Inline paths, so no icon font or extra request at start.
const ICONS = {
    forYou: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
    live: "M21 3H3c-1.11 0-2 .89-2 2v12c0 1.1.89 2 2 2h5v2h8v-2h5c1.1 0 1.99-.9 1.99-2L23 5c0-1.11-.9-2-2-2zm0 14H3V5h18v12z",
    movie: "M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z",
    series: "M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8 12.5v-9l6 4.5-6 4.5z",
    search: "M19.3 16.9c.4-.7.7-1.5.7-2.4 0-2.5-2-4.5-4.5-4.5S11 12 11 14.5s2 4.5 4.5 4.5c.9 0 1.7-.3 2.4-.7l3.2 3.2 1.4-1.4-3.2-3.2zm-3.8.1c-1.4 0-2.5-1.1-2.5-2.5s1.1-2.5 2.5-2.5 2.5 1.1 2.5 2.5-1.1 2.5-2.5 2.5zM12 20v2C6.48 22 2 17.52 2 12S6.48 2 12 2c4.84 0 8.87 3.44 9.8 8h-2.07c-.64-2.46-2.4-4.47-4.73-5.41V5c0 1.1-.9 2-2 2h-2v2c0 .55-.45 1-1 1H8v2h2v3H9l-4.79-4.79C4.08 10.79 4 11.38 4 12c0 4.41 3.59 8 8 8z",
    settings:
        "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
} satisfies Record<Tab, string>;

// Search sits above For you and Live TV, the first item under the mark, as on Android TV (Melvin, 2026-12-12).
const TABS: { tab: Tab; label: string }[] = [
    { tab: "search", label: t.search },
    { tab: "forYou", label: t.forYou },
    { tab: "live", label: t.live },
    { tab: "movie", label: t.movies },
    { tab: "series", label: t.shows },
    { tab: "settings", label: t.settings },
];

function RailIcon(props: { tab: Tab }) {
    return (
        <svg class="icon" viewBox="0 0 24 24" width={32} height={32} aria-hidden="true" focusable="false">
            <path fill="currentColor" d={ICONS[props.tab]} />
        </svg>
    );
}

/** The content's height inside the default overscan margin (16 dp × 2 px = 32 px top and bottom). */
const HEIGHT = 1080 - 2 * 32;

export function Home(props: { tab: Tab }) {
    useStore(profileId);
    const many = useStore(profiles).profiles.length > 1;
    const who = currentProfile();
    // A kids profile has no Settings, as on Android (profiles.md).
    const tabs = who?.kids ? TABS.filter((x) => x.tab !== "settings") : TABS;
    const tab = who?.kids && props.tab === "settings" ? "forYou" : props.tab;
    // Settings › Open on › Where I left off reopens the last of For you, Live TV, Movies and Shows.
    useEffect(() => rememberHomeTab(tab), [tab]);
    return (
        // The section puts the remote on its first item once its list is read (lists.tsx).
        <Screen class="home" noStart>
            <nav class="rail" aria-label="Tuned" data-region>
                <Brand />
                {tabs.map((x) => (
                    <button
                        key={x.tab}
                        type="button"
                        class={x.tab === tab ? "rail-item picked" : "rail-item"}
                        aria-current={x.tab === tab ? "page" : undefined}
                        data-focus
                        onFocus={(e) => {
                            if (x.tab === tab) return;
                            // Search is first on the rail, so a closed layer's focusStart can land there. Only switch
                            // when the remote moved from something still on the page — not a restore or a detached node.
                            const from = e.relatedTarget as Node | null;
                            if (!from || from === document.body || !from.isConnected) return;
                            setTab(x.tab);
                        }}
                        onClick={() => setTab(x.tab)}
                    >
                        <RailIcon tab={x.tab} />
                        {x.label}
                    </button>
                ))}
                {many && who ? (
                    // Switching profile is the rail's last item, so landing on it opens nothing; OK does.
                    <button
                        type="button"
                        class="rail-item who"
                        data-focus
                        aria-label={t.switchProfile}
                        onClick={() => open({ name: "profiles" })}
                    >
                        <Avatar profile={who} size={44} />
                        <span class="grow">{who.name}</span>
                    </button>
                ) : null}
            </nav>
            <main class="content" key={tab} data-region>
                {tab === "forYou" ? <LazyForYou height={HEIGHT} /> : null}
                {tab === "live" ? <LiveTv height={HEIGHT} /> : null}
                {tab === "movie" ? <Posters kind="movie" height={HEIGHT} /> : null}
                {tab === "series" ? <Posters kind="series" height={HEIGHT} /> : null}
                {tab === "search" ? <LazySearch height={HEIGHT} /> : null}
                {tab === "settings" ? <LazySettings height={HEIGHT} /> : null}
            </main>
        </Screen>
    );
}
