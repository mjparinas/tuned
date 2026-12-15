// What the simulator's screens read from the practice data (docs/decisions/website.md#the-simulator-2026-12-14): the
// guide around now, what's on each channel, sorting and filtering, and search. No DOM here.
import { CHANNEL, CHANNELS, EVENTS, FILM, FILMS, GUIDE, PEOPLE, SHOW, SHOWS } from "./data.js";

/** The top of the current half hour, which the practice guide is laid out from. */
export function base(now = new Date()) {
    const d = new Date(now);
    d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
    return d;
}

/** A channel's programmes as { start, end, title, kind, i }. */
export function programmes(ch, now = new Date()) {
    const b = base(now).getTime();
    return (GUIDE[ch.guide] ?? []).map(([off, len, title, kind], i) => ({
        start: new Date(b + off * 60_000),
        end: new Date(b + (off + len) * 60_000),
        title,
        kind,
        i,
    }));
}

/** What's on a channel now, and how far through it is (0 to 1). */
export function onNow(ch, now = new Date()) {
    const p = programmes(ch, now).find((x) => x.start <= now && x.end > now);
    if (!p) return null;
    return { ...p, pct: (now - p.start) / (p.end - p.start) };
}

export const next = (ch, now = new Date()) => programmes(ch, now).find((x) => x.start > now) ?? null;

/** Channels a profile can see: a kids profile sees only kids' channels; hidden channels never show. */
export function visibleChannels(s) {
    const kids = s.profile === "kids";
    return CHANNELS.filter((c) => !s.hidden.has(`c${c.id}`) && (!kids || c.topic === "Kids"));
}

/** Live TV after the chip and the quick filters, as LiveFilters reads the saved tags. */
export function liveList(s, now = new Date()) {
    let list = visibleChannels(s);
    const chip = s.liveChip;
    if (chip === "favs") list = list.filter((c) => s.favs.has(`c${c.id}`));
    else if (chip === "recent") list = [7, 4, 1].map((id) => CHANNEL[id]).filter((c) => list.includes(c));
    else if (chip.startsWith("list:"))
        list = (s.lists[chip.slice(5)] ?? []).map((k) => CHANNEL[Number(k.slice(1))]).filter((c) => c && list.includes(c));
    else if (chip.startsWith("group:")) list = list.filter((c) => c.group === chip.slice(6));
    const q = s.quick;
    const topics = ["Sports", "PPV and events", "News", "Kids", "Documentaries", "Music"].filter((t) => q.has(t));
    if (topics.length) list = list.filter((c) => topics.includes(c.topic));
    const qualities = ["4K", "FHD", "HD", "SD"].filter((t) => q.has(t));
    if (qualities.length) list = list.filter((c) => qualities.includes(c.q));
    if (q.has("Has guide")) list = list.filter((c) => c.guide);
    if (q.has("Catch-up")) list = list.filter((c) => c.catchup);
    if (q.has("Sports on now")) list = list.filter((c) => onNow(c, now)?.kind === "sport");
    return list;
}

/** Live TV's groups, in the order Settings › Order groups keeps, pinned first. */
export const GROUPS = [...new Set(CHANNELS.map((c) => c.group))];

/** Movies after the language and genre chips, in the chosen order. */
export function sortTitles(s, items) {
    let list = items.filter((x) => (s.profile === "kids" ? x.kids : true));
    if (s.lang !== "All languages") list = list.filter((x) => x.lang === s.lang);
    if (s.genres.size) list = list.filter((x) => [...s.genres].every((g) => x.genres.includes(g)));
    const by = {
        Newest: (a, b) => (a.added ?? 0) - (b.added ?? 0),
        Year: (a, b) => b.year - a.year,
        Rating: (a, b) => b.rating - a.rating,
        "A to Z": (a, b) => a.title.localeCompare(b.title),
    }[s.sort];
    return [...list].sort(by);
}

export const allGenres = (items) => [...new Set(items.flatMap((x) => x.genres))].sort();

/** Search everything: channels, films, shows, people and programmes in the guide. */
export function search(s, q, now = new Date()) {
    const t = q.trim().toLowerCase();
    if (!t) return null;
    const has = (x) => x.toLowerCase().includes(t);
    const channels = visibleChannels(s).filter((c) => has(c.name));
    const films = FILMS.filter((f) => has(f.title) || f.genres.some(has));
    const shows = SHOWS.filter((x) => has(x.title) || x.genres.some(has));
    const people = Object.entries(PEOPLE)
        .filter(([, p]) => has(p.name))
        .map(([id, p]) => ({ id, ...p }));
    const guide = [];
    for (const c of visibleChannels(s)) for (const p of programmes(c, now)) if (has(p.title) && p.end > now) guide.push({ ch: c, p });
    const other = s.searchAll
        ? [
              { name: "Harbour News HD", from: "Cottage" },
              { name: "Harbour Town", from: "Home server" },
          ].filter((x) => has(x.name))
        : [];
    return { channels, films, shows, people, guide: guide.slice(0, 8), other };
}

/** Continue watching: a film part-watched and the next episode of a show. */
export function continueWatching(s) {
    const out = [];
    for (const [k, v] of Object.entries(s.progress)) {
        if (v <= 0 || v >= 0.97) continue;
        if (FILM[k]) out.push({ kind: "film", id: k, item: FILM[k], label: FILM[k].title, progress: v });
        else {
            const [sid, season, ep] = k.split(":");
            const show = SHOW[sid];
            if (show)
                out.push({
                    kind: "episode",
                    id: sid,
                    season: +season,
                    ep: +ep,
                    item: show,
                    label: `${show.title} · S${+season + 1} E${+ep + 1}`,
                    progress: v,
                });
        }
    }
    return out.filter((x) => (s.profile === "kids" ? x.item.kids : true));
}

export const eventChannels = (e) => e.channels.map((id) => CHANNEL[id]);
export const eventById = (id) => EVENTS.find((e) => e.id === id);
