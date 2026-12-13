// One poster card: shared by Movies/Shows, For you and details, in its own file so Live TV and the poster grids can
// leave the first-paint chunk now that Home opens on For you (scripts/check-build.mjs).
import { useState } from "preact/hooks";
import { core, type Item } from "@tuned/shared";
import { t } from "../strings.ts";
import { FadeImg } from "./parts.tsx";

export function Poster(props: { item: Item; watched?: boolean; subtitle?: string | null; progress?: number | null }) {
    const [failed, setFailed] = useState(false);
    const full = props.item.kind === "series" ? (props.item.showName ?? props.item.name) : props.item.name;
    // "The Long Field (2021)" shows as its name, with the year beside it.
    const found = props.item.year ?? core.yearInName(full);
    const name = full.replace(/\s*[([]((19|20)\d{2})[)\]]\s*$/, "") || full;
    const year = found ? ` · ${found}` : "";
    return (
        <div class="poster">
            <div class="poster-art">
                {props.item.logo && !failed ? (
                    <FadeImg src={props.item.logo} onError={() => setFailed(true)} />
                ) : (
                    <div class="poster-none">{name}</div>
                )}
                {props.watched ? (
                    <span class="poster-watched" aria-label={t.watched}>
                        ✓
                    </span>
                ) : null}
                {props.progress != null && props.progress > 0 ? (
                    // Continue watching: how far in, as Android's poster shows it.
                    <div class="poster-progress" aria-hidden="true">
                        <div style={{ transform: `scaleX(${Math.min(1, props.progress)})` }} />
                    </div>
                ) : null}
            </div>
            <div class="poster-name">
                {name}
                <span class="muted">{year}</span>
            </div>
            {props.subtitle ? <div class="poster-sub muted">{props.subtitle}</div> : null}
        </div>
    );
}
