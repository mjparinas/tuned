// Typing a login with the remote, for someone without a phone: an Xtream login (a pasted get.php link fills all three
// boxes, as on Android), an M3U link, a MAC portal, a Plex / Jellyfin / Emby media server, or a local M3U file. Vega's
// sandbox has no system file picker, so the file tab pastes the playlist text; Tuned keeps its own copy on the stick.
import * as React from "react";
import { Text, TextInput, View } from "react-native";
import { stalkerLogin } from "@tuned/shared/login";
import { checkMediaLogin, mediaLogin, type MediaProduct } from "@tuned/shared/mediaserver";
import type { AppModel } from "../app/model";
import type { Login } from "../core/models";
import { asFetch } from "../core/mediaFetch";
import { BadPlaylistFile } from "../core/playlist-files";
import { fromLink } from "../core/xtream";
import { Brand, Button, Screen } from "./parts";
import { t } from "./strings";
import { colours, useDp } from "./theme";

function Field({
    label,
    value,
    onChange,
    secret,
    start,
    multiline,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    secret?: boolean;
    start?: boolean;
    multiline?: boolean;
}) {
    const dp = useDp();
    const [focused, setFocused] = React.useState(false);
    return (
        <View style={{ gap: dp(6) }}>
            <Text style={{ color: colours.muted, fontSize: dp(13) }}>{label}</Text>
            <TextInput
                accessibilityLabel={label}
                hasTVPreferredFocus={start}
                value={value}
                onChangeText={onChange}
                secureTextEntry={secret}
                autoCapitalize="none"
                autoCorrect={false}
                multiline={multiline}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={{
                    minHeight: dp(multiline ? 120 : 44),
                    borderRadius: dp(14),
                    borderWidth: dp(2),
                    borderColor: focused ? colours.focus : colours.line,
                    backgroundColor: colours.card,
                    color: colours.text,
                    fontSize: dp(16),
                    paddingHorizontal: dp(14),
                    paddingVertical: dp(multiline ? 12 : 0),
                    textAlignVertical: multiline ? "top" : "center",
                }}
            />
        </View>
    );
}

type Kind = "xtream" | "link" | "stalker" | "media" | "file";

export function ManualScreen({ model }: { model: AppModel }) {
    const dp = useDp();
    const [kind, setKind] = React.useState<Kind>("xtream");
    const [product, setProduct] = React.useState<MediaProduct>("jellyfin");
    const [server, setServer] = React.useState("");
    const [username, setUsername] = React.useState("");
    const [password, setPassword] = React.useState("");
    const [playlist, setPlaylist] = React.useState("");
    const [guide, setGuide] = React.useState("");
    const [portal, setPortal] = React.useState("");
    const [mac, setMac] = React.useState("");
    const [name, setName] = React.useState("");
    const [fileText, setFileText] = React.useState("");
    const [problem, setProblem] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);

    const typedServer = (value: string) => {
        const pasted = fromLink(value);
        if (pasted) {
            setServer(pasted.server);
            setUsername(pasted.username);
            setPassword(pasted.password);
        } else setServer(value);
    };

    const submit = () => {
        if (kind === "file") {
            if (!fileText.trim()) return setProblem(t.fillFile);
            setProblem(null);
            setBusy(true);
            void model.usePlaylistFile(fileText, guide, name).catch((error: unknown) => {
                setBusy(false);
                setProblem(error instanceof BadPlaylistFile ? t.badFile : t.fileReadFailed);
            });
            return;
        }
        let login: Login | null = null;
        if (kind === "xtream" && server.trim() && username.trim() && password)
            login = { kind, server: server.trim(), username: username.trim(), password, name: name.trim() || undefined };
        if (kind === "link" && playlist.trim()) {
            const pasted = fromLink(playlist);
            login = pasted ?? {
                kind,
                playlistUrl: withScheme(playlist.trim()),
                guideUrl: guide.trim() ? withScheme(guide.trim()) : undefined,
                name: name.trim() || undefined,
            };
        }
        if (kind === "stalker") {
            const made = stalkerLogin(portal, mac, guide, name);
            if (made?.kind === "stalker")
                login = {
                    kind: "stalker",
                    portal: made.portal,
                    mac: made.mac,
                    guideUrl: made.guideUrl || undefined,
                    name: made.name || undefined,
                };
        }
        if (kind === "media") {
            const media = mediaLogin(product, server, username, password, guide);
            if (media)
                login = {
                    kind: "media",
                    product: media.product,
                    server: media.server,
                    username: media.username,
                    password: media.password,
                    guideUrl: media.guideUrl || undefined,
                    name: media.name || undefined,
                };
        }
        if (!login) {
            return setProblem(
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
        }
        setProblem(null);
        setBusy(true);
        void (async () => {
            if (login.kind === "media") {
                const ok = await checkMediaLogin(asFetch(model.services.http), {
                    kind: "media",
                    product: login.product,
                    server: login.server,
                    username: login.username,
                    password: login.password,
                    guideUrl: login.guideUrl ?? "",
                    name: login.name ?? "",
                });
                if (!ok) {
                    setProblem(t.mediaRefused);
                    setBusy(false);
                    return;
                }
            }
            await model.useLogin(login);
        })().catch(() => {
            setProblem(t.failed.unreachable);
            setBusy(false);
        });
    };

    return (
        <Screen>
            <Brand />
            <View style={{ flex: 1, maxWidth: dp(560), gap: dp(14), marginTop: dp(18) }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: dp(10) }}>
                    <Button label={t.xtream} filled={kind === "xtream"} onPress={() => setKind("xtream")} />
                    <Button label={t.link} filled={kind === "link"} onPress={() => setKind("link")} />
                    <Button label={t.stalker} filled={kind === "stalker"} onPress={() => setKind("stalker")} />
                    <Button label={t.mediaServer} filled={kind === "media"} onPress={() => setKind("media")} />
                    <Button label={t.file} filled={kind === "file"} onPress={() => setKind("file")} />
                </View>
                {kind === "media" ? (
                    <View style={{ flexDirection: "row", gap: dp(10) }}>
                        <Button label={t.plex} filled={product === "plex"} onPress={() => setProduct("plex")} />
                        <Button label={t.jellyfin} filled={product === "jellyfin"} onPress={() => setProduct("jellyfin")} />
                        <Button label={t.emby} filled={product === "emby"} onPress={() => setProduct("emby")} />
                    </View>
                ) : null}
                {kind === "xtream" ? (
                    <>
                        <Field label={t.server} value={server} onChange={typedServer} start />
                        <Field label={t.username} value={username} onChange={setUsername} />
                        <Field label={t.password} value={password} onChange={setPassword} secret />
                        <Field label={t.playlistName} value={name} onChange={setName} />
                    </>
                ) : kind === "stalker" ? (
                    <>
                        <Field label={t.portal} value={portal} onChange={setPortal} start />
                        <Field label={t.mac} value={mac} onChange={setMac} />
                        <Field label={t.guideUrl} value={guide} onChange={setGuide} />
                        <Field label={t.playlistName} value={name} onChange={setName} />
                    </>
                ) : kind === "link" ? (
                    <>
                        <Field label={t.playlistUrl} value={playlist} onChange={setPlaylist} start />
                        <Field label={t.guideUrl} value={guide} onChange={setGuide} />
                        <Field label={t.playlistName} value={name} onChange={setName} />
                    </>
                ) : kind === "media" ? (
                    <>
                        <Field label={t.server} value={server} onChange={setServer} start />
                        {product !== "plex" ? <Field label={t.username} value={username} onChange={setUsername} /> : null}
                        <Field label={product === "plex" ? t.plexToken : t.password} value={password} onChange={setPassword} secret />
                        <Field label={t.guideUrl} value={guide} onChange={setGuide} />
                    </>
                ) : (
                    <>
                        <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.fileHint}</Text>
                        <Field label={t.fileContents} value={fileText} onChange={setFileText} start multiline />
                        <Field label={t.playlistName} value={name} onChange={setName} />
                        <Field label={t.guideUrl} value={guide} onChange={setGuide} />
                    </>
                )}
                {problem ? <Text style={{ color: colours.danger, fontSize: dp(14) }}>{problem}</Text> : null}
                <View style={{ flexDirection: "row", gap: dp(12), marginTop: dp(4) }}>
                    <Button label={busy ? t.checkingLogin : t.signIn} filled busy={busy} onPress={submit} />
                    <Button label={t.back} onPress={() => model.go("signin")} />
                </View>
            </View>
            <Text style={{ color: colours.muted, fontSize: dp(12) }}>{t.noContent}</Text>
        </Screen>
    );
}

const withScheme = (url: string) => (/^[a-z]+:\/\//i.test(url) ? url : `http://${url}`);
