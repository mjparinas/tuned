// Adding a playlist, and signing in to the Tuned account, with a phone: a code and its QR code on the TV, the phone
// sends the login (sealed so only this TV can open it) or signs the TV in (onboarding.md › TV sign-in). Typing a login
// with the remote is the other way in, including a MAC portal or a local M3U file from the TV's file picker. Free is
// one playlist; more is Premium through the account (premium.md).
import { useEffect, useRef, useState } from "preact/hooks";
import {
    checkMediaLogin,
    fileBaseName,
    fileLogin,
    fromLink,
    m3uLogin,
    mediaLogin,
    stalkerLogin,
    xtreamLogin,
    type MediaProduct,
    type PlaylistLogin,
    type SignInCode,
} from "@tuned/shared";
import { account, addPlaylist, canAddPlaylist, playlists, restoreAccountOnWelcome, tunedAccount } from "../app.ts";
import { log } from "../log.ts";
import { BadPlaylistFile, readPickedFile, storePlaylistFile } from "../playlist-files.ts";
import { tvFetch } from "../net.ts";
import { t } from "../strings.ts";
import { back, open } from "./nav.ts";
import { Brand, Button, Qr, Screen, Spinner } from "./parts.tsx";

const POLL = 3000;

export function SignIn(props: { purpose: "playlist" | "account"; welcome?: boolean }) {
    const [code, setCode] = useState<SignInCode | null>(null);
    const [failed, setFailed] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [arrived, setArrived] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [now, setNow] = useState(Date.now());
    const alive = useRef(true);

    useEffect(() => {
        alive.current = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        setCode(null);
        setFailed(false);
        setProblem(null);
        const poll = async (c: SignInCode) => {
            if (!alive.current) return;
            const taken = await tunedAccount.take(c);
            if (!alive.current) return;
            if (taken.kind === "waiting" || taken.kind === "unreachable") {
                timer = setTimeout(() => void poll(c), POLL);
                return;
            }
            if (taken.kind === "gone") {
                setAttempt((a) => a + 1);
                return;
            }
            account.set(await tunedAccount.state());
            if (taken.kind === "signed in") {
                setArrived(t.signedInPremium);
                const next = await tunedAccount.refresh();
                if (!alive.current) return;
                account.set(next);
                // Welcome: restore the account's playlists and open FirstLoad (as Android TvSignIn / Vega do).
                // From Settings, just go back — playlists are already on the TV.
                if (props.welcome) {
                    const outcome = await restoreAccountOnWelcome();
                    if (!alive.current) return;
                    if (outcome !== "restored") {
                        setArrived(null);
                        setProblem(outcome === "offline" ? t.relayOffline : t.noPlaylistOnAccount);
                    }
                    return;
                }
                setTimeout(() => back(), 1200);
                return;
            }
            setArrived(t.arrived);
            // Free keeps one playlist; with Premium every one the phone sent is added.
            const wanted = account.get().premium ? taken.playlists : taken.playlists.slice(0, playlists.get().length ? 0 : 1);
            for (const login of wanted) await addPlaylist(login);
            if (!props.welcome) back();
        };
        void tunedAccount.newCode().then((c) => {
            if (!alive.current) return;
            if (!c) {
                setFailed(true);
                return;
            }
            setCode(c);
            void poll(c);
        });
        const tick = setInterval(() => setNow(Date.now()), 15_000);
        return () => {
            alive.current = false;
            clearTimeout(timer);
            clearInterval(tick);
        };
    }, [attempt]);

    const minutes = code ? Math.max(1, Math.ceil((code.expiresAt - now) / 60_000)) : 0;
    return (
        <Screen class="signin">
            <Brand />
            <div class="signin-body">
                <div class="signin-text">
                    <h1>{props.purpose === "account" ? t.accountSignIn : props.welcome ? t.welcome : t.signInTitle}</h1>
                    <p>{t.signInWhat}</p>
                    {arrived ? (
                        <p class="ok">
                            <Spinner small /> {arrived}
                        </p>
                    ) : failed || problem ? (
                        <>
                            <p class="error">{problem ?? t.relayOffline}</p>
                            <div class="buttons" data-row>
                                <Button start kind="primary" label={t.tryAgain} onClick={() => setAttempt((a) => a + 1)} />
                            </div>
                        </>
                    ) : code ? (
                        <>
                            <p>
                                {t.signInStep1} <strong>tunedplayer.com/tv</strong> {t.signInStep2}
                            </p>
                            <p class="code" aria-label={code.code.split("").join(" ")}>
                                {code.display}
                            </p>
                            <p class="muted">{t.signInDigits(code.digits)}</p>
                            <p class="muted">{t.codeExpiresIn(minutes)}</p>
                        </>
                    ) : (
                        <p>
                            <Spinner small /> {t.gettingCode}
                        </p>
                    )}
                    {props.purpose === "playlist" ? (
                        <div class="buttons" data-row>
                            <Button start={!failed} label={t.typeInstead} onClick={() => open({ name: "manual" })} />
                        </div>
                    ) : null}
                    <p class="muted small">{t.noContent}</p>
                </div>
                {code && !arrived ? <Qr text={code.link} size={420} /> : null}
            </div>
        </Screen>
    );
}

type ManualKind = "xtream" | "link" | "stalker" | "media" | "file";

/** Typing an Xtream login, a playlist link, a MAC portal, a media server, or picking a local M3U file with the remote and the TV's keyboard. */
export function Manual() {
    const [kind, setKind] = useState<ManualKind>("xtream");
    const [product, setProduct] = useState<MediaProduct>("jellyfin");
    const [fields, setFields] = useState({ server: "", username: "", password: "", url: "", guide: "", portal: "", mac: "", name: "" });
    const [picked, setPicked] = useState<{ file: File; label: string } | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);

    const field = (name: keyof typeof fields, label: string, type: "text" | "url" | "password" = "text") => (
        <label class="field-row">
            <span>{label}</span>
            <input
                class="field"
                data-focus
                type={type as "text"}
                autocomplete="off"
                autocapitalize="off"
                spellcheck={false}
                value={fields[name]}
                onInput={(e) => setFields({ ...fields, [name]: (e.currentTarget as HTMLInputElement).value })}
            />
        </label>
    );

    const onPick = (e: Event) => {
        const input = e.currentTarget as HTMLInputElement;
        const file = input.files?.[0] ?? null;
        input.value = "";
        if (!file) return;
        setPicked({ file, label: file.name || t.fileChosen });
        setProblem(null);
    };

    const submit = () => {
        if (!canAddPlaylist()) {
            setProblem(t.premiumForMore);
            return;
        }
        if (kind === "file") {
            if (!picked) {
                setProblem(t.fillFile);
                return;
            }
            setBusy(true);
            setProblem(null);
            void (async () => {
                try {
                    const text = await readPickedFile(picked.file);
                    const storageId = await storePlaylistFile(text);
                    const login = fileLogin(storageId, fields.guide, fields.name.trim() || fileBaseName(picked.label));
                    if (!login) throw new Error("missing file login");
                    await addPlaylist(login);
                    back();
                    if (playlists.get().length > 1) back();
                } catch (error) {
                    log("Manual", String((error as Error)?.message ?? error));
                    setProblem(error instanceof BadPlaylistFile ? t.badFile : t.fileReadFailed);
                    setBusy(false);
                }
            })();
            return;
        }
        let login: PlaylistLogin | null = null;
        if (kind === "xtream") login = xtreamLogin(fields.server, fields.username, fields.password, fields.name);
        else if (kind === "link")
            login = fromLink(fields.url, fields.guide, fields.name) ?? m3uLogin(fields.url, fields.guide, fields.name);
        else if (kind === "stalker") login = stalkerLogin(fields.portal, fields.mac, fields.guide, fields.name);
        else if (kind === "media") login = mediaLogin(product, fields.server, fields.username, fields.password, fields.guide, fields.name);
        if (!login) {
            setProblem(
                kind === "xtream"
                    ? t.fillXtream
                    : kind === "stalker"
                      ? t.fillStalker
                      : kind === "link"
                        ? t.fillLink
                        : product === "plex"
                          ? t.fillPlex
                          : t.fillMedia,
            );
            return;
        }
        setBusy(true);
        setProblem(null);
        const run = async () => {
            if (login.kind === "media") {
                const ok = await checkMediaLogin(tvFetch, login);
                if (!ok) {
                    setProblem(t.mediaRefused);
                    setBusy(false);
                    return;
                }
            }
            await addPlaylist(login);
            back();
            if (playlists.get().length > 1) back();
        };
        void run().catch((error: unknown) => {
            log("Manual", String((error as Error)?.message ?? error));
            setProblem(t.loadFailed.unreachable);
            setBusy(false);
        });
    };

    const kindLabel = (k: typeof kind) =>
        k === "xtream" ? t.xtream : k === "stalker" ? t.stalker : k === "media" ? t.mediaServer : k === "file" ? t.file : t.link;

    return (
        <Screen class="manual">
            <Brand />
            <h1>{t.typeInstead}</h1>
            <div class="groups" data-row role="tablist">
                {(["xtream", "link", "stalker", "media", "file"] as const).map((k) => (
                    <button
                        key={k}
                        type="button"
                        role="tab"
                        aria-selected={kind === k}
                        class={kind === k ? "chip picked" : "chip"}
                        data-focus
                        data-start={k === "xtream" ? "" : undefined}
                        onClick={() => setKind(k)}
                    >
                        {kindLabel(k)}
                    </button>
                ))}
            </div>
            {kind === "media" ? (
                <div class="groups" data-row role="tablist">
                    {(["plex", "jellyfin", "emby"] as const).map((p) => (
                        <button
                            key={p}
                            type="button"
                            role="tab"
                            aria-selected={product === p}
                            class={product === p ? "chip picked" : "chip"}
                            data-focus
                            onClick={() => setProduct(p)}
                        >
                            {p === "plex" ? t.plex : p === "jellyfin" ? t.jellyfin : t.emby}
                        </button>
                    ))}
                </div>
            ) : null}
            {kind === "xtream" ? (
                <>
                    {field("server", t.server, "url")}
                    {field("username", t.username)}
                    {field("password", t.password, "password")}
                    {field("name", t.playlistName)}
                </>
            ) : kind === "stalker" ? (
                <>
                    {field("portal", t.portal, "url")}
                    {field("mac", t.mac)}
                    {field("guide", t.guideUrl, "url")}
                    {field("name", t.playlistName)}
                </>
            ) : kind === "link" ? (
                <>
                    {field("url", t.playlistUrl, "url")}
                    {field("guide", t.guideUrl, "url")}
                    {field("name", t.playlistName)}
                </>
            ) : kind === "media" ? (
                <>
                    {field("server", t.server, "url")}
                    {product !== "plex" ? field("username", t.username) : null}
                    {field("password", product === "plex" ? t.plexToken : t.password, "password")}
                    {field("guide", t.guideUrl, "url")}
                </>
            ) : (
                <>
                    <p class="muted">{t.fileHint}</p>
                    <input
                        ref={fileInput}
                        type="file"
                        accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain,*/*"
                        style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
                        tabIndex={-1}
                        aria-hidden="true"
                        onChange={onPick}
                    />
                    <div class="buttons" data-row>
                        <Button start label={picked ? t.fileReplace : t.chooseFile} onClick={() => fileInput.current?.click()} />
                    </div>
                    {picked ? <p class="ok">{picked.label}</p> : null}
                    {field("name", t.playlistName)}
                    {field("guide", t.guideUrl, "url")}
                </>
            )}
            {problem ? <p class="error">{problem}</p> : null}
            <div class="buttons" data-row>
                <Button kind="primary" label={t.add} busy={busy} onClick={submit} />
                <Button label={t.back} onClick={() => back()} />
            </div>
        </Screen>
    );
}
