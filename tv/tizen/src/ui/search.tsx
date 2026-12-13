// Search across channels, movies, shows and programme titles in the guide already on the TV (playlist.md › Whole-guide
// search). Matching uses `@tuned/shared/search` and `@tuned/shared/guide`'s searchGuideProgrammes: every word typed must
// start a word of the name or title. A programme on now plays its channel; a later one opens the guide grid on it.
// Voice fills the same box (tv-parity › Voice search): the remote mic through VoiceInteraction, or the mic beside the
// box through SpeechRecognition / the TV keyboard.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Item, Programme } from "@tuned/shared";
import { searchGuideProgrammes, type GuideSearchHit } from "@tuned/shared/guide";
import { search as searchItems } from "@tuned/shared/search";
import {
    favourites,
    guideByChannel,
    guideFocus,
    guideVersion,
    kindItems,
    libraryVersion,
    saveSettings,
    search,
    shows,
    visibleItems,
} from "../app.ts";
import { play } from "../player/controller.ts";
import { useStore } from "../state.ts";
import { language, t, timeOfDay } from "../strings.ts";
import { voiceQuery } from "../voice-state.ts";
import { LockBadge, lockWords } from "./lock-badge.tsx";
import { Logo, Spinner } from "./parts.tsx";
import { px } from "./lists.tsx";
import { open, setTab } from "./nav.ts";

const CHANNEL_LIMIT = 25;
const MOVIE_LIMIT = 25;
const SHOW_LIMIT = 25;

type GuideHit = GuideSearchHit<Item>;

type Row =
    { kind: "header"; label: string } | { kind: "channel"; item: Item } | { kind: "guide"; hit: GuideHit } | { kind: "title"; item: Item };

function guideWhen(hit: GuideHit, now: number): string {
    const onNow = hit.start <= now && hit.stop > now;
    if (onNow) return t.guideWhen(t.guideOnNow, hit.channel.name);
    const start = new Date(hit.start);
    const today = new Date(now);
    const at =
        start.toDateString() === today.toDateString()
            ? timeOfDay(hit.start)
            : start.toLocaleString(language, { weekday: "short", hour: "numeric", minute: "2-digit" });
    return t.guideWhen(at, hit.channel.name);
}

function openGuideHit(hit: GuideHit, now: number): void {
    if (hit.start <= now && hit.stop > now) {
        void play(hit.channel);
        return;
    }
    void saveSettings({ guideGrid: true });
    guideFocus.set({ channelId: hit.channel.id, start: hit.start });
    setTab("live");
}

export function Search(props: { height: number }) {
    const version = useStore(libraryVersion);
    const gVersion = useStore(guideVersion);
    const favs = useStore(favourites);
    const spoken = useStore(voiceQuery);
    const [all, setAll] = useState<Item[]>([]);
    const [guide, setGuide] = useState<Map<string, Programme[]>>(new Map());
    const [query, setQuery] = useState("");
    const [typed, setTyped] = useState("");
    const [now, setNow] = useState(Date.now());
    const [listening, setListening] = useState(false);
    // Mic shows once the voice chunk confirms a path (VoiceInteraction, SpeechRecognition, or TV keyboard).
    const [mic, setMic] = useState(false);

    useEffect(() => {
        let live = true;
        void Promise.all([kindItems("live"), kindItems("movie"), kindItems("series")]).then(([l, m, s]) => {
            if (live) setAll(visibleItems([...l, ...m, ...shows(s)]));
        });
        return () => {
            live = false;
        };
    }, [version]);
    useEffect(() => {
        let live = true;
        void guideByChannel().then((g) => live && setGuide(g));
        return () => {
            live = false;
        };
    }, [gVersion]);
    useEffect(() => {
        // Dictate / availability load with the voice chunk so SpeechRecognition stays out of first paint.
        let live = true;
        void import("../voice.ts").then((voice) => {
            if (live) setMic(voice.voiceSearchAvailable());
        });
        return () => {
            live = false;
        };
    }, []);
    useEffect(() => {
        if (!spoken.trim()) return;
        setTyped(spoken);
        setQuery(spoken);
        voiceQuery.set("");
    }, [spoken]);
    useEffect(() => {
        const id = setTimeout(() => setQuery(typed), 250);
        return () => clearTimeout(id);
    }, [typed]);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60_000);
        return () => clearInterval(timer);
    }, []);

    const applyVoice = (text: string) => {
        const said = text.trim();
        if (!said) return;
        setTyped(said);
        setQuery(said);
    };

    const startDictate = () => {
        if (listening) return;
        setListening(true);
        void import("../voice.ts").then((voice) => {
            voice.dictate(applyVoice, () => setListening(false));
        });
    };

    const rows = useMemo(() => {
        if (!query.trim()) return [] as Row[];
        const live = all.filter((i) => i.kind === "live");
        const movies = all.filter((i) => i.kind === "movie");
        const series = all.filter((i) => i.kind === "series");
        const channels = search(live, query).slice(0, CHANNEL_LIMIT);
        const guideHits = searchGuideProgrammes(
            query,
            live
                .filter((c) => c.tvgId)
                .map((c) => ({
                    channel: c,
                    guideId: c.tvgId!,
                    favourite: favs.has(c.id),
                    order: c.order,
                })),
            guide,
            now,
        );
        const filmRows = searchItems(movies, query, (i) => i.name, MOVIE_LIMIT);
        const showRows = searchItems(series, query, (i) => i.showName ?? i.name, SHOW_LIMIT);
        const out: Row[] = [];
        // Live TV, Movies and Shows first (same order as Android Search), then In the guide.
        if (channels.length) {
            out.push({ kind: "header", label: t.live });
            for (const item of channels) out.push({ kind: "channel", item });
        }
        if (filmRows.length) {
            out.push({ kind: "header", label: t.movies });
            for (const item of filmRows) out.push({ kind: "title", item });
        }
        if (showRows.length) {
            out.push({ kind: "header", label: t.shows });
            for (const item of showRows) out.push({ kind: "title", item });
        }
        if (guideHits.length) {
            out.push({ kind: "header", label: t.inGuide });
            for (const hit of guideHits) out.push({ kind: "guide", hit });
        }
        return out;
    }, [all, guide, query, favs, now]);

    const found = rows.some((r) => r.kind !== "header");
    const listHeight = props.height - 120;

    return (
        <div class="search">
            <div class="search-bar">
                {mic ? (
                    <button
                        type="button"
                        class="search-mic"
                        data-focus
                        data-start
                        aria-label={t.voiceSearch}
                        aria-busy={listening ? "true" : undefined}
                        title={t.voicePrompt}
                        onClick={startDictate}
                    >
                        {listening ? <Spinner small /> : <span aria-hidden="true">🎙</span>}
                    </button>
                ) : null}
                <input
                    class="field"
                    data-focus
                    data-start={mic ? undefined : ""}
                    type="search"
                    value={typed}
                    placeholder={t.searchHint}
                    aria-label={t.search}
                    onInput={(e) => setTyped((e.currentTarget as HTMLInputElement).value)}
                />
            </div>
            {query && !found ? <p class="empty">{t.noResults}</p> : null}
            <div class="search-results" style={{ height: px(listHeight), overflow: "auto" }}>
                {rows.map((row, index) => {
                    if (row.kind === "header")
                        return (
                            <div key={`h:${row.label}:${index}`} class="search-section" aria-hidden="true">
                                {row.label}
                            </div>
                        );
                    if (row.kind === "guide") {
                        const { hit } = row;
                        return (
                            <button
                                key={`g:${hit.channel.id}:${hit.start}:${hit.title}`}
                                type="button"
                                class="channel"
                                data-focus
                                aria-label={`${hit.title}, ${guideWhen(hit, now)}`}
                                onClick={() => openGuideHit(hit, now)}
                            >
                                <Logo item={hit.channel} size={52} />
                                <span class="name">{hit.title}</span>
                                <span class="muted">{guideWhen(hit, now)}</span>
                            </button>
                        );
                    }
                    const item = row.item;
                    const label = item.kind === "series" ? (item.showName ?? item.name) : item.name;
                    const kindName = item.kind === "live" ? t.live : item.kind === "movie" ? t.movies : t.shows;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            class="channel"
                            data-focus
                            aria-label={[label, kindName, lockWords(item)].filter(Boolean).join(", ")}
                            onClick={() =>
                                item.kind === "live"
                                    ? void play(
                                          item,
                                          all.filter((i) => i.kind === "live"),
                                      )
                                    : open(item.kind === "movie" ? { name: "movie", item } : { name: "show", item })
                            }
                        >
                            <Logo item={item} size={52} />
                            <span class="name">{label}</span>
                            <LockBadge item={item} />
                            <span class="muted">{kindName}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
