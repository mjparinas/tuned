// Settings › Version › What's new (docs/decisions/updates.md#whats-new, docs/decisions/tv-parity.md; Melvin 2026-12-03):
// full-screen page inside the calibrated overscan margin with no drag handle. Coloured header + Done on the left,
// grouped change cards (New, Improved, Fixed) on the right. Notes are bundled at build time from the repo
// (offline-first, instant, store-safe and Vega-filtered, zero network calls). Focus starts on the first change (or
// Done when empty); Up/Down scroll through changes, Left reaches Done, and OK on Done or Back closes it.
import { countReleaseChanges, type BundledWhatsNew, type ReleaseChange, type ReleaseChangeKind } from "@tuned/shared/release-notes";
import { formatWhatsNewCounts, WHATS_NEW } from "@tuned/shared/whats-new-copy";
import * as React from "react";
import { ScrollView, Text, View } from "react-native";
import type { AppModel } from "../app/model";
import { BUNDLED_WHATS_NEW } from "../platform/releaseNotes";
import { Brand, Button, Focusable, Screen } from "./parts";
import { language } from "./strings";
import { useColours, useDp } from "./theme";

const KINDS: readonly ReleaseChangeKind[] = ["new", "improved", "fixed"];

const KIND_STYLE: Record<ReleaseChangeKind, { color: string; bg: string; glyph: string }> = {
    new: { color: "#5eead4", bg: "rgba(94, 234, 212, 0.16)", glyph: "✦" },
    improved: { color: "#93c5fd", bg: "rgba(147, 197, 253, 0.16)", glyph: "↗" },
    fixed: { color: "#fcd34d", bg: "rgba(252, 211, 77, 0.16)", glyph: "✓" },
};

export function WhatsNewScreen({ model, notes = BUNDLED_WHATS_NEW }: { model: AppModel; notes?: BundledWhatsNew }) {
    const dp = useDp();
    const colours = useColours();
    const wn = WHATS_NEW[language];
    const scrollRef = React.useRef<ScrollView>(null);
    const changes = notes.changes;
    const hasChanges = changes.length > 0;
    const counts = countReleaseChanges(changes);
    const grouped = KINDS.map((kind) => ({
        kind,
        items: changes.filter((c) => c.kind === kind),
    })).filter((g) => g.items.length > 0);
    const firstChange: ReleaseChange | undefined = grouped[0]?.items[0];

    const close = () => model.go("settings");

    return (
        <Screen>
            <View style={{ flex: 1, gap: dp(16) }}>
                <Brand />
                <View style={{ flex: 1, flexDirection: "row", gap: dp(32) }}>
                    <View style={{ width: dp(300), gap: dp(16) }}>
                        <View
                            style={{
                                backgroundColor: colours.primary,
                                borderRadius: dp(24),
                                padding: dp(20),
                                gap: dp(6),
                            }}
                        >
                            <Text
                                style={{
                                    color: colours.onPrimary,
                                    fontSize: dp(13),
                                    fontWeight: "700",
                                    letterSpacing: 1.4,
                                    textTransform: "uppercase",
                                    opacity: 0.9,
                                }}
                            >
                                {wn.kicker}
                            </Text>
                            <Text
                                accessibilityRole="header"
                                style={{
                                    color: colours.onPrimary,
                                    fontSize: dp(26),
                                    fontWeight: "700",
                                    lineHeight: dp(32),
                                }}
                            >
                                {wn.title(notes.version)}
                            </Text>
                            <Text style={{ color: colours.onPrimary, fontSize: dp(15), lineHeight: dp(21), opacity: 0.94 }}>
                                {formatWhatsNewCounts(wn, counts)}
                            </Text>
                        </View>
                        <Button label={wn.done} filled start={!hasChanges} onPress={close} />
                    </View>
                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={{ gap: dp(10), paddingBottom: dp(24) }}>
                        {!hasChanges ? (
                            <Text style={{ color: colours.muted, fontSize: dp(16), paddingVertical: dp(16) }}>{wn.empty}</Text>
                        ) : (
                            grouped.map((group) => {
                                const look = KIND_STYLE[group.kind];
                                return (
                                    <View key={group.kind} style={{ gap: dp(10), marginBottom: dp(8) }}>
                                        <View
                                            style={{
                                                alignSelf: "flex-start",
                                                backgroundColor: look.bg,
                                                borderRadius: dp(999),
                                                paddingHorizontal: dp(14),
                                                paddingVertical: dp(6),
                                                marginTop: dp(6),
                                            }}
                                        >
                                            <Text
                                                accessibilityRole="header"
                                                style={{
                                                    color: look.color,
                                                    fontSize: dp(13),
                                                    fontWeight: "700",
                                                    letterSpacing: 1.2,
                                                    textTransform: "uppercase",
                                                }}
                                            >
                                                {wn.kinds[group.kind]}
                                            </Text>
                                        </View>
                                        {group.items.map((change) => {
                                            const isFirst = change === firstChange;
                                            return (
                                                <Focusable
                                                    key={`${change.kind}:${change.text}`}
                                                    start={isFirst}
                                                    accessibilityRole="button"
                                                    accessibilityLabel={`${wn.kinds[change.kind]}: ${change.text}`}
                                                    onFocus={() => {
                                                        if (isFirst) scrollRef.current?.scrollTo({ y: 0, animated: true });
                                                    }}
                                                    onPress={close}
                                                    style={{
                                                        minHeight: dp(56),
                                                        borderRadius: dp(20),
                                                        paddingHorizontal: dp(16),
                                                        paddingVertical: dp(14),
                                                        backgroundColor: colours.card,
                                                        flexDirection: "row",
                                                        alignItems: "center",
                                                        gap: dp(16),
                                                    }}
                                                    focusedStyle={{ backgroundColor: colours.card2 }}
                                                >
                                                    {() => (
                                                        <>
                                                            <View
                                                                style={{
                                                                    width: dp(36),
                                                                    height: dp(36),
                                                                    borderRadius: dp(12),
                                                                    backgroundColor: look.bg,
                                                                    alignItems: "center",
                                                                    justifyContent: "center",
                                                                }}
                                                            >
                                                                <Text
                                                                    style={{
                                                                        color: look.color,
                                                                        fontSize: dp(18),
                                                                        fontWeight: "700",
                                                                    }}
                                                                >
                                                                    {look.glyph}
                                                                </Text>
                                                            </View>
                                                            <Text
                                                                style={{
                                                                    flex: 1,
                                                                    color: colours.text,
                                                                    fontSize: dp(16),
                                                                    lineHeight: dp(22),
                                                                }}
                                                            >
                                                                {change.text}
                                                            </Text>
                                                        </>
                                                    )}
                                                </Focusable>
                                            );
                                        })}
                                    </View>
                                );
                            })
                        )}
                    </ScrollView>
                </View>
            </View>
        </Screen>
    );
}
