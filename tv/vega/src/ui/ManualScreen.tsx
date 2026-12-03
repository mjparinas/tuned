// Typing a login with the remote, for someone without a phone: an Xtream login (a pasted get.php link fills all
// three boxes, as on Android), an M3U link, or a Plex / Jellyfin / Emby media server. The stick's own keyboard opens
// on each box.
import * as React from "react";
import { Text, TextInput, View } from "react-native";
import { checkMediaLogin, mediaLogin, type MediaProduct } from "@tuned/shared/mediaserver";
import type { AppModel } from "../app/model";
import type { Login } from "../core/models";
import { asFetch } from "../core/mediaFetch";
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
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    secret?: boolean;
    start?: boolean;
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
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={{
                    minHeight: dp(44),
                    borderRadius: dp(14),
                    borderWidth: dp(2),
                    borderColor: focused ? colours.focus : colours.line,
                    backgroundColor: colours.card,
                    color: colours.text,
                    fontSize: dp(16),
                    paddingHorizontal: dp(14),
                }}
            />
        </View>
    );
}

type Kind = "xtream" | "link" | "media";

export function ManualScreen({ model }: { model: AppModel }) {
    const dp = useDp();
    const [kind, setKind] = React.useState<Kind>("xtream");
    const [product, setProduct] = React.useState<MediaProduct>("jellyfin");
    const [server, setServer] = React.useState("");
    const [username, setUsername] = React.useState("");
    const [password, setPassword] = React.useState("");
    const [playlist, setPlaylist] = React.useState("");
    const [guide, setGuide] = React.useState("");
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
        let login: Login | null = null;
        if (kind === "xtream" && server.trim() && username.trim() && password)
            login = { kind, server: server.trim(), username: username.trim(), password };
        if (kind === "link" && playlist.trim()) {
            const pasted = fromLink(playlist);
            login = pasted ?? {
                kind,
                playlistUrl: withScheme(playlist.trim()),
                guideUrl: guide.trim() ? withScheme(guide.trim()) : undefined,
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
        if (!login)
            return setProblem(
                kind === "xtream" ? t.fillXtream : kind === "link" ? t.fillLink : product === "plex" ? t.fillPlex : t.fillMedia,
            );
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
                <View style={{ flexDirection: "row", gap: dp(10), flexWrap: "wrap" }}>
                    <Button label={t.xtream} filled={kind === "xtream"} onPress={() => setKind("xtream")} />
                    <Button label={t.link} filled={kind === "link"} onPress={() => setKind("link")} />
                    <Button label={t.mediaServer} filled={kind === "media"} onPress={() => setKind("media")} />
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
                    </>
                ) : kind === "link" ? (
                    <>
                        <Field label={t.playlistUrl} value={playlist} onChange={setPlaylist} start />
                        <Field label={t.guideUrl} value={guide} onChange={setGuide} />
                    </>
                ) : (
                    <>
                        <Field label={t.server} value={server} onChange={setServer} start />
                        {product !== "plex" ? <Field label={t.username} value={username} onChange={setUsername} /> : null}
                        <Field label={product === "plex" ? t.plexToken : t.password} value={password} onChange={setPassword} secret />
                        <Field label={t.guideUrl} value={guide} onChange={setGuide} />
                    </>
                )}
                {problem ? <Text style={{ color: colours.danger, fontSize: dp(14) }}>{problem}</Text> : null}
                <View style={{ flexDirection: "row", gap: dp(12), marginTop: dp(4) }}>
                    <Button label={busy ? t.checkingLogin : t.signIn} filled onPress={submit} />
                    <Button label={t.back} onPress={() => model.go("signin")} />
                </View>
            </View>
            <Text style={{ color: colours.muted, fontSize: dp(12) }}>{t.noContent}</Text>
        </Screen>
    );
}

const withScheme = (url: string) => (/^[a-z]+:\/\//i.test(url) ? url : `http://${url}`);
