// Small pieces every screen uses: a focusable button, the spinner, a progress line with real numbers, the QR code and
// Tuned's mark and name in the upper left (tv.md › TvBrand).
import type { ComponentChildren } from "preact";
import type { Item } from "@tuned/shared";
import { useEffect, useRef, useState } from "preact/hooks";
import { focusStart } from "../focus.ts";
import { log } from "../log.ts";
import { t } from "../strings.ts";
import { px } from "./lists.tsx";

export function Button(props: {
    label: ComponentChildren;
    onClick: () => void;
    start?: boolean;
    disabled?: boolean;
    busy?: boolean;
    kind?: "primary" | "plain";
    id?: string;
    /** What a screen reader says, for a button whose label is a symbol. */
    ariaLabel?: string;
}) {
    return (
        <button
            type="button"
            id={props.id}
            class={`button ${props.kind ?? "plain"}`}
            data-focus
            data-start={props.start ? "" : undefined}
            disabled={props.disabled}
            aria-label={props.ariaLabel}
            aria-busy={props.busy ? "true" : undefined}
            onClick={() => !props.busy && props.onClick()}
        >
            {props.busy ? <Spinner small /> : null}
            <span>{props.label}</span>
        </button>
    );
}

export function Spinner(props: { small?: boolean }) {
    return <span class={props.small ? "spinner small" : "spinner"} role="progressbar" aria-label={t.loading} />;
}

/**
 * A picture that fades in once it has loaded rather than popping in (Melvin's "gets out of your way": nothing jumps).
 * Grid cells are reused by index, so a new address starts hidden again.
 */
export function FadeImg(props: { src: string; class?: string; width?: number; height?: number; onError: () => void }) {
    const [loaded, setLoaded] = useState(false);
    useEffect(() => setLoaded(false), [props.src]);
    return (
        <img
            class={`${props.class ?? ""} fade-in${loaded ? " loaded" : ""}`}
            src={props.src}
            alt=""
            loading="lazy"
            width={props.width}
            height={props.height}
            onLoad={() => setLoaded(true)}
            onError={props.onError}
        />
    );
}

/** A channel's logo, or its first two letters when it has none or the picture won't load. */
export function Logo(props: { item: Item; size: number }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [props.item.logo]);
    if (!props.item.logo || failed)
        return (
            <div class="logo none" style={{ width: px(props.size), height: px(props.size) }}>
                {props.item.name.slice(0, 2)}
            </div>
        );
    return <FadeImg class="logo" src={props.item.logo} width={props.size} height={props.size} onError={() => setFailed(true)} />;
}

/** Rows of channel shapes, gently pulsing, while a list is read: the screen's layout is there before its words are. */
export function ListSkeleton(props: { rows: number }) {
    return (
        <div class="skeleton-list" role="progressbar" aria-label={t.loading}>
            <div class="skeleton-chips" aria-hidden="true">
                <span class="skeleton chip-shape" />
                <span class="skeleton chip-shape" />
                <span class="skeleton chip-shape" />
            </div>
            {Array.from({ length: Math.max(1, props.rows) }, (_, i) => (
                <div key={i} class="skeleton-row" aria-hidden="true">
                    <span class="skeleton logo-shape" />
                    <span class="skeleton line-shape" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
                </div>
            ))}
        </div>
    );
}

/** Poster shapes in the grid's own columns while Movies or Shows are read. */
export function GridSkeleton(props: { columns: number; rows: number; cellHeight: number }) {
    return (
        <div class="skeleton-list" role="progressbar" aria-label={t.loading}>
            <div class="skeleton-chips" aria-hidden="true">
                <span class="skeleton chip-shape" />
                <span class="skeleton chip-shape" />
                <span class="skeleton chip-shape" />
            </div>
            <div class="skeleton-grid" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${props.columns}, 1fr)` }}>
                {Array.from({ length: props.columns * Math.max(1, props.rows) }, (_, i) => (
                    <div key={i} class="skeleton-cell" style={{ height: px(props.cellHeight) }}>
                        <span class="skeleton poster-shape" />
                        <span class="skeleton line-shape" />
                    </div>
                ))}
            </div>
        </div>
    );
}

/** A bar with what's done of the whole, when the whole is known; otherwise a moving bar. */
export function Bar(props: { done: number; total: number }) {
    const known = props.total > 0;
    const share = known ? Math.min(1, props.done / props.total) : 0;
    return (
        <div class={known ? "bar" : "bar unknown"} role="progressbar" aria-valuenow={known ? Math.round(share * 100) : undefined}>
            <div style={{ width: known ? `${share * 100}%` : "30%" }} />
        </div>
    );
}

/**
 * A QR code for the phone. The library is its own chunk, loaded only on the screens that show one, so a TV that's
 * already signed in never parses it at start; the box keeps its size while it loads.
 */
export function Qr(props: { text: string; size: number }) {
    const [svg, setSvg] = useState("");
    useEffect(() => {
        let live = true;
        void import("qrcode-generator")
            .then(({ default: qrcode }) => {
                const qr = qrcode(0, "M");
                qr.addData(props.text);
                qr.make();
                if (live) setSvg(qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }));
            })
            .catch((error: unknown) => log("Qr", String(error)));
        return () => {
            live = false;
        };
    }, [props.text]);
    return <div class="qr" style={{ width: `${props.size}px`, height: `${props.size}px` }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function Brand() {
    return (
        <div class="brand">
            <img src="./icon-512.png" alt="" width={44} height={44} />
            <span>Tuned</span>
        </div>
    );
}

/** A screen: inside the overscan margin, with the remote put on its likely choice when it opens. */
export function Screen(props: { children: ComponentChildren; class?: string; layer?: boolean; noStart?: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (props.noStart) return;
        const id = requestAnimationFrame(() => ref.current && focusStart(ref.current));
        return () => cancelAnimationFrame(id);
    }, []);
    return (
        <div ref={ref} class={`screen ${props.class ?? ""}`} data-layer={props.layer ? "" : undefined}>
            {props.children}
        </div>
    );
}
