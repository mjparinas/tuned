// Settings on the TV: the Tuned account (Premium), Trakt and Simkl, playlists, Refresh now with its progress and how it ended, captions
// and the preferred audio language, channel numbers, adult groups, the app log and signing out of everything. Every button answers at once (settings.md).
import type { CSSProperties } from "preact";
import { useState } from "preact/hooks";
import {
    CAPTION_EDGES,
    CAPTION_FONTS,
    captionOverlayStyle,
    nextChoice,
    resetCaptionStyle,
    type CaptionStyle,
} from "@tuned/shared/captions";
import {
    account,
    canAddPlaylist,
    currentId,
    currentProfile,
    nameOf,
    playlists,
    profileId,
    profiles,
    refresh,
    refreshNow,
    removePlaylist,
    saveSettings,
    settings,
    signOutEverything,
    switchPlaylist,
    tunedAccount,
} from "../app.ts";
import { TUNE_WAITS } from "../browse.ts";
import { useStore } from "../state.ts";
import { ago, t } from "../strings.ts";
import { tmdb } from "../tmdb-client.ts";
import { open } from "./nav.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { StepLine } from "./loading.tsx";
import { Avatar, PinPad } from "./profiles.tsx";
import { ManageLists } from "./add-to-list.tsx";
import { Services } from "./services.tsx";

function Toggle(props: { label: string; on: boolean; onChange: (on: boolean) => void }) {
    return (
        <button type="button" class="row toggle" data-focus role="switch" aria-checked={props.on} onClick={() => props.onChange(!props.on)}>
            <span>{props.label}</span>
            <span class={props.on ? "switch on" : "switch"}>{props.on ? t.on : t.off}</span>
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
    const accountProfiles = useStore(profiles);
    useStore(profileId);
    const who = currentProfile();
    const usingList = lists.find((p) => p.id === using);
    return (
        <div class="settings" style={{ height: `${props.height}px` }}>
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
                        </div>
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
            </section>
            <Services />
            <section>
                <h2>{t.playlists}</h2>
                <div class="buttons" data-row>
                    <Button
                        start
                        kind="primary"
                        label={r.running ? t.refreshing : t.refreshNow}
                        busy={r.running}
                        onClick={() => void refreshNow()}
                    />
                </div>
                {r.running && r.step ? <StepLine step={r.step} /> : null}
                {!r.running && r.error ? (
                    <p class="error">
                        {t.refreshFailed} {t.loadFailed[r.error] ?? ""}
                    </p>
                ) : null}
                {!r.running && !r.error && usingList?.refreshedAt ? <p class="muted">{t.upToDate(ago(usingList.refreshedAt))}</p> : null}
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
            <section>
                <h2>{t.settings}</h2>
                <Toggle label={t.channelNumbers} on={s.channelNumbers} onChange={(on) => void saveSettings({ channelNumbers: on })} />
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
                <Toggle label={t.guideGrid} on={s.guideGrid} onChange={(on) => void saveSettings({ guideGrid: on })} />
                <button type="button" class="row" data-focus onClick={() => open({ name: "log" })}>
                    {t.log}
                </button>
                <button type="button" class="row danger" data-focus onClick={() => setConfirming(true)}>
                    {t.signOut}
                </button>
                <p class="muted small">
                    Tuned {typeof __VERSION__ === "string" ? __VERSION__ : ""} · {t.noContent}
                </p>
                {tmdb.enabled ? <p class="muted small">{t.tmdbNotice}</p> : null}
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
        </div>
    );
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
