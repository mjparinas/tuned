// Settings on the TV: the Tuned account (Premium), Trakt and Simkl, playlists, Refresh now with its progress and how it ended, channel
// numbers, adult groups, the app log and signing out of everything. Every button answers at once (settings.md).
import { useEffect, useState } from "preact/hooks";
import {
    account,
    backup,
    backupNow,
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
import { CAPTION_LANGUAGES, opensubtitles, subtitleSearchOn } from "../subtitles.ts";
import { tmdb } from "../tmdb-client.ts";
import { open } from "./nav.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { StepLine } from "./loading.tsx";
import { Avatar, PinPad } from "./profiles.tsx";
import { deleteRecording, playRecording, recordings } from "../recording.ts";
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
    const backupState = useStore(backup);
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
                            <Button
                                label={backupState.busy ? t.backingUp : t.backUpNow}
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
            <section>
                <h2>{t.settings}</h2>
                <Toggle label={t.channelNumbers} on={s.channelNumbers} onChange={(on) => void saveSettings({ channelNumbers: on })} />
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
    const list = useStore(recordings).filter((r) => !r.writing && r.durationMs > 0);
    return (
        <section>
            <h2>{t.recordings}</h2>
            <p class="muted small">{t.recordingAlarmNote}</p>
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
