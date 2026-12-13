// Genres sheet on Movies and Shows (docs/decisions/playlist.md › Genre filters). Multi-select chips; remote starts on
// the first genre. Choices apply at once through AppModel.setTitleGenres.
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { GENRE_WORDS, genresChipLabel } from "@tuned/shared/genre-strings";
import { TITLE_GENRES, type TitleGenre } from "@tuned/shared/title-genre";
import type { AppModel, State } from "../app/model";
import { Focusable, Screen } from "./parts";
import { language } from "./strings";
import { colours, useDp } from "./theme";

const words = () => GENRE_WORDS[language];

export function genresChipLabelFor(chosen: readonly TitleGenre[]): string {
    return genresChipLabel(chosen, words());
}

export function GenreFiltersPanel(props: { model: AppModel; state: State; kind: "movies" | "shows"; onClose: () => void }) {
    const { model, kind, onClose } = props;
    const dp = useDp();
    const w = words();
    const chosen = model.titleGenres(kind);
    const set = new Set(chosen);
    const toggle = (genre: TitleGenre) => {
        const next = new Set(set);
        if (next.has(genre)) next.delete(genre);
        else next.add(genre);
        model.setTitleGenres(
            kind,
            TITLE_GENRES.filter((g) => next.has(g)),
        );
    };
    return (
        <Screen>
            <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12), marginBottom: dp(16) }}>
                <Text style={{ flex: 1, color: colours.text, fontSize: dp(28), fontWeight: "700" }}>{w.title}</Text>
                {chosen.length ? <Chip label={w.clear} selected={false} onPress={() => model.setTitleGenres(kind, [])} /> : null}
                <Chip label={w.done} selected onPress={onClose} />
            </View>
            <Text style={{ color: colours.muted, fontSize: dp(15), marginBottom: dp(12) }}>{w.hint}</Text>
            <ScrollView contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: dp(10), paddingBottom: dp(24) }}>
                {TITLE_GENRES.map((genre, i) => (
                    <Chip key={genre} label={w.genre(genre)} selected={set.has(genre)} onPress={() => toggle(genre)} start={i === 0} />
                ))}
            </ScrollView>
        </Screen>
    );
}

function Chip(props: { label: string; selected: boolean; onPress: () => void; start?: boolean }) {
    const dp = useDp();
    return (
        <Focusable
            onPress={props.onPress}
            start={props.start}
            accessibilityRole="button"
            accessibilityLabel={props.label}
            accessibilityState={{ selected: props.selected }}
            style={{
                paddingHorizontal: dp(16),
                paddingVertical: dp(10),
                borderRadius: dp(8),
                backgroundColor: props.selected ? colours.primarySoft : colours.card,
            }}
        >
            {() => <Text style={{ color: colours.text, fontSize: dp(16) }}>{props.label}</Text>}
        </Focusable>
    );
}
