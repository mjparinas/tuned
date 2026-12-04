// Settings › Countries and languages, as on Android TV (docs/decisions/playlist.md › Languages): one switch per language
// first, then one per country A to Z with how many streams it has, No country last, and a search box that filters both
// as it's typed. Turning one off hides its channels, movies and shows everywhere, search and the guide included, and
// syncs as `hidden_regions` with the account, so the phone and every TV hide the same.
import { languageDisplayName, regionDisplayName, regionRows } from "@tuned/shared/region-names";
import { NO_COUNTRY, setLanguageShown, setRegionShown } from "@tuned/shared/regions";
import * as React from "react";
import { FlatList, Text, TextInput, View } from "react-native";
import type { AppModel, State } from "../app/model";
import { Brand, Button, Focusable, Screen } from "./parts";
import { locale, t } from "./strings";
import { useColours, useDp } from "./theme";

type Row =
    | { kind: "head"; key: string; text: string }
    | { kind: "note"; key: string; text: string }
    | { kind: "switch"; key: string; label: string; summary: string; on: boolean; onChange: (on: boolean) => void };

/** What Settings › Countries and languages hides, in a few words, as Android's row says it. */
export function regionsSummary(hidden: readonly string[]): string {
    const none = hidden.includes(NO_COUNTRY);
    const countries = hidden.filter((tag) => tag !== NO_COUNTRY).length;
    if (!countries) return none ? t.regionsOtherHidden : t.regionsNoneHidden;
    return none ? t.regionsCountriesAndOtherHidden(countries) : t.regionsCountriesHidden(countries);
}

export function RegionsScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const colours = useColours();
    const [query, setQuery] = React.useState("");
    const [focused, setFocused] = React.useState(false);
    const hidden = state.prefs.hiddenRegions;
    const counts = React.useMemo(() => model.regionCounts(), [model, state.lineup, state.library]);
    const where = locale() || "en";
    const rows = React.useMemo(
        () =>
            regionRows(
                counts,
                hidden,
                {
                    region: (tag) => regionDisplayName(tag, where),
                    language: (code) => t.languageNames[code] ?? languageDisplayName(code, where),
                    none: t.regionsOther,
                },
                query,
            ),
        [counts, hidden, query, where],
    );
    const save = (next: string[]) => void model.setPrefs({ hiddenRegions: next });
    const list: Row[] = [];
    const q = query.trim();
    if (!q) list.push({ kind: "note", key: "help", text: t.regionsHelp });
    if (q && !rows.languages.length && !rows.countries.length) list.push({ kind: "note", key: "nothing", text: t.regionsNothing(q) });
    if (rows.languages.length) list.push({ kind: "head", key: "h:lang", text: t.regionsLanguages });
    for (const lang of rows.languages) {
        list.push({
            kind: "switch",
            key: `lang:${lang.code}`,
            label: lang.name,
            on: lang.on,
            summary: lang.partial
                ? t.regionsLanguagePartial(lang.shown.join(", "), t.regionsStreams(lang.streams))
                : `${lang.countries.join(", ")} · ${t.regionsStreams(lang.streams)}`,
            onChange: (on) => save(setLanguageShown(hidden, lang.tags, on)),
        });
    }
    if (rows.languages.length && rows.countries.length) list.push({ kind: "head", key: "h:countries", text: t.regionsCountries });
    for (const country of rows.countries) {
        const none = country.tag === NO_COUNTRY;
        list.push({
            kind: "switch",
            key: country.tag,
            label: none ? country.name : `${country.name} (${country.tag})`,
            on: country.on,
            summary: none ? t.regionsOtherSummary(t.regionsStreams(country.streams)) : t.regionsStreams(country.streams),
            onChange: (on) => save(setRegionShown(hidden, country.tag, on)),
        });
    }

    return (
        <Screen>
            <View style={{ flexDirection: "row", alignItems: "center", gap: dp(16), marginBottom: dp(12) }}>
                <Brand />
                <Text style={{ flex: 1, color: colours.text, fontSize: dp(22), fontWeight: "600" }}>{t.regionsTitle}</Text>
                <Button label={t.regionsShowAll} onPress={() => save([])} />
                <Button label={t.regionsHideAll} onPress={() => save(rows.all)} />
                <Button label={t.back} start onPress={() => model.go("settings")} />
            </View>
            <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t.regionsSearch}
                placeholderTextColor={colours.muted}
                accessibilityLabel={t.regionsSearch}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={{
                    height: dp(48),
                    borderRadius: dp(12),
                    paddingHorizontal: dp(16),
                    marginBottom: dp(12),
                    backgroundColor: colours.card,
                    color: colours.text,
                    fontSize: dp(17),
                    borderWidth: dp(2),
                    borderColor: focused ? colours.focus : "transparent",
                }}
            />
            <FlatList
                data={list}
                keyExtractor={(row) => row.key}
                contentContainerStyle={{ gap: dp(8), paddingBottom: dp(24) }}
                renderItem={({ item }) => {
                    if (item.kind === "head")
                        return (
                            <Text
                                style={{ color: colours.text, fontSize: dp(18), fontWeight: "600", marginTop: dp(8) }}
                                accessibilityRole="header"
                            >
                                {item.text}
                            </Text>
                        );
                    if (item.kind === "note")
                        return <Text style={{ color: colours.muted, fontSize: dp(14), lineHeight: dp(21) }}>{item.text}</Text>;
                    return <RegionSwitch label={item.label} summary={item.summary} on={item.on} onChange={item.onChange} />;
                }}
            />
        </Screen>
    );
}

/** A switch row: OK turns it on or off, and the state is said in words as well as colour (accessibility.md). */
function RegionSwitch({ label, summary, on, onChange }: { label: string; summary: string; on: boolean; onChange: (on: boolean) => void }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <Focusable
            onPress={() => onChange(!on)}
            accessibilityRole="switch"
            accessibilityLabel={label}
            accessibilityState={{ checked: on }}
            style={{
                minHeight: dp(56),
                borderRadius: dp(14),
                paddingHorizontal: dp(14),
                paddingVertical: dp(10),
                backgroundColor: colours.card2,
            }}
            focusedStyle={{ backgroundColor: colours.line }}
        >
            {() => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14) }}>
                    <View style={{ flex: 1, gap: dp(4) }}>
                        <Text style={{ color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{label}</Text>
                        <Text style={{ color: colours.muted, fontSize: dp(13), lineHeight: dp(19) }}>{summary}</Text>
                    </View>
                    <View
                        style={{
                            minWidth: dp(56),
                            minHeight: dp(28),
                            borderRadius: dp(14),
                            paddingHorizontal: dp(10),
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: on ? colours.primary : colours.card,
                        }}
                    >
                        <Text style={{ color: on ? colours.onPrimary : colours.muted, fontSize: dp(13), fontWeight: "700" }}>
                            {on ? t.on : t.off}
                        </Text>
                    </View>
                </View>
            )}
        </Focusable>
    );
}
