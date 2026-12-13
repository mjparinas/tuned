// Quiet source picker at Play: quality copies and other on-device playlists. One stream only — picking a row plays
// (after a playlist switch when needed). Never a preview (docs/decisions/playlist.md › Unified library).
import { sourceLabel, type LibrarySource } from "@tuned/shared/library-copies";
import { LIBRARY_COPIES_WORDS } from "@tuned/shared/library-copies-strings";
import * as React from "react";
import { Text, View } from "react-native";
import type { AppModel } from "../app/model";
import { Button } from "./parts";
import { language, t } from "./strings";
import { colours, SAFE, useDp } from "./theme";

export function SourcePicker({ model, sources }: { model: AppModel; sources: readonly LibrarySource[] }) {
    const dp = useDp();
    const words = LIBRARY_COPIES_WORDS[language];
    return (
        <View
            style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: colours.scrim,
                justifyContent: "center",
                alignItems: "center",
                paddingHorizontal: dp(SAFE.side + 24),
                paddingVertical: dp(SAFE.top + 16),
            }}
        >
            <View
                style={{
                    backgroundColor: colours.card,
                    borderRadius: dp(14),
                    padding: dp(24),
                    gap: dp(14),
                    minWidth: dp(460),
                    maxWidth: dp(640),
                }}
            >
                <Text style={{ color: colours.text, fontSize: dp(24), fontWeight: "700" }}>{words.playFrom}</Text>
                <View style={{ gap: dp(10) }}>
                    {sources.map((source, index) => (
                        <Button
                            key={`${source.playlistId ?? "active"}|${source.itemId}|${source.picture}`}
                            label={sourceLabel(source, words.quality, source.name)}
                            filled={index === 0}
                            start={index === 0}
                            onPress={() => void model.pickPlaySource(source)}
                        />
                    ))}
                </View>
                <Button label={t.cancel} onPress={() => model.dismissPlaySources()} />
            </View>
        </View>
    );
}
