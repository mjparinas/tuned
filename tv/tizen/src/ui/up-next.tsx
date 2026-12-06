// The Next episode countdown at the end of an episode, when Settings › Auto-play next episode is on: "Next episode in
// 8", the episode's real name (TMDB's, from the device's cache first), Play now with the remote on it, and Cancel. It
// shows on its own, without the banner, and plays when it reaches 0 (player.md › Next episode, as Android's Up next).
import { useEffect, useRef, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { focus } from "../focus.ts";
import { cancelUpNext, playUpNextNow } from "../player/controller.ts";
import { t } from "../strings.ts";
import { tmdb } from "../tmdb-client.ts";
import { Button } from "./parts.tsx";

/** The playlist's own episode name with the show and "S1 E2" taken off, else "Episode 2" (as the show page does). */
export function plainEpisodeName(item: Item): string {
    const show = item.showName ?? "";
    const rest = (show ? item.name.replace(show, "") : item.name)
        .replace(/\bS\d{1,2}\s*E\d{1,3}\b/i, "")
        .replace(/^[\s\-–:|.]+|[\s\-–:|.]+$/g, "");
    return rest || t.episodeNumber(item.episode);
}

export function UpNext(props: { item: Item; at: number }) {
    const box = useRef<HTMLDivElement>(null);
    const [now, setNow] = useState(Date.now());
    const [name, setName] = useState<string | null>(null);
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 250);
        requestAnimationFrame(() => focus(box.current?.querySelector<HTMLElement>("[data-start]")));
        return () => clearInterval(id);
    }, []);
    // Real names over numbers: TMDB's episode name, read from the device's cache when the show page already asked.
    useEffect(() => {
        const next = props.item;
        setName(null);
        if (!tmdb.enabled) return;
        let live = true;
        void tmdb
            .details("show", next.showName ?? next.name, next.year)
            .then((found) => (found ? tmdb.season(found.tmdbId, next.season) : []))
            .then((list) => {
                const found = list.find((info) => info.episode === next.episode)?.name;
                if (live && found) setName(found);
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [props.item.id]);
    const left = Math.max(0, Math.ceil((props.at - now) / 1000));
    return (
        <div ref={box} class="up-next" role="status" aria-live="polite">
            <p class="up-next-count">{t.upNextIn(left)}</p>
            <h2 class="up-next-name">{name ?? plainEpisodeName(props.item)}</h2>
            {props.item.showName ? <p class="muted">{props.item.showName}</p> : null}
            <div class="buttons" data-row>
                <Button start kind="primary" label={t.playNow} onClick={() => playUpNextNow()} />
                <Button label={t.cancel} onClick={() => cancelUpNext()} />
            </div>
        </div>
    );
}
