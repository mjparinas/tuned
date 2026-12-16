// An M3U playlist read in pieces as it downloads (`feed`, then `end`), since React Native's fetch can't stream a body.
// It keeps what Live TV needs (the name, the group, the logo, the guide id and the link) and sorts movies and episodes
// (an Xtream /movie/ or /series/ path, or a file extension) into Movies and Shows, an episode going to its show by the
// name before "S01E02". Episodes are not hung on the show: they come back as `deferredEpisodes`, one stand-in per show,
// the same split as Android's `deferred_episodes` (`@tuned/shared/lazy`). A port of the parts of core/M3uParser.kt and
// core/Classifier.kt the stick uses.
import type { Hiding } from "@tuned/shared/filters";
import { DEFAULT_IMPORT_HIDING, hiddenAtImport } from "@tuned/shared/lazy";
import type { CatchUp } from "@tuned/shared/guide";
import type { Category, Channel, Episode, Title } from "./models";

const ATTR = /([a-zA-Z0-9-]+)="([^"]*)"/g;
const VOD = /\/(movie|series)\/|\.(mp4|mkv|avi|mov|m4v|wmv|flv)(\?|$)/i;
const EPISODE = /^(.*?)[\s\-–:|.]*\bS(\d{1,2})\s*E(\d{1,3})\b(.*)$/i;
const YEAR = /\((19\d\d|20\d\d)\)/;

export class M3uReader {
    private rest = "";
    private pending: {
        name: string;
        group: string;
        logo: string | null;
        guideId?: string;
        number?: number;
        catchUp?: CatchUp;
    } | null = null;
    /** The `#EXTM3U` line's attributes: a guide link (`url-tvg`) and catch-up every channel shares. */
    private header: Record<string, string> = {};
    /** The guide the `#EXTM3U` line names, if any. */
    guideUrl: string | undefined;
    private groups = new Map<string, Category>();
    private movieGroups = new Map<string, Category>();
    private showGroups = new Map<string, Category>();
    private showsByName = new Map<string, Title>();
    private deferred = new Map<string, Episode[]>();
    readonly channels: Channel[] = [];
    readonly movies: Title[] = [];
    /** Lines read, so a broken file can be told apart from an empty one. */
    lines = 0;
    sawHeader = false;

    constructor(private readonly hiding: Hiding = DEFAULT_IMPORT_HIDING) {}

    feed(text: string): void {
        const all = this.rest + text;
        const cut = all.lastIndexOf("\n");
        if (cut < 0) {
            this.rest = all;
            return;
        }
        this.rest = all.slice(cut + 1);
        for (const line of all.slice(0, cut).split("\n")) this.line(line);
    }

    end(): {
        categories: Category[];
        channels: Channel[];
        movieCategories: Category[];
        showCategories: Category[];
        movies: Title[];
        shows: Title[];
        /** Episodes held until the show is opened, keyed by the stand-in's id. */
        deferredEpisodes: Record<string, Episode[]>;
    } {
        if (this.rest) this.line(this.rest);
        this.rest = "";
        const deferredEpisodes: Record<string, Episode[]> = {};
        for (const [id, episodes] of this.deferred) {
            deferredEpisodes[id] = episodes.slice().sort((a, b) => a.season - b.season || a.episode - b.episode);
        }
        return {
            categories: [...this.groups.values()],
            channels: this.channels,
            movieCategories: [...this.movieGroups.values()],
            showCategories: [...this.showGroups.values()],
            movies: this.movies,
            shows: [...this.showsByName.values()],
            deferredEpisodes,
        };
    }

    private category(groups: Map<string, Category>, name: string, prefix: string): Category {
        let category = groups.get(name);
        if (!category) {
            category = { id: `${prefix}${groups.size}`, name };
            groups.set(name, category);
        }
        return category;
    }

    /** A movie, or an episode of the show named before its "S01E02". The episode is deferred, not stored on the show. */
    private vod(entry: { name: string; group: string; logo: string | null } | null, url: string): void {
        const name = entry?.name || "";
        const group = entry?.group || "Other";
        if (hiddenAtImport(group, name, this.hiding)) return;
        const episode = EPISODE.exec(name);
        if (episode || /\/series\//i.test(url)) {
            const showName = (episode?.[1] ?? name).trim() || name;
            if (!showName) return;
            let show = this.showsByName.get(showName);
            if (!show) {
                show = {
                    id: `s:${showName}`,
                    kind: "show",
                    name: showName,
                    categoryId: this.category(this.showGroups, group, "s").id,
                    poster: entry?.logo ?? null,
                    year: Number(YEAR.exec(showName)?.[1]) || null,
                    rating: null,
                };
                this.showsByName.set(showName, show);
            }
            const list = this.deferred.get(show.id) ?? [];
            const rest = (episode?.[4] ?? "").replace(/^[\s\-–:|.]+|[\s\-–:|.]+$/g, "").trim();
            list.push({
                id: `e${this.lines}`,
                season: Number(episode?.[2]) || 1,
                episode: Number(episode?.[3]) || list.length + 1,
                name: rest || null,
                rawName: name,
                url,
            });
            this.deferred.set(show.id, list);
            return;
        }
        if (!name) return;
        this.movies.push({
            id: `m${this.movies.length + 1}:${name}`,
            kind: "movie",
            name,
            categoryId: this.category(this.movieGroups, group, "m").id,
            poster: entry?.logo ?? null,
            year: Number(YEAR.exec(name)?.[1]) || null,
            rating: null,
            url,
        });
    }

    private line(raw: string): void {
        const line = raw.replace(/^﻿/, "").trim();
        if (!line) return;
        this.lines++;
        if (line.startsWith("#EXTM3U")) {
            this.sawHeader = true;
            for (const m of line.matchAll(ATTR)) this.header[m[1].toLowerCase()] = m[2];
            const guide = (this.header["url-tvg"] ?? this.header["x-tvg-url"] ?? "").split(",")[0].trim();
            if (/^https?:\/\//i.test(guide)) this.guideUrl = guide;
            return;
        }
        if (line.startsWith("#EXTINF")) {
            const comma = this.commaAfterAttributes(line);
            const attrs: Record<string, string> = {};
            for (const m of line.slice(0, comma).matchAll(ATTR)) attrs[m[1].toLowerCase()] = m[2];
            const name = (line.slice(comma + 1).trim() || attrs["tvg-name"] || "").trim();
            const number = Number(attrs["tvg-chno"] ?? attrs["channel-number"]);
            this.pending = {
                name,
                group: (attrs["group-title"] ?? "").trim(),
                logo: /^https?:\/\//.test(attrs["tvg-logo"] ?? "") ? attrs["tvg-logo"] : null,
                guideId: attrs["tvg-id"] || undefined,
                number: Number.isFinite(number) && number > 0 ? number : undefined,
                catchUp: m3uCatchUp(attrs, this.header),
            };
            return;
        }
        if (line.startsWith("#EXTGRP:") && this.pending && !this.pending.group) {
            this.pending.group = line.slice(8).trim();
            return;
        }
        if (line.startsWith("#")) return;
        const entry = this.pending;
        this.pending = null;
        if (!/^(https?|rtmp|rtsp|udp):\/\//i.test(line)) return;
        if (VOD.test(line)) return this.vod(entry, line);
        const group = entry?.group || "Other";
        const channelName = entry?.name || `Channel ${this.channels.length + 1}`;
        if (hiddenAtImport(group, channelName, this.hiding)) return;
        const category = this.category(this.groups, group, "g");
        const position = this.channels.length + 1;
        this.channels.push({
            id: `${position}:${channelName}`,
            name: channelName,
            number: entry?.number ?? position,
            categoryId: category.id,
            logo: entry?.logo ?? null,
            url: line,
            guideId: entry?.guideId,
            ...(entry?.catchUp ? { catchUp: entry.catchUp } : {}),
        });
    }

    /** The comma that ends the attributes: the first one outside quotes. */
    private commaAfterAttributes(line: string): number {
        let quoted = false;
        for (let i = 0; i < line.length; i++) {
            const c = line[i];
            if (c === '"') quoted = !quoted;
            else if (c === "," && !quoted) return i;
        }
        return line.length;
    }
}

const MODES = new Set(["default", "append", "shift", "flussonic", "xc"]);
const ALIASES: Record<string, CatchUp["mode"]> = {
    timeshift: "shift",
    fs: "flussonic",
    "flussonic-hls": "flussonic",
    "flussonic-ts": "flussonic",
    flussonic_hls: "flussonic",
    flussonic_ts: "flussonic",
    xtream: "xc",
};

/** A channel's catch-up from its `catchup`, `catchup-days` and `catchup-source`, or the header's (core/CatchUp.kt). */
export function m3uCatchUp(attrs: Record<string, string>, header: Record<string, string>): CatchUp | undefined {
    const read = (...keys: string[]) => {
        for (const k of keys) if (attrs[k]?.trim()) return attrs[k];
        for (const k of keys) if (header[k]?.trim()) return header[k];
        return undefined;
    };
    const source = read("catchup-source");
    const daysText = read("catchup-days", "timeshift", "tvg-rec");
    const named = read("catchup", "catchup-type")?.trim().toLowerCase();
    let mode: CatchUp["mode"] | undefined;
    if (named !== undefined) mode = ALIASES[named] ?? (MODES.has(named) ? (named as CatchUp["mode"]) : undefined);
    else if (source) mode = "default";
    else if (attrs["timeshift"]?.trim()) mode = "shift";
    if (!mode || ((mode === "default" || mode === "append") && !source)) return undefined;
    const parsed = Number.parseInt(daysText?.trim() ?? "", 10);
    // "3.0" is 3. A named 0 (or "0.0") turns catch-up off, even when the playlist header turned it on.
    // Missing, or not a number, is Kodi's 5 days, never more than 7.
    if (daysText != null && daysText.trim() !== "" && Number.isFinite(parsed) && parsed <= 0) return undefined;
    return { mode, days: Math.min(parsed > 0 ? parsed : 5, 7), source: source ?? null };
}
