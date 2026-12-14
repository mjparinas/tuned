// Settings › Countries and languages, as on Android TV (playlist.md › Languages): one switch per language first, then
// one per country A to Z with how many streams it has, No country last, and a search box that filters both as it's
// typed. Turning one off hides its channels, movies and shows everywhere, search and the guide included, and syncs as
// `hidden_regions` with the account, so the phone and every TV hide the same.
import { useEffect, useMemo, useState } from "preact/hooks";
import { languageDisplayName, regionDisplayName, regionRows } from "@tuned/shared/region-names";
import { regionCounts, setLanguageShown, setRegionShown } from "@tuned/shared/regions";
import { kindItems, libraryVersion, saveSettings, settings } from "../app.ts";
import { useStore } from "../state.ts";
import { REGIONS_COPY } from "@tuned/shared/strings/regions-copy";
import { language, t } from "../strings.ts";
import { back } from "./nav.ts";
import { Button, Screen, Spinner } from "./parts.tsx";

const rc = REGIONS_COPY[language];

const locale = typeof navigator === "undefined" ? "en" : navigator.language || "en";

function Switch(props: { label: string; summary: string; on: boolean; onChange: (on: boolean) => void }) {
    return (
        <button type="button" class="row toggle" data-focus role="switch" aria-checked={props.on} onClick={() => props.onChange(!props.on)}>
            <span class="grow">
                {props.label}
                <span class="muted small" style={{ display: "block" }}>
                    {props.summary}
                </span>
            </span>
            <span class={props.on ? "switch on" : "switch"}>{props.on ? t.on : t.off}</span>
        </button>
    );
}

export function RegionsScreen() {
    const s = useStore(settings);
    const version = useStore(libraryVersion);
    const [counts, setCounts] = useState<Map<string, number> | null>(null);
    const [query, setQuery] = useState("");

    useEffect(() => {
        let live = true;
        void Promise.all([kindItems("live"), kindItems("movie"), kindItems("series")]).then(([l, m, sh]) => {
            if (live) setCounts(regionCounts([...l, ...m, ...sh], (i) => i.region));
        });
        return () => {
            live = false;
        };
    }, [version]);

    const hidden = s.hiddenRegions;
    const rows = useMemo(
        () =>
            regionRows(
                counts ?? new Map(),
                hidden,
                {
                    region: (tag) => regionDisplayName(tag, locale),
                    language: (code) => t.languageNames[code] ?? languageDisplayName(code, locale),
                    none: rc.regionsOther,
                },
                query,
            ),
        [counts, hidden, query],
    );
    const save = (next: string[]) => void saveSettings({ hiddenRegions: next });

    return (
        <Screen class="settings regions">
            <header class="top" data-row>
                <Button start label={t.back} onClick={() => back()} />
                <h1>{rc.regionsTitle}</h1>
            </header>
            <div class="buttons" data-row>
                <Button label={rc.regionsShowAll} onClick={() => save([])} />
                <Button label={rc.regionsHideAll} onClick={() => save(rows.all)} />
            </div>
            <input
                class="field"
                data-focus
                type="search"
                value={query}
                placeholder={rc.regionsSearch}
                aria-label={rc.regionsSearch}
                onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
            />
            {!counts ? <Spinner /> : null}
            {counts && !query.trim() ? <p class="muted small">{rc.regionsHelp}</p> : null}
            {counts && query.trim() && !rows.languages.length && !rows.countries.length ? (
                <p class="muted">{rc.regionsNothing(query.trim())}</p>
            ) : null}
            {rows.languages.length ? <h2>{rc.regionsLanguages}</h2> : null}
            {rows.languages.map((lang) => (
                <Switch
                    key={`lang:${lang.code}`}
                    label={lang.name}
                    on={lang.on}
                    summary={
                        lang.partial
                            ? rc.regionsLanguagePartial(lang.shown.join(", "), rc.regionsStreams(lang.streams))
                            : `${lang.countries.join(", ")} · ${rc.regionsStreams(lang.streams)}`
                    }
                    onChange={(on) => save(setLanguageShown(hidden, lang.tags, on))}
                />
            ))}
            {rows.languages.length && rows.countries.length ? <h2>{rc.regionsCountries}</h2> : null}
            {rows.countries.map((country) => (
                <Switch
                    key={country.tag}
                    label={country.tag === "none" ? country.name : `${country.name} (${country.tag})`}
                    on={country.on}
                    summary={
                        country.tag === "none"
                            ? rc.regionsOtherSummary(rc.regionsStreams(country.streams))
                            : rc.regionsStreams(country.streams)
                    }
                    onChange={(on) => save(setRegionShown(hidden, country.tag, on))}
                />
            ))}
        </Screen>
    );
}
