// The app shell: one model, the screen for its route, and Back going up one level (Back on For you, or the tab
// Settings › Open on names, leaves the app, as Amazon expects). Nothing here waits on the network: boot reads what the stick saved and draws it.
import { useKeplerBackHandler } from "@amazon-devices/react-native-kepler";
import * as React from "react";
import { AppState, Text, View, type AppStateStatus as RnAppStateStatus } from "react-native";
import { AppModel, type Services, type State } from "./app/model";
import { launchSafely, log } from "./core/log";
import { BrowseScreen } from "./ui/BrowseScreen";
import { EventsScreen } from "./ui/EventsScreen";
import { ForYouScreen } from "./ui/ForYouScreen";
import { LiveScreen } from "./ui/LiveScreen";
import { LoadingScreen } from "./ui/LoadingScreen";
import { ManualScreen } from "./ui/ManualScreen";
import { ProfilesScreen } from "./ui/ProfilesScreen";
import { AddToList } from "./ui/AddToList";
import { LockPin } from "./ui/Locks";
import { PlayerScreen, type PlayerHandle } from "./ui/PlayerScreen";
import { Button, Screen, Spinner } from "./ui/parts";
import { t } from "./ui/strings";
import { AppearanceProvider, colours, useDp } from "./ui/theme";
import { SearchScreen } from "./ui/SearchScreen";
import { GuideFixScreen } from "./ui/GuideFixScreen";
import { RegionsScreen } from "./ui/RegionsScreen";
import { FavouriteOrderScreen } from "./ui/FavouriteOrderScreen";
import { OrderGroupsScreen } from "./ui/OrderGroupsScreen";
import { CalibrateScreen } from "./ui/CalibrateScreen";
import { WhatsNewScreen } from "./ui/WhatsNewScreen";
import { HealthScreen } from "./ui/HealthScreen";
import { LogScreen } from "./ui/LogScreen";
import { SettingsScreen } from "./ui/SettingsScreen";
import { SignInScreen } from "./ui/SignInScreen";
import { PersonScreen } from "./ui/PersonScreen";
import { TitleScreen } from "./ui/TitleScreen";
import { TrailerScreen } from "./ui/TrailerScreen";
import type { VegaPlayer } from "./platform/VegaPlayer";
import { bindMediaReleaseOnBackground, type AppStateStatus } from "./work/mediaLifecycle";

export function useModelState(model: AppModel): State {
    return React.useSyncExternalStore(model.subscribe, model.getState, model.getState);
}

/** Catches anything a screen throws, logs it and starts the app again on its home screen (CrashReporter on Android). */
class Recover extends React.Component<{ children: React.ReactNode; onError: () => void }, { failed: number }> {
    state = { failed: 0 };
    static getDerivedStateFromError() {
        return null;
    }
    componentDidCatch(error: unknown) {
        log.error("App", "screen failed", error);
        this.setState((s) => ({ failed: s.failed + 1 }));
        this.props.onError();
    }
    render() {
        return <React.Fragment key={this.state.failed}>{this.props.children}</React.Fragment>;
    }
}

/**
 * A reminder whose programme just started, over whatever is on screen except the player: what and where, with Watch
 * and Not now. It never takes the remote's focus, so nothing being done is interrupted.
 */
export function ReminderBanner({ model, state }: { model: AppModel; state: State }) {
    const dp = useDp();
    const due = state.due;
    if (!due || state.route === "player" || state.route === "trailer") return null;
    return (
        <View
            accessibilityLiveRegion="assertive"
            style={{
                position: "absolute",
                left: dp(48),
                right: dp(48),
                bottom: dp(32),
                flexDirection: "row",
                alignItems: "center",
                gap: dp(14),
                padding: dp(16),
                borderRadius: dp(18),
                backgroundColor: colours.card2,
            }}
        >
            <Text numberOfLines={2} style={{ flex: 1, color: colours.text, fontSize: dp(16), fontWeight: "600" }}>
                {t.reminderNow(due.title, due.channelName)}
            </Text>
            <Button label={t.watch} filled onPress={() => void model.watchDue()} />
            <Button label={t.notNow} onPress={() => model.dismissDue()} />
        </View>
    );
}

export function Shell({ model, player }: { model: AppModel; player: VegaPlayer }) {
    const state = useModelState(model);

    // Amazon: release the video decoder when backgrounded — no playback-while-hidden on Vega.
    React.useEffect(() => {
        return bindMediaReleaseOnBackground(
            (listener) => {
                const sub = AppState.addEventListener("change", (next: RnAppStateStatus) => listener(next as AppStateStatus));
                return () => sub.remove();
            },
            {
                holdingMedia: () => model.holdingMedia(),
                releaseMedia: () => model.releaseMediaForBackground(),
            },
        );
    }, [model]);

    // Pull the other device's resume time when this stick comes back to the front.
    React.useEffect(() => {
        const sub = AppState.addEventListener("change", (next: RnAppStateStatus) => {
            if (next === "active") model.syncSoon();
        });
        return () => sub.remove();
    }, [model]);

    React.useEffect(() => () => model.stopPeriodicRefresh(), [model]);

    return (
        <View style={{ flex: 1 }}>
            <Screens model={model} player={player} state={state} />
            <ReminderBanner model={model} state={state} />
        </View>
    );
}

function Screens({ model, player, state }: { model: AppModel; player: VegaPlayer; state: State }) {
    const playerRef = React.useRef<PlayerHandle>(null);
    const back = useKeplerBackHandler();

    React.useEffect(() => {
        const handler = () => {
            if (model.onBack?.()) return true;
            switch (model.state.route) {
                case "profiles":
                    if (model.state.lineup && model.answered) model.go(model.homeRoute());
                    else back.exitApp();
                    return true;
                case "player":
                    if (!playerRef.current?.back()) launchSafely("back.player", () => model.stopPlaying());
                    return true;
                case "settings":
                    model.go(model.state.lineup ? model.homeRoute() : model.state.login ? "loading" : "signin");
                    return true;
                case "health":
                case "log":
                case "account":
                case "favourite-order":
                case "order-groups":
                case "regions":
                case "calibrate":
                case "whats-new":
                    model.go("settings");
                    return true;
                case "signin":
                    if (!model.state.adding) {
                        back.exitApp();
                        return true;
                    }
                    model.cancelAdding();
                    return true;
                case "loading":
                    if (model.state.playlists.length > 1) model.go("settings");
                    else back.exitApp();
                    return true;
                case "manual":
                    model.go("signin");
                    return true;
                case "forYou":
                case "live":
                case "movies":
                case "shows":
                case "search":
                case "events": {
                    const to = model.backRoute();
                    if (to) model.go(to);
                    else back.exitApp();
                    return true;
                }
                case "title":
                    model.closeTitle();
                    return true;
                case "person":
                    model.closePerson();
                    return true;
                case "trailer":
                    model.closeTrailer();
                    return true;
                default:
                    back.exitApp();
                    return true;
            }
        };
        const subscription = back.addEventListener("backPress", handler);
        return () => subscription.remove();
    }, [model, back]);

    // The parental PIN for a channel lock, then "Add to list", sit over the screen they were opened from, with Back to
    // close them. The player draws the PIN pad over the picture itself, so the stream keeps its surface.
    if (state.lockAsk && state.route !== "player") return <LockPin model={model} state={state} />;
    if (state.listFor && state.route !== "player") return <AddToList model={model} state={state} />;
    switch (state.route) {
        case "boot":
            return (
                <Screen>
                    <Spinner />
                </Screen>
            );
        case "signin":
            return <SignInScreen model={model} mode="playlist" />;
        case "account":
            return <SignInScreen model={model} mode="account" />;
        case "manual":
            return <ManualScreen model={model} />;
        case "loading":
            return <LoadingScreen model={model} state={state} />;
        case "profiles":
            return <ProfilesScreen model={model} state={state} />;
        case "forYou":
            return <ForYouScreen model={model} state={state} />;
        case "live":
            return <LiveScreen model={model} state={state} focusProgramme={state.guideFocus ?? undefined} />;
        case "events":
            return <EventsScreen model={model} state={state} />;
        case "movies":
        case "shows":
            return <BrowseScreen model={model} state={state} kind={state.route} />;
        case "search":
            return <SearchScreen model={model} state={state} />;
        case "title":
            return <TitleScreen model={model} state={state} />;
        case "person":
            return <PersonScreen model={model} state={state} />;
        case "trailer":
            return <TrailerScreen model={model} state={state} />;
        case "player":
            return <PlayerScreen ref={playerRef} model={model} state={state} player={player} />;
        case "settings":
            return <SettingsScreen model={model} state={state} />;
        case "health":
            return <HealthScreen model={model} state={state} />;
        case "log":
            return <LogScreen model={model} state={state} />;
        case "favourite-order":
            return <FavouriteOrderScreen model={model} state={state} />;
        case "order-groups":
            return <OrderGroupsScreen model={model} state={state} />;
        case "regions":
            return <RegionsScreen model={model} state={state} />;
        case "guide-fix": {
            const channel =
                (state.channelId && state.lineup?.channels.find((c) => c.id === state.channelId)) || state.lineup?.channels[0] || null;
            if (!channel) {
                model.go("live");
                return null;
            }
            return <GuideFixScreen model={model} state={state} channel={channel} />;
        }
        case "calibrate":
            return <CalibrateScreen model={model} state={state} />;
        case "whats-new":
            return <WhatsNewScreen model={model} />;
    }
}

function ThemedShell({ model, player }: { model: AppModel; player: VegaPlayer }) {
    const state = useModelState(model);
    const prefs = state.prefs;
    return (
        <AppearanceProvider
            accent={prefs.accent}
            pureBlack={prefs.pureBlack}
            calibration={{ offsetX: prefs.tvOffsetX, offsetY: prefs.tvOffsetY, zoom: prefs.tvZoom }}
        >
            <View style={{ flex: 1, backgroundColor: prefs.pureBlack ? "#000000" : colours.bg }}>
                <Recover onError={() => model.go(model.state.lineup ? model.homeRoute() : "signin")}>
                    <Shell model={model} player={player} />
                </Recover>
            </View>
        </AppearanceProvider>
    );
}

export function makeApp(services: Services, player: VegaPlayer) {
    const model = new AppModel(services);
    launchSafely(
        "boot",
        () => model.boot(),
        () => model.go("signin"),
    );
    return function App() {
        return <ThemedShell model={model} player={player} />;
    };
}
