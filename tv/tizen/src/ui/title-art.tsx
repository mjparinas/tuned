// A film's or show's name on its page: TMDB's title logo (clearlogo) when there is one, otherwise the name in text, as
// Android's TitleArt does (player.md). The text stays in the heading until the logo has drawn, so a slow or missing logo
// leaves the name as text and the page never waits on it; with a logo known the heading keeps the logo's height from
// the start, so nothing jumps when it arrives. Screen readers read the name either way.
import { useEffect, useState } from "preact/hooks";

export function TitleArt(props: { title: string; logo: string | null | undefined }) {
    const [drawn, setDrawn] = useState(false);
    useEffect(() => setDrawn(false), [props.logo]);
    const logo = props.logo || null;
    return (
        <h1 class={logo ? "title-art has-logo" : "title-art"}>
            {logo ? (
                <img
                    class={drawn ? "title-logo drawn" : "title-logo"}
                    src={logo}
                    alt=""
                    onLoad={() => setDrawn(true)}
                    onError={() => setDrawn(false)}
                />
            ) : null}
            <span class={drawn ? "title-text behind-logo" : "title-text"}>{props.title}</span>
        </h1>
    );
}
