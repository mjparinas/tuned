// Quiet source picker at Play: quality copies and other on-device playlists. One stream only — picking a row plays
// (after a playlist switch when needed). Never a preview (docs/decisions/playlist.md › Unified library).
import { sourceLabel, type LibrarySource } from "@tuned/shared/library-copies";
import { LIBRARY_COPIES_WORDS } from "@tuned/shared/library-copies-strings";
import { language } from "../strings.ts";
import { useKeys } from "./nav.ts";
import { Button, Screen } from "./parts.tsx";

const words = LIBRARY_COPIES_WORDS[language];

export function SourcePicker(props: { sources: readonly LibrarySource[]; onPick: (source: LibrarySource) => void; onClose: () => void }) {
    useKeys((press) => {
        if (press.action !== "back") return false;
        props.onClose();
        return true;
    });
    return (
        <div class="dialog-backdrop">
            <Screen class="dialog source-picker" layer>
                <h2>{words.playFrom}</h2>
                <div class="buttons" style={{ flexDirection: "column", alignItems: "stretch" }}>
                    {props.sources.map((source, index) => (
                        <Button
                            key={`${source.playlistId ?? "active"}|${source.itemId}|${source.picture}`}
                            kind={index === 0 ? "primary" : undefined}
                            start={index === 0}
                            label={sourceLabel(source, words.quality, source.name)}
                            onClick={() => props.onPick(source)}
                        />
                    ))}
                </div>
            </Screen>
        </div>
    );
}
