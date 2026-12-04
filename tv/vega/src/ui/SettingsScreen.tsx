// Settings: the Tuned account and Premium (Premium comes only with the account on Fire TV; no prices, no buy
// buttons, no store links), refreshing the channels and signing out. Every button answers at once with a spinner and
// then says how it ended (docs/decisions/settings.md#every-button-says-it-did-something-melvin-2026-11-21).
import { CAPTION_EDGES, CAPTION_FONTS, nextChoice, resetCaptionStyle, type CaptionStyle } from "@tuned/shared/captions";
import type { ImportProgress } from "@tuned/shared/history-import";
import { ACCENT_LOOK, nextAccent, type Accent } from "@tuned/shared/tv-calibrate";
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { CAPTION_BOTTOMS, CAPTION_OPACITIES, CAPTION_SCALES, colourName, nextColour, nextLanguage, nextNear } from "../app/captions";
import { CAPTION_LANGUAGES, hasPremium, premiumText, TRACKERS, TUNE_WAITS, type AppModel, type State, type Tracker } from "../app/model";
import { eta } from "../core/progress";
import { CaptionPreview, languageName } from "./Captions";
import { ProgressLines } from "./LoadingScreen";
import { Button, Focusable, OneLineCode, Screen, Spinner } from "./parts";
import { ManageLists } from "./AddToList";
import { regionsSummary } from "./RegionsScreen";
import { Avatar, PinPad } from "./ProfilesScreen";
import { TopBar } from "./TopBar";
import { t } from "./strings";
import { useColours, useDp } from "./theme";

export const VERSION = "0.1.0";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <View style={{ backgroundColor: colours.card, borderRadius: dp(20), padding: dp(20), gap: dp(12), marginBottom: dp(16) }}>
            <Text style={{ color: colours.text, fontSize: dp(18), fontWeight: "600" }}>{title}</Text>
            {children}
        </View>
    );
}

const Line = ({ text, tone = "muted" }: { text: string; tone?: "muted" | "ok" | "bad" }) => {
    const dp = useDp();
    const colours = useColours();
    const colour = tone === "ok" ? colours.teal : tone === "bad" ? colours.danger : colours.muted;
    return <Text style={{ color: colour, fontSize: dp(14), lineHeight: dp(21) }}>{text}</Text>;
};

/** A row with a few choices: OK moves to the next, and the one picked is said in words. */
function Choice({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <Focusable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${value}`}
            style={{
                minHeight: dp(48),
                borderRadius: dp(14),
                paddingHorizontal: dp(14),
                paddingVertical: dp(10),
                backgroundColor: colours.card2,
                flexDirection: "row",
                alignItems: "center",
            }}
            focusedStyle={{ backgroundColor: colours.line }}
        >
            {() => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: dp(14), flex: 1 }}>
                    <Text style={{ flex: 1, color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{label}</Text>
                    <Text style={{ color: colours.primary, fontSize: dp(15), fontWeight: "600" }}>{value}</Text>
                </View>
            )}
        </Focusable>
    );
}

/** A switch row: OK turns it on or off, and the state is said in words as well as colour (accessibility.md). */
function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
    const dp = useDp();
    const colours = useColours();
    return (
        <Focusable
            onPress={() => onChange(!on)}
            accessibilityRole="switch"
            accessibilityLabel={label}
            accessibilityState={{ checked: on }}
            style={{
                minHeight: dp(48),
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
                        {hint ? <Text style={{ color: colours.muted, fontSize: dp(13), lineHeight: dp(19) }}>{hint}</Text> : null}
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

function accentName(accent: Accent): string {
    return t.accents[accent];
}

function importBusy(progress: ImportProgress | null): boolean {
    return !!progress && progress.kind !== "done" && progress.kind !== "failed";
}

function importSummary(service: string, progress: ImportProgress | null): string {
    if (!progress) return t.importSummary;
    switch (progress.kind) {
        case "starting":
        case "reading":
            return t.importReading;
        case "films":
            return t.importFilms(service);
        case "shows":
            return t.importShows(service);
        case "marking": {
            const line = t.importMarking(progress.done, progress.total);
            const left = eta(progress.done, progress.total, progress.startedAt, Date.now());
            return left ? `${line}, ${left}` : line;
        }
        case "done":
            return progress.films === 0 && progress.episodes === 0
                ? t.importNone(service)
                : t.importDone(t.importFilmsCount(progress.films), t.importEpisodesCount(progress.episodes));
        case "failed":
            return t.importFailed(service);
    }
}

/** Settings › Import watched history: spinner and named steps from the tap, then how many were marked or Try again. */
function ImportHistoryRow({
    model,
    name,
    progress,
    service,
}: {
    model: AppModel;
    name: Tracker;
    progress: ImportProgress | null;
    service: string;
}) {
    const dp = useDp();
    const colours = useColours();
    const busy = importBusy(progress);
    return (
        <Focusable
            onPress={() => {
                if (busy) return;
                model.clearTrackerImport(name);
                void model.importTrackerHistory(name);
            }}
            accessibilityRole="button"
            accessibilityLabel={t.importHistory}
            accessibilityState={{ busy }}
            style={{
                minHeight: dp(48),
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
                        <Text style={{ color: colours.text, fontSize: dp(15), fontWeight: "600" }}>{t.importHistory}</Text>
                        <Text style={{ color: colours.muted, fontSize: dp(13), lineHeight: dp(19) }}>
                            {importSummary(service, progress)}
                        </Text>
                    </View>
                    {busy ? <Spinner /> : null}
                </View>
            )}
        </Focusable>
    );
}

/** Each service's words: its name and the lines that say it, the rest shared. */
const TRACKER_WORDS = {
    trakt: () => ({
        name: t.trakt,
        hint: t.traktHint,
        connect: t.traktConnect,
        scrobbleHint: t.traktScrobbleHint,
        problem: t.traktProblem,
        premium: t.traktPremium,
    }),
    simkl: () => ({
        name: t.simkl,
        hint: t.simklHint,
        connect: t.simklConnect,
        scrobbleHint: t.simklScrobbleHint,
        problem: t.simklProblem,
        premium: t.simklPremium,
    }),
};

/**
 * Settings › Trakt and Settings › Simkl ([trakt](trakt.md), [simkl](simkl.md)): Connect shows a code to type at
 * trakt.tv/activate or simkl.com/pin with a spinner while the service is asked, Back stops it; once in, Scrobble what you
 * watch and Disconnect. Premium, as on Android.
 */
function TrackerSection({ model, state, name }: { model: AppModel; state: State; name: Tracker }) {
    const dp = useDp();
    const view = state.trackers[name];
    const words = TRACKER_WORDS[name]();
    const code = view.code;
    // The remote's Back stops waiting for the code, not the screen under it.
    React.useEffect(() => {
        if (!code) return;
        model.onBack = () => {
            model.cancelTracker(name);
            return true;
        };
        return () => {
            model.onBack = null;
        };
    }, [model, code, name]);
    if (!model.trackerOn(name)) return <Line text={words.premium} />;
    if (code) {
        const site = code.verificationUrl.replace(/^https?:\/\//, "");
        return (
            <View style={{ gap: dp(10) }}>
                <Line text={t.trackerCode(site)} />
                <OneLineCode code={code.userCode} size={dp(40)} />
                <Spinner line={t.trackerWaiting} />
                <View style={{ flexDirection: "row" }}>
                    <Button label={t.back} start onPress={() => model.cancelTracker(name)} />
                </View>
            </View>
        );
    }
    return (
        <View style={{ gap: dp(10) }}>
            <Line text={view.signedIn ? t.trackerConnected(view.user) : words.hint} tone={view.signedIn ? "ok" : "muted"} />
            {view.problem ? <Line text={words.problem[view.problem]} tone="bad" /> : null}
            {view.signedIn ? (
                <>
                    <Toggle
                        label={t.trackerScrobble}
                        hint={words.scrobbleHint}
                        on={view.scrobble}
                        onChange={(on) => void model.setTrackerScrobble(name, on)}
                    />
                    <ImportHistoryRow model={model} name={name} progress={view.import} service={words.name} />
                    <View style={{ flexDirection: "row" }}>
                        <Button label={t.trackerDisconnect} busy={view.busy} onPress={() => void model.disconnectTracker(name)} />
                    </View>
                </>
            ) : (
                <View style={{ flexDirection: "row" }}>
                    <Button label={words.connect} busy={view.busy} onPress={() => void model.connectTracker(name)} />
                </View>
            )}
        </View>
    );
}

/**
 * Settings › Captions (Android's caption page, [player](player.md)): on or off, the caption and audio languages,
 * replay with captions, and the look, with a preview between the languages and the look so it stays in view while
 * the look changes. Each row saves at once.
 */
function CaptionsSection({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const prefs = state.captions;
    const style = prefs.captions;
    const set = (patch: Partial<CaptionStyle>) => void model.setCaptions({ ...prefs, captions: { ...style, ...patch } });
    const percent = (share: number) => t.percent(Math.round(share * 100));
    const colour = colourName(style.textColor);
    return (
        <>
            <Toggle label={t.captionsShow} hint={t.captionsShowHint} on={style.enabled} onChange={(enabled) => set({ enabled })} />
            <Toggle label={t.captionsReplay} hint={t.captionsReplayHint} on={style.replay} onChange={(replay) => set({ replay })} />
            <Choice
                label={t.captionLanguage}
                value={languageName(style.language)}
                onPress={() => set({ language: nextLanguage(style.language) })}
            />
            <Choice
                label={t.audioLanguage}
                value={languageName(prefs.audioLanguage)}
                onPress={() => void model.setCaptions({ ...prefs, audioLanguage: nextLanguage(prefs.audioLanguage) })}
            />
            <CaptionPreview style={style} />
            <Choice
                label={t.captionSize}
                value={percent(style.textScale)}
                onPress={() => set({ textScale: nextNear(CAPTION_SCALES, style.textScale) })}
            />
            <Choice
                label={t.captionFont}
                value={t.captionFonts[style.font]}
                onPress={() => set({ font: nextChoice(CAPTION_FONTS, style.font) })}
            />
            <Toggle label={t.captionBold} hint={t.captionBoldHint} on={style.bold} onChange={(bold) => set({ bold })} />
            <Choice
                label={t.captionColour}
                value={colour ? t.captionColours[colour] : t.captionColours.custom}
                onPress={() => set({ textColor: nextColour(style.textColor) })}
            />
            <Choice
                label={t.captionEdge}
                value={t.captionEdges[style.edge]}
                onPress={() => set({ edge: nextChoice(CAPTION_EDGES, style.edge) })}
            />
            <Choice
                label={t.captionBackground}
                value={percent(style.backgroundOpacity)}
                onPress={() => set({ backgroundOpacity: nextNear(CAPTION_OPACITIES, style.backgroundOpacity) })}
            />
            <Choice
                label={t.captionPosition}
                value={percent(style.bottomPadding)}
                onPress={() => set({ bottomPadding: nextNear(CAPTION_BOTTOMS, style.bottomPadding) })}
            />
            <View style={{ flexDirection: "row", marginTop: dp(4) }}>
                <Button label={t.captionReset} onPress={() => void model.setCaptions({ ...prefs, captions: resetCaptionStyle(style) })} />
            </View>
            <Line text={t.captionsNote} />
        </>
    );
}

export function SettingsScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const colours = useColours();
    const account = state.account;
    const check = state.accountCheck;
    const refresh = state.refresh;
    const library = state.libraryLoad;
    const premium = premiumText(account);
    const [askAdult, setAskAdult] = React.useState(false);
    const profile = state.profiles.profiles.length > 1 ? model.currentProfile() : null;
    const kids = model.kids();
    if (askAdult) {
        // Showing adult categories asks for the parental PIN the phone set, as on Android.
        return (
            <PinPad
                model={model}
                title={t.adultPin}
                hash={state.profiles.parentalPin}
                onCancel={() => setAskAdult(false)}
                onOk={() => {
                    setAskAdult(false);
                    void model.setPrefs({ hideAdult: false });
                }}
            />
        );
    }
    return (
        <Screen>
            <TopBar model={model} state={state} tab="settings" />
            <ScrollView style={{ flex: 1, marginTop: dp(14) }} contentContainerStyle={{ maxWidth: dp(640) }}>
                <Text style={{ color: colours.text, fontSize: dp(26), fontWeight: "600", marginBottom: dp(14) }}>{t.settings}</Text>
                <Section title={t.accountTitle}>
                    {account ? <Line text={t.accountAs(account.email)} /> : null}
                    <Line
                        text={check.busy ? t.checking : premium}
                        tone={account?.seat === "active" ? "ok" : account?.seat === "full" ? "bad" : "muted"}
                    />
                    {check.result && !check.busy && check.result.text !== premium ? (
                        <Line text={check.result.text} tone={check.result.ok ? "ok" : "bad"} />
                    ) : null}
                    <View style={{ flexDirection: "row", gap: dp(12), flexWrap: "wrap" }}>
                        {account ? (
                            <>
                                <Button label={t.checkAgain} filled start busy={check.busy} onPress={() => void model.checkAccount()} />
                                <Button
                                    label={state.backup.busy ? t.backingUp : t.backUpNow}
                                    busy={state.backup.busy}
                                    onPress={() => void model.backupNow()}
                                />
                                <Button label={t.accountSignOut} onPress={() => void model.signOutOfAccount()} />
                            </>
                        ) : (
                            <Button label={t.accountSignIn} filled start onPress={() => model.go("account")} />
                        )}
                    </View>
                    {account && state.backup.result && !state.backup.busy ? (
                        <Line text={state.backup.result.text} tone={state.backup.result.ok ? "ok" : "bad"} />
                    ) : null}
                </Section>
                {profile ? (
                    <Section title={t.profiles}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12), minHeight: dp(48) }}>
                            <Avatar profile={profile} size={dp(36)} />
                            <Text numberOfLines={1} style={{ flex: 1, color: colours.text, fontSize: dp(15), fontWeight: "600" }}>
                                {t.watchingAs(profile.name)}
                            </Text>
                            <Button label={t.switchProfile} onPress={() => model.openProfiles()} />
                        </View>
                    </Section>
                ) : null}
                {model.canUseLists() ? (
                    <Section title={t.yourLists}>
                        <ManageLists model={model} state={state} />
                    </Section>
                ) : null}
                <Section title={t.channelsAndLists}>
                    <Choice label={t.orderFavourites} value={t.orderFavouritesSummary} onPress={() => model.go("favourite-order")} />
                </Section>
                <Section title={t.recordings}>
                    <Line text={t.recordingPeriodicNote} />
                    {state.recordings.filter((r) => !r.writing && r.durationMs > 0).length === 0 ? (
                        <Line text={t.noRecordings} />
                    ) : (
                        state.recordings
                            .filter((r) => !r.writing && r.durationMs > 0)
                            .map((r) => (
                                <View key={r.id} style={{ flexDirection: "row", alignItems: "center", gap: dp(10) }}>
                                    <Text style={{ flex: 1, color: colours.text, fontSize: dp(15) }} numberOfLines={1}>
                                        {r.title ?? r.channel}
                                    </Text>
                                    <Button
                                        label={t.playRecording}
                                        onPress={() =>
                                            void model.playVod({
                                                id: `rec:${r.id}`,
                                                title: r.title ?? r.channel,
                                                subtitle: r.channel,
                                                url: r.uri,
                                                replay: true,
                                            })
                                        }
                                    />
                                    <Button label={t.deleteRecording} onPress={() => void model.deleteRecording(r.id)} />
                                </View>
                            ))
                    )}
                </Section>
                {TRACKERS.filter((name) => model.trackerAvailable(name)).map((name) => (
                    <Section key={name} title={TRACKER_WORDS[name]().name}>
                        <TrackerSection model={model} state={state} name={name} />
                    </Section>
                ))}
                {model.subtitleSearchOn() ? (
                    <Section title={t.settingsSubtitles}>
                        <Toggle
                            label={t.settingsAutoSubtitles}
                            hint={t.settingsAutoSubtitlesHint}
                            on={state.prefs.autoSubtitles}
                            onChange={(autoSubtitles) => void model.setPrefs({ autoSubtitles })}
                        />
                        <Choice
                            label={t.settingsCaptionLanguage}
                            value={
                                state.prefs.captionLanguage
                                    ? (t.languageNames[state.prefs.captionLanguage] ?? state.prefs.captionLanguage)
                                    : t.settingsCaptionLanguageAny
                            }
                            onPress={() => {
                                const at = CAPTION_LANGUAGES.indexOf(state.prefs.captionLanguage as (typeof CAPTION_LANGUAGES)[number]);
                                void model.setPrefs({ captionLanguage: CAPTION_LANGUAGES[(at + 1) % CAPTION_LANGUAGES.length] ?? "" });
                            }}
                        />
                        <Line
                            text={
                                state.opensubtitlesUser
                                    ? t.settingsOpensubtitlesAccountSet(state.opensubtitlesUser)
                                    : t.settingsOpensubtitlesAccountSummary
                            }
                        />
                    </Section>
                ) : null}
                <Section title={t.playlists}>
                    {state.playlists.map((p) => (
                        <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: dp(12), minHeight: dp(48) }}>
                            <Text numberOfLines={1} style={{ flex: 1, color: colours.text, fontSize: dp(15), fontWeight: "600" }}>
                                {p.name}
                            </Text>
                            {p.id === state.playlistId ? (
                                <Text style={{ color: colours.teal, fontSize: dp(14) }}>{t.using}</Text>
                            ) : (
                                <>
                                    <Button label={t.use} onPress={() => void model.switchPlaylist(p.id)} />
                                    <Button label={t.remove} onPress={() => void model.removePlaylist(p.id)} />
                                </>
                            )}
                        </View>
                    ))}
                    {hasPremium(state.account) ? (
                        <View style={{ flexDirection: "row" }}>
                            <Button label={t.addPlaylist} onPress={() => model.startAdding()} />
                        </View>
                    ) : (
                        <Line text={t.premiumForMore} />
                    )}
                </Section>
                <Section title={t.appearance}>
                    <Choice
                        label={t.accent}
                        value={accentName(state.prefs.accent)}
                        onPress={() => {
                            // Violet is free; the other six need Premium, as on Android.
                            if (!hasPremium(state.account)) {
                                if (state.prefs.accent !== "VIOLET") void model.setPrefs({ accent: "VIOLET" });
                                return;
                            }
                            void model.setPrefs({ accent: nextAccent(state.prefs.accent) });
                        }}
                    />
                    <View style={{ flexDirection: "row", gap: dp(8), flexWrap: "wrap", paddingHorizontal: dp(4) }}>
                        {(Object.keys(ACCENT_LOOK) as Accent[]).map((accent) => (
                            <View
                                key={accent}
                                style={{
                                    width: dp(28),
                                    height: dp(28),
                                    borderRadius: dp(14),
                                    backgroundColor: ACCENT_LOOK[accent].swatch,
                                    borderWidth: state.prefs.accent === accent ? dp(2) : 0,
                                    borderColor: colours.text,
                                }}
                            />
                        ))}
                    </View>
                    {!hasPremium(state.account) ? <Line text={t.accentPremium} /> : null}
                    <Toggle
                        label={t.pureBlack}
                        hint={t.pureBlackHint}
                        on={state.prefs.pureBlack}
                        onChange={(pureBlack) => void model.setPrefs({ pureBlack })}
                    />
                    <Choice label={t.calibrate} value={t.calibrateSummary} onPress={() => model.go("calibrate")} />
                </Section>
                <Section title={t.contentTitle}>
                    <Toggle
                        label={t.channelNumbers}
                        hint={t.channelNumbersHint}
                        on={state.prefs.channelNumbers}
                        onChange={(channelNumbers) => void model.setPrefs({ channelNumbers })}
                    />
                    <Toggle
                        label={t.startOnLastChannel}
                        hint={t.startOnLastChannelHint}
                        on={state.prefs.startOnLastChannel}
                        onChange={(startOnLastChannel) => void model.setPrefs({ startOnLastChannel })}
                    />
                    {kids ? null : (
                        <Toggle
                            label={t.hideAdult}
                            hint={t.hideAdultHint}
                            on={state.prefs.hideAdult}
                            onChange={(hideAdult) =>
                                !hideAdult && state.profiles.parentalPin ? setAskAdult(true) : void model.setPrefs({ hideAdult })
                            }
                        />
                    )}
                    <Toggle
                        label={t.hide247}
                        hint={t.hide247Hint}
                        on={state.prefs.hide247}
                        onChange={(hide247) => void model.setPrefs({ hide247 })}
                    />
                    <Choice
                        label={t.settingsGuideOffset}
                        value={
                            state.prefs.guideOffsetMinutes === 0
                                ? t.guideFixNoOffset
                                : (() => {
                                      const m = state.prefs.guideOffsetMinutes;
                                      const sign = m > 0 ? "+" : m < 0 ? "−" : "";
                                      const abs = Math.abs(m);
                                      return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
                                  })()
                        }
                        onPress={() => {
                            const offsets = [
                                ...Array.from({ length: 12 }, (_, i) => -(12 - i) * 60),
                                -30,
                                0,
                                30,
                                ...Array.from({ length: 12 }, (_, i) => (i + 1) * 60),
                            ];
                            const at = offsets.indexOf(state.prefs.guideOffsetMinutes);
                            const next = offsets[(at >= 0 ? at + 1 : offsets.indexOf(0) + 1) % offsets.length] ?? 0;
                            void model.setPrefs({ guideOffsetMinutes: next });
                        }}
                    />
                    <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.settingsGuideOffsetHint}</Text>
                    <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.settingsExtraGuidesPhone}</Text>
                    <Choice label={t.regionsTitle} value={regionsSummary(state.prefs.hiddenRegions)} onPress={() => model.go("regions")} />
                    <Line
                        text={
                            state.prefs.hiddenGroups.filter((k) => k.startsWith("g:")).length
                                ? t.settingsHiddenGroups
                                : t.settingsHiddenGroupsNone
                        }
                    />
                    <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.hiddenGroupsHelp}</Text>
                    {state.prefs.hiddenGroups
                        .filter((k) => k.startsWith("g:"))
                        .map((key) => (
                            <Choice
                                key={key}
                                label={key.replace(/^g:\d+:/, "")}
                                value={t.groupHiddenUndo}
                                onPress={() => void model.setPrefs({ hiddenGroups: state.prefs.hiddenGroups.filter((k) => k !== key) })}
                            />
                        ))}
                </Section>
                <Section title={t.captionsTitle}>
                    <CaptionsSection model={model} state={state} />
                </Section>
                <Section title={t.autoTune}>
                    <Choice
                        label={t.tuneWait}
                        value={t.seconds(state.prefs.tuneWaitS)}
                        onPress={() => {
                            const at = TUNE_WAITS.indexOf(state.prefs.tuneWaitS as (typeof TUNE_WAITS)[number]);
                            void model.setPrefs({ tuneWaitS: TUNE_WAITS[(at + 1) % TUNE_WAITS.length] });
                        }}
                    />
                    <Toggle
                        label={t.autoReconnect}
                        hint={t.autoReconnectHint}
                        on={state.prefs.autoReconnect}
                        onChange={(autoReconnect) => void model.setPrefs({ autoReconnect })}
                    />
                    <Toggle
                        label={t.backupCopies}
                        hint={t.backupCopiesHint}
                        on={state.prefs.backupCopies}
                        onChange={(backupCopies) => void model.setPrefs({ backupCopies })}
                    />
                </Section>
                <Section title={t.playbackTitle}>
                    <Toggle
                        label={t.autoPlayNext}
                        hint=""
                        on={state.prefs.autoPlayNext}
                        onChange={(autoPlayNext) => void model.setPrefs({ autoPlayNext })}
                    />
                    <Choice
                        label={t.skipIntroSetting}
                        value={state.prefs.skipIntroMs === 0 ? t.skipIntroOff : t.seconds(state.prefs.skipIntroMs / 1000)}
                        onPress={() => {
                            const choices = [0, 30_000, 60_000, 85_000, 90_000, 120_000] as const;
                            const at = choices.indexOf(state.prefs.skipIntroMs as (typeof choices)[number]);
                            void model.setPrefs({ skipIntroMs: choices[(at + 1) % choices.length] });
                        }}
                    />
                </Section>
                <Section title={t.playlistTitle}>
                    {state.lineup ? (
                        <Line
                            text={[
                                t.channels(state.lineup.channels.length),
                                ...(state.library
                                    ? [t.movieCount(state.library.movies.length), t.showCount(state.library.shows.length)]
                                    : []),
                            ].join(", ")}
                        />
                    ) : null}
                    <Choice
                        label={t.refreshEvery}
                        value={t.refreshEveryValue(state.prefs.playlistRefreshHours)}
                        onPress={() => void model.cycleRefreshHours()}
                    />
                    <Line text={t.refreshEveryHint} />
                    {refresh.busy ? <ProgressLines progress={refresh.progress ?? null} /> : null}
                    {!refresh.busy && refresh.result ? <Line text={refresh.result.text} tone={refresh.result.ok ? "ok" : "bad"} /> : null}
                    {state.share.result && !state.share.busy && refresh.result?.text !== t.shareFailed ? (
                        <Line text={state.share.result.text} tone={state.share.result.ok ? "ok" : "bad"} />
                    ) : null}
                    {library.busy ? <ProgressLines progress={library.progress ?? null} /> : null}
                    {!library.busy && library.result && (state.login?.kind === "xtream" || state.login?.kind === "stalker") ? (
                        <Line text={library.result.text} tone={library.result.ok ? "ok" : "bad"} />
                    ) : null}
                    <View style={{ flexDirection: "row", gap: dp(12), flexWrap: "wrap" }}>
                        <Button
                            label={
                                refresh.result && !refresh.result.ok
                                    ? refresh.result.text === t.shareFailed
                                        ? state.share.busy
                                            ? t.sharing
                                            : t.tryAgain
                                        : t.tryAgain
                                    : t.refreshNow
                            }
                            busy={refresh.busy || library.busy || state.share.busy}
                            onPress={() => void (refresh.result?.text === t.shareFailed ? model.retryShare() : model.refreshNow())}
                        />
                        <Button label={t.signOut} onPress={() => void model.signOut()} />
                    </View>
                    <Line text={t.signOutHint} />
                </Section>
                <Section title={t.troubleshooting}>
                    <Choice label={t.healthTitle} value={t.healthSummary} onPress={() => model.go("health")} />
                    <Choice label={t.log} value="" onPress={() => model.go("log")} />
                </Section>
                <Line text={t.about(VERSION)} />
                {model.tmdb.enabled ? <Line text={t.tmdbNotice} /> : null}
                <Line text={t.noContent} />
            </ScrollView>
        </Screen>
    );
}
