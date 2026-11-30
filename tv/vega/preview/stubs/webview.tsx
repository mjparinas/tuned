// Stand-in for @amazon-devices/webview in the browser preview: an iframe so the Trailer screen draws.
import * as React from "react";
import { View } from "react-native";

type Source = { uri: string; headers?: Record<string, string> };

export function WebView({
    source,
    style,
    onError,
}: {
    source?: Source;
    style?: object;
    javaScriptEnabled?: boolean;
    domStorageEnabled?: boolean;
    mediaPlaybackRequiresUserAction?: boolean;
    allowsDefaultMediaControl?: boolean;
    allowSystemKeyEvents?: boolean;
    onError?: () => void;
    onHttpError?: (e: { nativeEvent: { isMainFrame: boolean } }) => void;
}) {
    return (
        <View style={[{ overflow: "hidden", backgroundColor: "#000" }, style]}>
            {source?.uri ? (
                <iframe
                    title="trailer"
                    src={source.uri}
                    style={{ border: 0, width: "100%", height: "100%" }}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    onError={() => onError?.()}
                />
            ) : null}
        </View>
    );
}

export default WebView;
