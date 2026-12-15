// Settings on the TV: the Tuned account (Premium), Trakt and Simkl, playlists, Refresh now with its progress and how it ended, captions
// and the preferred audio language, OpenSubtitles, recordings, channel numbers, adult groups, the app log and signing out of everything.
// Every button answers at once (settings.md).
import type { CSSProperties } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
    CAPTION_EDGES,
    CAPTION_FONTS,
    captionOverlayStyle,
    nextChoice,
    resetCaptionStyle,
    type CaptionStyle,
} from "@tuned/shared/captions";
import { SKIP_CREDITS_MS } from "@tuned/shared/credits";
import { SKIP_RECAP_MS } from "@tuned/shared/recap";
import { matchesSettingsQuery, settingsWords } from "@tuned/shared/settings-search";
import { cycleChoice, SMALL_SETTING_CHOICES, stepChoice } from "@tuned/shared/small-settings";
import { ACCENT_LOOK, nextAccent, type Accent } from "@tuned/shared/tv-calibrate";
import { FOR_YOU_WORDS } from "@tuned/shared/for-you-strings";
import { nextStartTab } from "@tuned/shared/for-you";
import type { StartTab } from "@tuned/shared/settings-sync";
import { WHATS_NEW } from "@tuned/shared/whats-new-copy";
import {
    account,
    backup,
    backupNow,
    canAddPlaylist,
    clearLocks,
    currentId,
    currentProfile,
    lockSession,
    locksOpen,
    nameOf,
    playlists,
    profileId,
    profiles,
    refresh,
    refreshGuideNow,
    refreshNow,
    removePlaylist,
    retryShare,
    saveSettings,
    settings,
    share,
    signOutEverything,
    switchPlaylist,
    tunedAccount,
} from "../app.ts";
import { TUNE_WAITS } from "../browse.ts";
import { useStore } from "../state.ts";
import { ago, language, t } from "../strings.ts";
import { GuideOffsetRow } from "./guide-offset-row.tsx";
import { CAPTION_LANGUAGES, opensubtitles, subtitleSearchOn } from "../subtitles.ts";
import { CHANNEL_HEALTH_COPY } from "@tuned/shared/strings/channel-health-copy";
import { ORDER_GROUPS_COPY } from "@tuned/shared/strings/order-groups-copy";
import { REGIONS_COPY } from "@tuned/shared/strings/regions-copy";
import { SMALL_SETTINGS_COPY } from "@tuned/shared/strings/small-settings-copy";
import { open, useKeys } from "./nav.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { StepLine } from "./loading.tsx";
import { Avatar, PinPad } from "./profiles.tsx";
import { deleteRecording, playRecording, recordings } from "../recording.ts";
import { ManageLists } from "./add-to-list.tsx";
import { Services } from "./services.tsx";
import { PlayerSettings } from "./player-settings.tsx";

const healthCopy = CHANNEL_HEALTH_COPY[language];
const og = ORDER_GROUPS_COPY[language];
const rc = REGIONS_COPY[language];
const sc = SMALL_SETTINGS_COPY[language];

/** What Settings › Countries and languages hides, in a few words, as Android's row says it. */
function regionsSummary(hidden: readonly string[]): string {
    const none = hidden.includes("none");
    const countries = hidden.filter((tag) => tag !== "none").length;
    if (!countries) return none ? rc.regionsOtherHidden : rc.regionsNoneHidden;
    return none ? rc.regionsCountriesAndOtherHidden(countries) : rc.regionsCountriesHidden(countries);
}

function Toggle(props: { label: string; on: boolean; onChange: (on: boolean) => void }) {
    return (
        <button type="button" class="row toggle" data-focus role="switch" aria-checked={props.on} onClick={() => props.onChange(!props.on)}>
            <span>{props.label}</span>
            <span class={props.on ? "switch on" : "switch"}>{props.on ? t.on : t.off}</span>
        </button>
    );
}

/** A number row that steps with Left/Right (stopping at the ends so Left at the start still reaches the rail) and cycles on OK. */
function Stepper(props: {
    label: string;
    choices: readonly number[];
    value: number;
    format: (value: number) => string;
    onChange: (value: number) => void;
}) {
    const ref = useRef<HTMLButtonElement>(null);
    useKeys((press) => {
        if (!ref.current || document.activeElement !== ref.current) return false;
        if (press.action === "right") {
            const next = stepChoice(props.choices, props.value, 1);
            if (next !== props.value) props.onChange(next);
            return true;
        }
        if (press.action === "left") {
            const next = stepChoice(props.choices, props.value, -1);
            if (next === props.value) return false;
            props.onChange(next);
            return true;
        }
        return false;
    });
    const atMin = stepChoice(props.choices, props.value, -1) === props.value;
    const atMax = stepChoice(props.choices, props.value, 1) === props.value;
    return (
        <button ref={ref} type="button" class="row" data-focus onClick={() => props.onChange(cycleChoice(props.choices, props.value))}>
            <span class="grow">{props.label}</span>
            <span>
                <span class={atMin ? "muted" : ""} aria-hidden="true">
                    ‹{" "}
                </span>
                {props.format(props.value)}
                <span class={atMax ? "muted" : ""} aria-hidden="true">
                    {" "}
                    ›
                </span>
            </span>
        </button>
    );
}

export function Settings(props: { height: number }) {
    const acc = useStore(account);
    const lists = useStore(playlists);
    const using = useStore(currentId);
    const r = useStore(refresh);
    const s = useStore(settings);
    const [confirming, setConfirming] = useState(false);
    const [checking, setChecking] = useState(false);
    const [askingPin, setAskingPin] = useState(false);
    const [hiddenOpen, setHiddenOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const [listening, setListening] = useState(false);
    const [mic, setMic] = useState(false);
    const [noMatches, setNoMatches] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const accountProfiles = useStore(profiles);
    const backupState = useStore(backup);
    const shareState = useStore(share);
    useStore(profileId);
    const unlocked = useStore(locksOpen);
    const who = currentProfile();
    const usingList = lists.find((p) => p.id === using);

    useEffect(() => {
        let live = true;
        void import("../voice.ts").then((voice) => {
            if (live) setMic(voice.voiceSearchAvailable());
        });
        return () => {
            live = false;
        };
    }, []);

    // Filter Settings straight from the rendered sections and rows so new rows are searchable with no second list.
    useEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        const words = settingsWords(typed);
        const filter = () => {
            let anyMatch = false;
            for (const section of Array.from(root.children).filter((el): el is HTMLElement => el.tagName === "SECTION")) {
                const heading = section.querySelector("h2")?.textContent ?? "";
                const showSection = matchesSettingsQuery(words, heading);
                let rowMatches = false;
                for (const child of Array.from(section.children) as HTMLElement[]) {
                    const isRow = child.matches(".row, .buttons");
                    const hit = isRow && matchesSettingsQuery(words, heading, child.textContent);
                    child.hidden = !showSection && !hit && child.tagName !== "H2";
                    rowMatches ||= hit;
                }
                section.hidden = !showSection && !rowMatches;
                anyMatch ||= !section.hidden;
            }
            setNoMatches(words.length > 0 && !anyMatch);
        };
        filter();
        if (!words.length) return;
        const changes = new MutationObserver(filter);
        changes.observe(root, { childList: true, characterData: true, subtree: true });
        return () => changes.disconnect();
    }, [typed]);

    const startDictate = () => {
        if (listening) return;
        setListening(true);
        void import("../voice.ts").then((voice) => {
            voice.dictate(
                (text) => {
                    const said = text.trim();
                    if (said) setTyped(said);
                },
                () => setListening(false),
            );
        });
    };

    return (
        <div ref={rootRef} class="settings" style={{ height: `${props.height}px` }}>
            <div class="search-bar" data-row>
                {mic ? (
                    <button
                        type="button"
                        class="search-mic"
                        data-focus
                        aria-label={t.voiceSearch}
                        aria-busy={listening ? "true" : undefined}
                        title={t.voicePrompt}
                        onClick={startDictate}
                    >
                        {listening ? <Spinner small /> : <span aria-hidden="true">🎙</span>}
                    </button>
                ) : null}
                <input
                    type="text"
                    class="field"
                    data-focus
                    value={typed}
                    placeholder={sc.searchSettings}
                    aria-label={sc.searchSettings}
                    onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
                />
            </div>
            {noMatches ? <p class="muted">{sc.searchSettingsNothing(typed.trim())}</p> : null}
            <section>
                <h2>{t.account}</h2>
                {acc.signedIn ? (
                    <>
                        <p>
                            {t.accountSignedIn(acc.email)} · <strong>{acc.premium ? t.accountPremium : t.accountFree}</strong>
                        </p>
                        <div class="buttons" data-row>
                            <Button
                                label={t.refreshNow}
                                busy={checking}
                                onClick={() => {
                                    setChecking(true);
                                    void tunedAccount
                                        .refresh()
                                        .then((x) => account.set(x))
                                        .finally(() => setChecking(false));
                                }}
                            />
                            <Button
                                label={
                                    backupState.busy ? t.backingUp : backupState.result && !backupState.result.ok ? t.tryAgain : t.backUpNow
                                }
                                busy={backupState.busy}
                                onClick={() => void backupNow()}
                            />
                        </div>
                        {backupState.result && !backupState.busy ? (
                            <p class={backupState.result.ok ? "ok" : "error"}>{backupState.result.text}</p>
                        ) : null}
                    </>
                ) : (
                    <>
                        <p class="muted">{t.accountSignedOut}</p>
                        <div class="buttons" data-row>
                            <Button label={t.accountSignIn} onClick={() => open({ name: "signin", purpose: "account" })} />
                        </div>
                    </>
                )}
            </section>
            {accountProfiles.profiles.length > 1 && who ? (
                <section>
                    <h2>{t.profiles}</h2>
                    <div class="row" data-row>
                        <Avatar profile={who} size={56} />
                        <span class="grow">{t.watchingAs(who.name)}</span>
                        <Button label={t.switchProfile} onClick={() => open({ name: "profiles" })} />
                    </div>
                    <p class="muted">{t.profilesOnPhone}</p>
                </section>
            ) : null}
            <ManageLists />
            <section>
                <h2>{t.channelsAndLists}</h2>
                <button type="button" class="row" data-focus onClick={() => open({ name: "favourite-order" })}>
                    <span class="grow">{t.orderFavourites}</span>
                    <span class="muted">{t.orderFavouritesSummary}</span>
                </button>
                <button type="button" class="row" data-focus onClick={() => open({ name: "order-groups" })}>
                    <span class="grow">{og.orderGroups}</span>
                    <span class="muted">{og.orderGroupsSummary}</span>
                </button>
            </section>
            <Services />
            {subtitleSearchOn() ? <SubtitlesSection s={s} /> : null}
            <RecordingsSection />
            <section>
                <h2>{t.playlists}</h2>
                <div class="buttons" data-row>
                    <Button
                        start
                        kind="primary"
                        label={r.running ? t.refreshing : t.refreshPlaylist}
                        busy={r.running}
                        onClick={() => void refreshNow({ playlistOnly: true })}
                    />
                    <Button label={r.running ? t.refreshing : t.refreshGuide} busy={r.running} onClick={() => void refreshGuideNow()} />
                </div>
                {r.running && r.step ? <StepLine step={r.step} /> : null}
                {!r.running && r.error ? (
                    <p class="error">{r.error === "share" ? t.shareFailed : `${t.refreshFailed} ${t.loadFailed[r.error] ?? ""}`}</p>
                ) : null}
                {!r.running && r.error === "share" ? (
                    <div class="buttons" data-row>
                        <Button
                            start
                            kind="primary"
                            label={shareState.busy ? t.sharing : t.tryAgain}
                            busy={shareState.busy}
                            onClick={() => void retryShare()}
                        />
                    </div>
                ) : null}
                {shareState.result && !shareState.busy && r.error !== "share" ? (
                    <p class={shareState.result.ok ? "ok" : "error"}>{shareState.result.text}</p>
                ) : null}
                {shareState.result && !shareState.result.ok && !shareState.busy && r.error !== "share" ? (
                    <div class="buttons" data-row>
                        <Button label={t.tryAgain} onClick={() => void retryShare()} />
                    </div>
                ) : null}
                {!r.running && !r.error && usingList?.refreshedAt ? <p class="muted">{t.upToDate(ago(usingList.refreshedAt))}</p> : null}
                <Stepper
                    label={sc.refreshEvery}
                    choices={SMALL_SETTING_CHOICES.playlistRefreshHours}
                    value={s.playlistRefreshHours}
                    format={(h) => (h === 0 ? sc.refreshOff : sc.refreshEveryHours(h))}
                    onChange={(h) => void saveSettings({ playlistRefreshHours: h })}
                />
                {lists.map((p) => (
                    <div class="row" key={p.id} data-row>
                        <span class="grow">{nameOf(p.login)}</span>
                        {p.id === using ? (
                            <span class="muted">{t.using}</span>
                        ) : (
                            <Button label={t.use} onClick={() => void switchPlaylist(p.id)} />
                        )}
                        <Button label={t.remove} onClick={() => void removePlaylist(p.id)} />
                    </div>
                ))}
                {canAddPlaylist() ? (
                    <div class="buttons" data-row>
                        <Button label={t.addPlaylist} onClick={() => open({ name: "signin", purpose: "playlist" })} />
                    </div>
                ) : (
                    <p class="muted">{t.premiumForMore}</p>
                )}
            </section>
            <Captions />
            <PlayerSettings />
            <section>
                <h2>{t.appearance}</h2>
                <button
                    type="button"
                    class="row"
                    data-focus
                    onClick={() => {
                        // Violet is free; the other six need Premium, as on Android.
                        if (!acc.premium) {
                            if (s.accent !== "VIOLET") void saveSettings({ accent: "VIOLET" });
                            return;
                        }
                        void saveSettings({ accent: nextAccent(s.accent) });
                    }}
                >
                    <span class="grow">{t.accent}</span>
                    <span>{t.accents[s.accent]}</span>
                </button>
                <div class="accent-swatches" aria-hidden="true">
                    {(Object.keys(ACCENT_LOOK) as Accent[]).map((accent) => (
                        <span
                            key={accent}
                            class={accent === s.accent ? "swatch on" : "swatch"}
                            style={{ background: ACCENT_LOOK[accent].swatch }}
                        />
                    ))}
                </div>
                {!acc.premium ? <p class="muted small">{t.accentPremium}</p> : null}
                <Toggle label={t.pureBlack} on={s.pureBlack} onChange={(on) => void saveSettings({ pureBlack: on })} />
                <p class="muted small">{t.pureBlackHint}</p>
                <button type="button" class="row" data-focus onClick={() => open({ name: "calibrate" })}>
                    <span class="grow">{t.calibrate}</span>
                    <span class="muted">{t.calibrateSummary}</span>
                </button>
            </section>
            <section>
                <h2>{t.settings}</h2>
                <Toggle label={t.channelNumbers} on={s.channelNumbers} onChange={(on) => void saveSettings({ channelNumbers: on })} />
                <Choice
                    label={FOR_YOU_WORDS[language].openOn}
                    value={startTabName(s.startTab)}
                    onClick={() => void saveSettings({ startTab: nextStartTab(s.startTab) })}
                />
                <Toggle
                    label={t.startOnLastChannel}
                    on={s.startOnLastChannel}
                    onChange={(on) => void saveSettings({ startOnLastChannel: on })}
                />
                <p class="muted small">{t.startOnLastChannelHint}</p>
                <Toggle
                    label={t.hideAdult}
                    on={s.hideAdult}
                    onChange={(on) => {
                        // Showing adult groups asks for the parental PIN when the account has one (profiles.md).
                        if (!on && accountProfiles.parentalPin) setAskingPin(true);
                        else void saveSettings({ hideAdult: on });
                    }}
                />
                <Toggle label={t.hide247} on={s.hide247} onChange={(on) => void saveSettings({ hide247: on })} />
                <p class="muted small">{t.hide247Hint}</p>
                <GuideOffsetRow />
                <button type="button" class="row" data-focus onClick={() => open({ name: "regions" })}>
                    <span class="grow">{rc.regionsTitle}</span>
                    <span>{regionsSummary(s.hiddenRegions)}</span>
                </button>
                <button type="button" class="row" data-focus onClick={() => setHiddenOpen(true)}>
                    <span class="grow">{t.settingsHiddenGroups}</span>
                    <span>
                        {s.hiddenGroups.filter((k) => k.startsWith("g:")).length
                            ? s.hiddenGroups.filter((k) => k.startsWith("g:")).length
                            : t.settingsHiddenGroupsNone}
                    </span>
                </button>
                {s.locks.length && unlocked && !who?.kids ? (
                    <button type="button" class="row" data-focus onClick={() => lockSession.relock()}>
                        <span class="grow">{t.settingsLocksRelock}</span>
                        <span class="muted">{t.settingsLocksRelockSummary}</span>
                    </button>
                ) : null}
                {s.locks.length && !who?.kids ? (
                    <button type="button" class="row" data-focus onClick={clearLocks}>
                        <span class="grow">{t.settingsLocksClear}</span>
                        <span class="muted">{t.settingsLocksCount(s.locks.length)}</span>
                    </button>
                ) : null}
                <button
                    type="button"
                    class="row"
                    data-focus
                    onClick={() => {
                        const at = TUNE_WAITS.indexOf(s.tuneWaitS as (typeof TUNE_WAITS)[number]);
                        const next = TUNE_WAITS[(at + 1) % TUNE_WAITS.length] ?? 8;
                        void saveSettings({ tuneWaitS: next });
                    }}
                >
                    <span class="grow">{t.tuneWait}</span>
                    <span>{t.seconds(s.tuneWaitS)}</span>
                </button>
                <Toggle label={t.autoReconnect} on={s.autoReconnect} onChange={(on) => void saveSettings({ autoReconnect: on })} />
                <p class="muted small">{t.autoReconnectHint}</p>
                <Toggle label={t.backupCopies} on={s.backupCopies} onChange={(on) => void saveSettings({ backupCopies: on })} />
                <p class="muted small">{t.backupCopiesHint}</p>
                <Toggle label={t.autoPlayNext} on={s.autoPlayNext} onChange={(on) => void saveSettings({ autoPlayNext: on })} />
                <button
                    type="button"
                    class="row"
                    data-focus
                    onClick={() => {
                        const choices = [0, 30_000, 60_000, 85_000, 90_000, 120_000] as const;
                        const at = choices.indexOf(s.skipIntroMs as (typeof choices)[number]);
                        const next = choices[(at + 1) % choices.length] ?? 85_000;
                        void saveSettings({ skipIntroMs: next });
                    }}
                >
                    <span class="grow">{t.skipIntroSetting}</span>
                    <span>{s.skipIntroMs === 0 ? t.skipIntroOff : t.seconds(s.skipIntroMs / 1000)}</span>
                </button>
                <button
                    type="button"
                    class="row"
                    data-focus
                    onClick={() => {
                        const at = SKIP_RECAP_MS.indexOf(s.skipRecapMs as (typeof SKIP_RECAP_MS)[number]);
                        void saveSettings({ skipRecapMs: SKIP_RECAP_MS[(at + 1) % SKIP_RECAP_MS.length] ?? 75_000 });
                    }}
                >
                    <span class="grow">{t.skipRecapSetting}</span>
                    <span>{s.skipRecapMs === 0 ? t.skipIntroOff : t.seconds(s.skipRecapMs / 1000)}</span>
                </button>
                <button
                    type="button"
                    class="row"
                    data-focus
                    onClick={() => {
                        const at = SKIP_CREDITS_MS.indexOf(s.skipCreditsMs as (typeof SKIP_CREDITS_MS)[number]);
                        void saveSettings({ skipCreditsMs: SKIP_CREDITS_MS[(at + 1) % SKIP_CREDITS_MS.length] ?? 30_000 });
                    }}
                >
                    <span class="grow">{t.skipCreditsSetting}</span>
                    <span>{s.skipCreditsMs === 0 ? t.skipIntroOff : t.seconds(s.skipCreditsMs / 1000)}</span>
                </button>
                <Toggle label={t.guideGrid} on={s.guideGrid} onChange={(on) => void saveSettings({ guideGrid: on })} />
                <Stepper
                    label={sc.guideDays}
                    choices={SMALL_SETTING_CHOICES.guideDays}
                    value={s.guideDays}
                    format={(d) => sc.days(d)}
                    onChange={(d) => void saveSettings({ guideDays: d })}
                />
                <Stepper
                    label={sc.reminderLead}
                    choices={SMALL_SETTING_CHOICES.reminderLeadMin}
                    value={s.reminderLeadMin}
                    format={(m) => (m === 0 ? sc.reminderAtStart : sc.reminderMinBefore(m))}
                    onChange={(m) => void saveSettings({ reminderLeadMin: m })}
                />
                <button type="button" class="row" data-focus onClick={() => open({ name: "health" })}>
                    <span class="grow">{healthCopy.healthTitle}</span>
                    <span class="muted">{healthCopy.healthSummary}</span>
                </button>
                <button type="button" class="row" data-focus onClick={() => open({ name: "log" })}>
                    {t.log}
                </button>
                <button type="button" class="row danger" data-focus onClick={() => setConfirming(true)}>
                    {t.signOut}
                </button>
                <button type="button" class="row" data-focus onClick={() => open({ name: "whats-new" })}>
                    <span class="grow">{WHATS_NEW[language].version}</span>
                    <span class="muted">
                        {typeof __VERSION__ === "string" ? __VERSION__ : ""} · {WHATS_NEW[language].whatsNew}
                    </span>
                </button>
                <p class="muted small">
                    Tuned {typeof __VERSION__ === "string" ? __VERSION__ : ""} · {t.noContent}
                </p>
            </section>
            {confirming ? <ConfirmSignOut onClose={() => setConfirming(false)} /> : null}
            {askingPin ? (
                <PinPad
                    title={t.parentalPin}
                    hash={accountProfiles.parentalPin}
                    onCancel={() => setAskingPin(false)}
                    onOk={() => {
                        setAskingPin(false);
                        void saveSettings({ hideAdult: false });
                    }}
                />
            ) : null}
            {hiddenOpen ? <HiddenGroupsDialog onClose={() => setHiddenOpen(false)} /> : null}
        </div>
    );
}

function HiddenGroupsDialog(props: { onClose: () => void }) {
    const s = useStore(settings);
    const groups = s.hiddenGroups.filter((k) => k.startsWith("g:"));
    return (
        <div class="dialog-backdrop">
            <Screen class="dialog" layer>
                <h2>{t.settingsHiddenGroups}</h2>
                <p class="muted small">{t.hiddenGroupsHelp}</p>
                {groups.length ? (
                    groups.map((key) => {
                        const name = key.replace(/^g:\d+:/, "");
                        return (
                            <button
                                key={key}
                                type="button"
                                class="row"
                                data-focus
                                onClick={() => void saveSettings({ hiddenGroups: s.hiddenGroups.filter((k) => k !== key) })}
                            >
                                <span class="grow">{name}</span>
                                <span>{t.groupHiddenUndo}</span>
                            </button>
                        );
                    })
                ) : (
                    <p class="muted">{t.settingsHiddenGroupsNone}</p>
                )}
                <div class="buttons" data-row>
                    <Button kind="primary" label={t.back} onClick={props.onClose} />
                </div>
            </Screen>
        </div>
    );
}

/** Settings › Open on's choices in the TV's words, as Android's (home.md). */
function startTabName(tab: StartTab): string {
    const w = FOR_YOU_WORDS[language];
    switch (tab) {
        case "LIVE":
            return t.live;
        case "FAVOURITES":
            return t.favourites;
        case "MOVIES":
            return t.movies;
        case "SHOWS":
            return t.shows;
        case "LAST":
            return w.whereILeftOff;
        default:
            return w.forYou;
    }
}

/** A row that steps through its choices with OK, showing the one in use at its end. */
function Choice(props: { label: string; value: string; onClick: () => void }) {
    return (
        <button type="button" class="row" data-focus onClick={props.onClick}>
            <span class="grow">{props.label}</span>
            <span>{props.value}</span>
        </button>
    );
}

const SIZES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const BOTTOMS = [0, 0.04, 0.08, 0.12, 0.16, 0.24, 0.32, 0.4];
/** The Android app's languages, each in its own words, after the stream's own choice (""). */
const AUDIO_LANGUAGES: readonly (readonly [string, string])[] = [
    ["en", "English"],
    ["es", "Español"],
    ["pt", "Português"],
    ["fr", "Français"],
    ["de", "Deutsch"],
    ["it", "Italiano"],
    ["tr", "Türkçe"],
    ["ru", "Русский"],
    ["pl", "Polski"],
    ["ar", "العربية"],
    ["hi", "हिन्दी"],
    ["zh", "中文"],
];

/** The next step up from `value`, wrapping round; a value set elsewhere (the phone's slider) goes to the next one above. */
const nextStep = (steps: readonly number[], value: number) => steps.find((x) => x > value + 0.001) ?? steps[0];
const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Settings › Captions: how captions look, matching the Android app's (player.md › Captions), with a preview. */
function Captions() {
    const s = useStore(settings);
    const c = s.captions;
    const save = (next: Partial<CaptionStyle>) => void saveSettings({ captions: { ...settings.get().captions, ...next } });
    const audioAt = AUDIO_LANGUAGES.findIndex(([code]) => code === s.audioLanguage);
    return (
        <section>
            <h2>{t.captions}</h2>
            <Toggle label={t.captionsShow} on={c.enabled} onChange={(on) => save({ enabled: on })} />
            <Toggle label={t.captionsReplay} on={c.replay} onChange={(on) => save({ replay: on })} />
            <p class="muted small">{t.captionsReplayHint}</p>
            <Choice label={t.captionsSize} value={percent(c.textScale)} onClick={() => save({ textScale: nextStep(SIZES, c.textScale) })} />
            <Choice
                label={t.captionsFont}
                value={t.captionFonts[c.font]}
                onClick={() => save({ font: nextChoice(CAPTION_FONTS, c.font) })}
            />
            <Toggle label={t.captionsBold} on={c.bold} onChange={(on) => save({ bold: on })} />
            <Choice
                label={t.captionsEdge}
                value={t.captionEdges[c.edge]}
                onClick={() => save({ edge: nextChoice(CAPTION_EDGES, c.edge) })}
            />
            <Choice
                label={t.captionsBottom}
                value={percent(c.bottomPadding)}
                onClick={() => save({ bottomPadding: nextStep(BOTTOMS, c.bottomPadding) })}
            />
            <div class="caption-preview" aria-hidden="true">
                <span class="caption-overlay" style={captionOverlayStyle(c) as CSSProperties}>
                    {t.captionsPreview}
                </span>
            </div>
            <div class="buttons" data-row>
                <Button label={t.captionsReset} onClick={() => save(resetCaptionStyle(c))} />
            </div>
            <Choice
                label={t.audioLanguage}
                value={audioAt < 0 ? t.languageDefault : AUDIO_LANGUAGES[audioAt][1]}
                onClick={() => void saveSettings({ audioLanguage: AUDIO_LANGUAGES[audioAt + 1]?.[0] ?? "" })}
            />
        </section>
    );
}

/** Settings › Subtitles when OPENSUBTITLES_API_KEY is built in: auto-find and preferred language. Account stays on the phone. */
function SubtitlesSection(props: { s: ReturnType<typeof settings.get> }) {
    const [user, setUser] = useState<string | null>(null);
    useEffect(() => {
        void opensubtitles.account().then((a) => setUser(a?.username ?? null));
    }, []);
    const lang = props.s.captionLanguage;
    const langLabel = !lang ? t.settingsCaptionLanguageAny : (t.languageNames[lang] ?? lang);
    return (
        <section>
            <h2>{t.settingsSubtitles}</h2>
            <Toggle
                label={t.settingsAutoSubtitles}
                on={props.s.autoSubtitles}
                onChange={(on) => void saveSettings({ autoSubtitles: on })}
            />
            <p class="muted small">{t.settingsAutoSubtitlesHint}</p>
            <button
                type="button"
                class="row"
                data-focus
                onClick={() => {
                    const at = CAPTION_LANGUAGES.indexOf(lang as (typeof CAPTION_LANGUAGES)[number]);
                    const next = CAPTION_LANGUAGES[(at + 1) % CAPTION_LANGUAGES.length] ?? "";
                    void saveSettings({ captionLanguage: next });
                }}
            >
                <span class="grow">{t.settingsCaptionLanguage}</span>
                <span>{langLabel}</span>
            </button>
            <p class="muted small">{user ? t.settingsOpensubtitlesAccountSet(user) : t.settingsOpensubtitlesAccountSummary}</p>
        </section>
    );
}

function RecordingsSection() {
    const s = useStore(settings);
    const list = useStore(recordings).filter((r) => !r.writing && r.durationMs > 0);
    return (
        <section>
            <h2>{t.recordings}</h2>
            <p class="muted small">{t.recordingAlarmNote}</p>
            <Stepper
                label={sc.recordPadding}
                choices={SMALL_SETTING_CHOICES.recordPaddingMin}
                value={s.recordPaddingMin}
                format={(m) => (m === 0 ? sc.recordPaddingOff : sc.recordPaddingMin(m))}
                onChange={(m) => void saveSettings({ recordPaddingMin: m })}
            />
            <SeriesRulesBlock />
            {!list.length ? <p class="muted">{t.noRecordings}</p> : null}
            {list.map((r) => (
                <div class="row" key={r.id} data-row>
                    <span class="grow">
                        {r.title ?? r.channel}
                        <span class="muted"> · {r.channel}</span>
                    </span>
                    <Button label={t.playRecording} onClick={() => void playRecording(r)} />
                    <Button label={t.deleteRecording} onClick={() => void deleteRecording(r.id)} />
                </div>
            ))}
        </section>
    );
}

function SeriesRulesBlock() {
    const [rules, setRules] = useState<{ id: number; title: string; channelName: string; anyChannel?: boolean }[]>([]);
    useEffect(() => {
        let alive = true;
        void import("@tuned/shared/series-rules").then(async ({ activeSeriesRules }) => {
            const { kv } = await import("../db.ts");
            const list = await activeSeriesRules(kv);
            if (alive) setRules([...list]);
        });
        return () => {
            alive = false;
        };
    }, []);
    return (
        <div>
            <h3>{t.seriesRules}</h3>
            <p class="muted small">{t.seriesRulesNote}</p>
            {!rules.length ? <p class="muted">{t.seriesRulesEmpty}</p> : null}
            {rules.map((r) => (
                <div class="row" key={r.id} data-row>
                    <span class="grow">
                        {r.title}
                        <span class="muted"> · {r.anyChannel ? t.seriesRuleAnyChannel : r.channelName}</span>
                    </span>
                    <Button
                        label={t.seriesRuleRemove}
                        onClick={() => {
                            void import("@tuned/shared/series-rules").then(async ({ removeSeriesRule }) => {
                                const { kv } = await import("../db.ts");
                                await removeSeriesRule(kv, r.id);
                                setRules((prev) => prev.filter((x) => x.id !== r.id));
                                const { runBackupSync } = await import("../app.ts");
                                void runBackupSync();
                            });
                        }}
                    />
                </div>
            ))}
        </div>
    );
}

function ConfirmSignOut(props: { onClose: () => void }) {
    const [busy, setBusy] = useState(false);
    return (
        <div class="dialog-backdrop">
            <Screen class="dialog" layer>
                <p>{t.signOutConfirm}</p>
                <div class="buttons" data-row>
                    <Button start label={t.cancel} onClick={props.onClose} />
                    <Button
                        label={t.signOut}
                        busy={busy}
                        onClick={() => {
                            setBusy(true);
                            void signOutEverything().finally(props.onClose);
                        }}
                    />
                </div>
                {busy ? <Spinner small /> : null}
            </Screen>
        </div>
    );
}
