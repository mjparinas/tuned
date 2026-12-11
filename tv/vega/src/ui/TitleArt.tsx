// A film's or show's name on its page: TMDB's title logo (clearlogo) when there is one, otherwise the name in text, as
// Android's TitleArt does (player.md). The text stays laid out (and read aloud) until the logo has drawn, so a slow or
// missing logo leaves the name as text and the page never waits on it; with a logo known the space keeps the logo's
// height from the start, so nothing jumps when it arrives. Wide logos scale down to fit; none is drawn bigger than
// `height` tall.
import * as React from "react";
import { Image, Text, View } from "react-native";
import { colours, useDp } from "./theme";

const LOGO_ASPECT = 3.5;

export function TitleArt({
    title,
    logo,
    size,
    height = 110,
    maxWidth = 440,
}: {
    title: string;
    logo: string | null | undefined;
    /** The text title's size, in dp. */
    size: number;
    height?: number;
    maxWidth?: number;
}) {
    const dp = useDp();
    const [drawn, setDrawn] = React.useState(false);
    const [aspect, setAspect] = React.useState(LOGO_ASPECT);
    React.useEffect(() => setDrawn(false), [logo]);
    const width = Math.min(dp(maxWidth), dp(height) * aspect);
    const text = (
        <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={{ color: colours.text, fontSize: dp(size), fontWeight: "600", opacity: drawn ? 0 : 1 }}
        >
            {title}
        </Text>
    );
    if (!logo) return text;
    return (
        <View style={{ minHeight: dp(height), justifyContent: "flex-end" }}>
            {text}
            <Image
                source={{ uri: logo }}
                resizeMode="contain"
                accessible={false}
                onLoad={(e) => {
                    const source = (e?.nativeEvent as { source?: { width?: number; height?: number } } | undefined)?.source;
                    if (source?.width && source.height) setAspect(source.width / source.height);
                    setDrawn(true);
                }}
                onError={() => setDrawn(false)}
                style={{
                    position: "absolute",
                    left: 0,
                    bottom: 0,
                    width,
                    height: Math.min(dp(height), width / aspect),
                    opacity: drawn ? 1 : 0,
                }}
            />
        </View>
    );
}
