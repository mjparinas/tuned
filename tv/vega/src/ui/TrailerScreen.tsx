// YouTube trailer in Amazon's WebView (docs/decisions/vega.md): TMDB only gives a YouTube id, and Vega can't open
// the YouTube app, so the official embed plays here. Back closes it and returns to the title page. The IPTV stream
// is stopped before this opens (one connection). Tuned keeps the stick's Back key (allowSystemKeyEvents false) and
// start focus on the on-screen Back button; Down moves into the WebView for YouTube's own chrome when the stick allows it.
import { WebView } from "@amazon-devices/webview";
import * as React from "react";
import { Text, View } from "react-native";
import type { AppModel, State } from "../app/model";
import { Brand, Button, Screen } from "./parts";
import { t } from "./strings";
import { colours, useDp } from "./theme";
import { trailerAllowSystemKeyEvents, trailerSource, youtubeId } from "./trailer";

export function TrailerScreen({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const id = state.trailer ? youtubeId(state.trailer) : null;
    const [failed, setFailed] = React.useState(false);

    if (!id) {
        return (
            <Screen>
                <Brand />
                <View style={{ flex: 1, justifyContent: "center", gap: dp(16), maxWidth: dp(520) }}>
                    <Text style={{ color: colours.text, fontSize: dp(20), fontWeight: "600" }}>{t.trailer}</Text>
                    <Text style={{ color: colours.muted, fontSize: dp(15), lineHeight: dp(22) }}>{t.trailerFailed}</Text>
                    <View style={{ flexDirection: "row" }}>
                        <Button label={t.back} filled start onPress={() => model.closeTrailer()} />
                    </View>
                </View>
            </Screen>
        );
    }

    return (
        <Screen>
            <Brand />
            <View style={{ flex: 1, marginTop: dp(12), gap: dp(10) }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: dp(12) }}>
                    <View style={{ flex: 1, gap: dp(4) }}>
                        <Text style={{ color: colours.text, fontSize: dp(18), fontWeight: "600" }}>{t.trailer}</Text>
                        <Text style={{ color: colours.muted, fontSize: dp(13) }}>{t.trailerBack}</Text>
                    </View>
                    <Button label={t.back} filled start onPress={() => model.closeTrailer()} />
                </View>
                {failed ? (
                    <View style={{ flex: 1, justifyContent: "center", gap: dp(14), maxWidth: dp(520) }}>
                        <Text style={{ color: colours.danger, fontSize: dp(15), lineHeight: dp(22) }}>{t.trailerFailed}</Text>
                        <View style={{ flexDirection: "row", gap: dp(12) }}>
                            <Button label={t.tryAgain} filled start onPress={() => setFailed(false)} />
                            <Button label={t.back} onPress={() => model.closeTrailer()} />
                        </View>
                    </View>
                ) : (
                    <WebView
                        style={{ flex: 1, backgroundColor: "#000" }}
                        source={trailerSource(id)}
                        // Focusable so Cartesian Down from Back can enter YouTube's chrome; start focus stays on Back.
                        focusable
                        hasTVPreferredFocus={false}
                        accessibilityLabel={t.trailer}
                        javaScriptEnabled
                        domStorageEnabled
                        mediaPlaybackRequiresUserAction={false}
                        allowsDefaultMediaControl={false}
                        allowSystemKeyEvents={trailerAllowSystemKeyEvents}
                        onError={() => setFailed(true)}
                        onHttpError={(e) => {
                            if (e.nativeEvent.isMainFrame) setFailed(true);
                        }}
                    />
                )}
            </View>
        </Screen>
    );
}
