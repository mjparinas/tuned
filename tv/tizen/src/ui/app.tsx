// The app's screens: the welcome (sign in with a phone) until there's a playlist, its first download, then Home.
// Screens opened from there stack above it and keep their place underneath; the player sits on top of everything.
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { currentId, maybeStartLastChannel, playlists, profilePicked, ready } from "../app.ts";
import { focus } from "../focus.ts";
import { notice } from "../my-lists.ts";
import { play, playback } from "../player/controller.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { dismissDue, dueReminder, watchDue } from "../tune.ts";
import { FirstLoad } from "./loading.tsx";
import { Home } from "./home.tsx";
import { LazyFilmPage, LazyShowPage } from "./lazy-details.tsx";
import { LazyEvents } from "./lazy-events.tsx";
import { LazyCalibrateScreen } from "./lazy-calibrate.tsx";
import { LazyFavouriteOrder } from "./lazy-favourite-order.tsx";
import { LazyOrderGroups } from "./lazy-order-groups.tsx";
import { LazyHealth } from "./lazy-health.tsx";
import { LazyLog } from "./lazy-log.tsx";
import { LazyPerson } from "./lazy-person.tsx";
import { LazyRegions } from "./lazy-regions.tsx";
import { LazyWhatsNew } from "./lazy-whats-new.tsx";
import { routes, type Route } from "./nav.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { Player } from "./player.tsx";
import { LockPin, WhoIsWatching } from "./profiles.tsx";
import { Manual, SignIn } from "./signin.tsx";

function screenFor(route: Route) {
    switch (route.name) {
        case "home":
            return <Home tab={route.tab} />;
        case "movie":
            return <LazyFilmPage item={route.item} />;
        case "show":
            return <LazyShowPage item={route.item} />;
        case "person":
            return <LazyPerson personId={route.personId} name={route.personName} />;
        case "signin":
            return <SignIn purpose={route.purpose} />;
        case "manual":
            return <Manual />;
        case "log":
            return <LazyLog />;
        case "health":
            return <LazyHealth />;
        case "favourite-order":
            return <LazyFavouriteOrder />;
        case "order-groups":
            return <LazyOrderGroups />;
        case "regions":
            return <LazyRegions />;
        case "calibrate":
            return <LazyCalibrateScreen />;
        case "whats-new":
            return <LazyWhatsNew />;
        case "profiles":
            return <WhoIsWatching closable />;
        case "events":
            return <LazyEvents />;
    }
}

export function App() {
    const isReady = useStore(ready);
    const lists = useStore(playlists);
    const id = useStore(currentId);
    const stack = useStore(routes);
    const p = useStore(playback);
    const playing = p.state !== "idle";
    const using = lists.find((x) => x.id === id);
    const picked = useStore(profilePicked);

    // Settings › Start on the last channel: once Who's watching is answered, open the player like a cable box.
    useEffect(() => {
        if (!isReady || !picked || !using?.gen) return;
        void maybeStartLastChannel(play);
    }, [isReady, picked, using?.id, using?.gen]);

    const base = !lists.length ? (
        <SignIn purpose="playlist" welcome />
    ) : using && !using.gen ? (
        <FirstLoad />
    ) : !picked ? (
        <WhoIsWatching />
    ) : (
        screenFor(stack[0])
    );
    const screens = [base, ...stack.slice(1).map(screenFor)];
    const depth = screens.length + (playing ? 1 : 0);

    // Each layer remembers where the remote was; closing the one above puts it back there.
    const remembered = useRef<(HTMLElement | null)[]>([]);
    const last = useRef(depth);
    useLayoutEffect(() => {
        if (depth > last.current) remembered.current[last.current - 1] = document.activeElement as HTMLElement | null;
        else if (depth < last.current) {
            const el = remembered.current[depth - 1];
            if (el?.isConnected) focus(el);
        }
        last.current = depth;
        document.body.classList.toggle("playing", playing);
    }, [depth, playing]);

    if (!isReady)
        return (
            <div class="screen centre">
                <Spinner />
            </div>
        );
    return (
        <>
            {screens.map((s, i) => (
                <div
                    key={i}
                    class="layer"
                    data-layer={i === screens.length - 1 && !playing ? "" : undefined}
                    style={{ visibility: i === screens.length - 1 && !playing ? "visible" : "hidden" }}
                    aria-hidden={i === screens.length - 1 && !playing ? undefined : "true"}
                >
                    {s}
                </div>
            ))}
            {playing ? <Player /> : null}
            <LockPin />
            <DueReminder />
            <Notice />
        </>
    );
}

/** A reminder (a guide programme or a live event) that has come due, while the app is open. */
function DueReminder() {
    const due = useStore(dueReminder);
    if (!due) return null;
    return (
        <div class="dialog-backdrop">
            <Screen class="dialog" layer>
                <p>{t.reminderNow(due.title, due.channelName)}</p>
                <p class="muted">{t.reminderOpenNote}</p>
                <div class="buttons" data-row>
                    <Button start kind="primary" label={t.watch} onClick={() => void watchDue()} />
                    <Button label={t.notNow} onClick={dismissDue} />
                </div>
            </Screen>
        </div>
    );
}

/** A change to the account that didn't stick says so for a few seconds, over whatever is on screen. */
function Notice() {
    const text = useStore(notice);
    useEffect(() => {
        if (!text) return;
        const id = setTimeout(() => notice.set(null), 5000);
        return () => clearTimeout(id);
    }, [text]);
    return (
        <div class={text ? "notice on" : "notice"} role="status" aria-live="polite">
            {text ?? ""}
        </div>
    );
}
