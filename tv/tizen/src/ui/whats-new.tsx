// Settings › Version › What's new (docs/decisions/updates.md#whats-new, docs/decisions/tv-parity.md; Melvin 2026-12-03):
// full-screen page inside the overscan margin with no drag handle. Coloured header + Done on the left, grouped change
// cards (New, Improved, Fixed) on the right. Notes are bundled at build time from the repo (offline-first, instant,
// store-safe and Tizen-filtered, zero network calls). Focus starts on the first change (or Done when empty); Up/Down
// scroll through changes, Left reaches Done, and OK on Done or Back closes it.
import { countReleaseChanges, type BundledWhatsNew, type ReleaseChange, type ReleaseChangeKind } from "@tuned/shared/release-notes";
import { formatWhatsNewCounts, WHATS_NEW } from "@tuned/shared/whats-new-copy";
import { language } from "../strings.ts";
import { back } from "./nav.ts";
import { Brand, Button, Screen } from "./parts.tsx";

const KINDS: readonly ReleaseChangeKind[] = ["new", "improved", "fixed"];

function kindGlyph(kind: ReleaseChangeKind): string {
    if (kind === "new") return "✦";
    if (kind === "improved") return "↗";
    return "✓";
}

function bundledNotes(): BundledWhatsNew {
    if (typeof __WHATS_NEW__ !== "undefined" && __WHATS_NEW__) return __WHATS_NEW__;
    const version = typeof __VERSION__ === "string" ? __VERSION__ : "";
    return { version, changes: [] };
}

export function WhatsNewScreen(props: { notes?: BundledWhatsNew }) {
    const wn = WHATS_NEW[language];
    const data = props.notes ?? bundledNotes();
    const changes = data.changes;
    const hasChanges = changes.length > 0;
    const counts = countReleaseChanges(changes);
    const grouped = KINDS.map((kind) => ({
        kind,
        items: changes.filter((c) => c.kind === kind),
    })).filter((g) => g.items.length > 0);
    const firstChange: ReleaseChange | undefined = grouped[0]?.items[0];

    return (
        <Screen class="whats-new">
            <Brand />
            <div class="whats-new-body">
                <div class="whats-new-rail">
                    <div class="whats-new-header">
                        <div class="whats-new-kicker">{wn.kicker}</div>
                        <h1>{wn.title(data.version)}</h1>
                        <p class="whats-new-counts">{formatWhatsNewCounts(wn, counts)}</p>
                    </div>
                    <Button start={!hasChanges} kind="primary" label={wn.done} onClick={() => back()} />
                </div>
                <div class="whats-new-list" data-region>
                    {!hasChanges ? (
                        <p class="muted whats-new-empty">{wn.empty}</p>
                    ) : (
                        grouped.map((group) => (
                            <div class="whats-new-group" key={group.kind}>
                                <h2 class={`whats-new-pill kind-${group.kind}`}>{wn.kinds[group.kind]}</h2>
                                {group.items.map((change) => {
                                    const isFirst = change === firstChange;
                                    return (
                                        <button
                                            key={`${change.kind}:${change.text}`}
                                            type="button"
                                            class="whats-new-card"
                                            data-focus
                                            data-start={isFirst ? "" : undefined}
                                            onClick={() => back()}
                                        >
                                            <span class={`whats-new-badge kind-${change.kind}`} aria-hidden="true">
                                                {kindGlyph(change.kind)}
                                            </span>
                                            <span class="whats-new-text">{change.text}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        ))
                    )}
                </div>
            </div>
        </Screen>
    );
}
