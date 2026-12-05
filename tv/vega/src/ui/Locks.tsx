// Channel and group locks (docs/decisions/profiles.md, `@tuned/shared/locks`): the padlock a locked channel's row shows,
// and the parental PIN pad the model asks for before a locked channel opens or a lock changes. Opening takes the PIN
// once for every lock until the app closes or the profile switches; changing one opens nothing.
import * as React from "react";
import { Text } from "react-native";
import type { AppModel, LockMark, State } from "../app/model";
import { PinPad } from "./ProfilesScreen";
import { t } from "./strings";
import { colours, useDp } from "./theme";

/** A padlock, shut or open, with what it means in words for a screen reader. Nothing for a channel that isn't locked. */
export function LockBadge({ mark, size = 14 }: { mark: LockMark; size?: number }) {
    const dp = useDp();
    if (mark === "none") return null;
    return (
        <Text accessibilityLabel={mark === "locked" ? t.lockLocked : t.lockOpen} style={{ color: colours.muted, fontSize: dp(size) }}>
            {mark === "locked" ? "🔒" : "🔓"}
        </Text>
    );
}

/** Words for a locked channel's row, so a screen reader says it too. */
export const lockWords = (mark: LockMark): string | null => (mark === "locked" ? t.lockLocked : mark === "open" ? t.lockOpen : null);

/** The parental PIN pad the model asked for (`state.lockAsk`). */
export function LockPin({ model, state }: { model: AppModel; state: State }) {
    const cancel = React.useCallback(() => model.lockCancelled(), [model]);
    if (!state.lockAsk) return null;
    return (
        <PinPad
            model={model}
            title={state.lockAsk.open ? t.lockPinOpen : t.lockPinChange}
            hash={state.profiles.parentalPin}
            onCancel={cancel}
            onOk={() => void model.lockAnswered()}
        />
    );
}
