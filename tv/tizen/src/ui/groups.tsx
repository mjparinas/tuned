// The row of groups across the top of Live TV, Movies and Shows. Landing on a group picks it after a short pause, so
// running the remote along the row doesn't redraw the list at every step. The pick stays until changed, per section and
// profile, even after the app closes (playlist.md › filters stay chosen). Pinned groups wear a pin; the chosen group's
// Pin and Hide chips sit beside it for the remote.
import { Fragment, type ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { isPinned, KIND, type KindCode } from "@tuned/shared/pinned-groups";
import { kv } from "../db.ts";
import type { Group } from "../app.ts";
import { ALL, FAVOURITES, RECENT, profileId, settings } from "../app.ts";
import { CONTINUE } from "../browse.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";

const nameOf = (g: Group) =>
    g.id === ALL
        ? t.all
        : g.id === FAVOURITES
          ? t.favourites
          : g.id === RECENT
            ? t.recent
            : g.id === CONTINUE
              ? t.continueWatching
              : g.name;

const SPECIAL = new Set([ALL, FAVOURITES, RECENT, CONTINUE]);

export function Groups(props: {
    groups: Group[];
    picked: string;
    onPick: (id: string) => void;
    kind?: KindCode;
    onPin?: (groupName: string) => void;
    onHide?: (groupName: string) => void;
    /** Live TV's groups behind the parental PIN: which are locked, and Lock or Unlock for the picked one. */
    locked?: (groupName: string) => boolean;
    onLock?: (groupName: string, locked: boolean) => void;
    leading?: ComponentChildren;
    /** Right after the picked group's chip, one press away without crossing other groups (Continue watching's Edit). */
    besidePicked?: ComponentChildren;
    trailing?: ComponentChildren;
}) {
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const pins = useStore(settings).pinnedGroups;
    const kind = props.kind ?? KIND.live;
    useEffect(() => () => clearTimeout(timer.current), []);
    const pickedGroup = props.groups.find((g) => g.id === props.picked);
    const canManage = pickedGroup && !SPECIAL.has(pickedGroup.id) && !pickedGroup.id.startsWith("__list:");
    const pickedLocked = pickedGroup && canManage ? !!props.locked?.(pickedGroup.name) : false;
    return (
        <div class="groups" data-row role="tablist">
            {props.leading}
            {props.groups.map((g) => {
                const own = !SPECIAL.has(g.id) && !g.id.startsWith("__list:");
                const pinned = own && isPinned(pins, kind, g.name);
                const locked = own && !!props.locked?.(g.name);
                return (
                    <Fragment key={g.id}>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={g.id === props.picked}
                            class={g.id === props.picked ? "chip picked" : "chip"}
                            data-focus
                            onFocus={() => {
                                clearTimeout(timer.current);
                                timer.current = setTimeout(() => props.onPick(g.id), 300);
                            }}
                            onClick={() => props.onPick(g.id)}
                        >
                            {pinned && g.id !== props.picked ? <span aria-label={t.groupPinned}>📌 </span> : null}
                            {locked ? <span aria-label={t.lockLocked}>🔒 </span> : null}
                            {nameOf(g)} <span class="count">{g.count}</span>
                        </button>
                        {g.id === props.picked ? props.besidePicked : null}
                    </Fragment>
                );
            })}
            {canManage && props.onPin ? (
                <button type="button" class="chip" data-focus onClick={() => props.onPin!(pickedGroup!.name)}>
                    {isPinned(pins, kind, pickedGroup!.name) ? t.groupUnpin : t.groupPin}
                </button>
            ) : null}
            {canManage && props.onHide ? (
                <button type="button" class="chip" data-focus onClick={() => props.onHide!(pickedGroup!.name)}>
                    {t.groupHide}
                </button>
            ) : null}
            {canManage && props.onLock ? (
                <button type="button" class="chip" data-focus onClick={() => props.onLock!(pickedGroup!.name, !pickedLocked)}>
                    {pickedLocked ? t.lockGroupOff : t.lockGroup}
                </button>
            ) : null}
            {props.trailing}
        </div>
    );
}

/** The group chosen for a section, kept on the TV per playlist and profile. */
export function usePickedGroup(section: string, playlistId: string | null): [string, (id: string) => void] {
    const who = useStore(profileId);
    const key = `group.${playlistId ?? ""}.${who ?? "default"}.${section}`;
    const legacy = `group.${playlistId ?? ""}.${section}`;
    const [picked, setPicked] = useState(ALL);
    useEffect(() => {
        let live = true;
        void kv
            .get(key)
            .then(async (v) => {
                if (!live) return;
                if (v) {
                    setPicked(v);
                    return;
                }
                const old = await kv.get(legacy).catch(() => null);
                if (!live) return;
                if (old) {
                    setPicked(old);
                    void kv.set(key, old).catch(() => undefined);
                } else setPicked(ALL);
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [key, legacy]);
    return [
        picked,
        (id: string) => {
            setPicked(id);
            void kv.set(key, id).catch(() => undefined);
        },
    ];
}
