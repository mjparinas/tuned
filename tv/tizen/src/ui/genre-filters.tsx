// Genres chip and sheet on Movies and Shows (docs/decisions/playlist.md › Genre filters): several genres at once, a
// title kept only when it is in all of them. Matches Android's GenreFilters; remote-safe dialog with start focus.
import { GENRE_WORDS, genresChipLabel, type GenreWords } from "@tuned/shared/genre-strings";
import { TITLE_GENRES, type TitleGenre } from "@tuned/shared/title-genre";
import { language } from "../strings.ts";
import { Button, Screen } from "./parts.tsx";

const words = (): GenreWords => GENRE_WORDS[language];

export function GenresChip(props: { chosen: readonly TitleGenre[]; onOpen: () => void; onClear: () => void }) {
    const w = words();
    const empty = props.chosen.length === 0;
    const label = genresChipLabel(props.chosen, w);
    return (
        <button type="button" class={empty ? "chip" : "chip picked"} data-focus onClick={props.onOpen}>
            {label}
            {!empty ? (
                <span
                    class="count"
                    role="button"
                    tabIndex={0}
                    data-focus
                    aria-label={w.clear}
                    onClick={(e) => {
                        e.stopPropagation();
                        props.onClear();
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            e.stopPropagation();
                            props.onClear();
                        }
                    }}
                >
                    ×
                </span>
            ) : null}
        </button>
    );
}

export function GenresSheet(props: { chosen: readonly TitleGenre[]; onChange: (next: TitleGenre[]) => void; onClose: () => void }) {
    const w = words();
    const chosen = new Set(props.chosen);
    const toggle = (genre: TitleGenre) => {
        const next = new Set(chosen);
        if (next.has(genre)) next.delete(genre);
        else next.add(genre);
        props.onChange(TITLE_GENRES.filter((g) => next.has(g)));
    };
    return (
        <div class="dialog-backdrop">
            <Screen class="dialog live-filters" layer>
                <div class="dialog-head" data-row>
                    <h2>{w.title}</h2>
                    {props.chosen.length ? <Button label={w.clear} onClick={() => props.onChange([])} /> : null}
                    <Button kind="primary" label={w.done} onClick={props.onClose} />
                </div>
                <div class="live-filters-body">
                    <p class="muted">{w.hint}</p>
                    <div class="chips" data-row>
                        {TITLE_GENRES.map((genre, i) => (
                            <button
                                key={genre}
                                type="button"
                                class={chosen.has(genre) ? "chip picked" : "chip"}
                                data-focus
                                data-start={i === 0 ? "" : undefined}
                                onClick={() => toggle(genre)}
                            >
                                {w.genre(genre)}
                            </button>
                        ))}
                    </div>
                </div>
            </Screen>
        </div>
    );
}
