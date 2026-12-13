// The stick's wiring: Amazon's storage, player and random source behind the app's interfaces.
import type { Fetch } from "@tuned/shared/platform";
import { xhrHttp } from "./core/http";
import { deviceLanguages } from "./platform/language";
import { KEYS } from "./platform/keys";
import { getPeriodicTasks } from "./platform/periodicTasks";
import { chooseLanguage, locale } from "./ui/strings";
import { makeApp } from "./App";
import { random } from "./platform/random";
import { deviceStore } from "./platform/store";
import { watchErrors } from "./platform/errors";
import { VegaPlayer } from "./platform/VegaPlayer";
import { headlessStore, mirrorStore } from "./work/headlessStore";

// Every line in the stick's language, before anything is drawn.
chooseLanguage(deviceLanguages());

const player = new VegaPlayer();

/** React Native's `fetch`, for the account and the relay (small JSON answers, so no streaming body is needed). */
const fetch: Fetch = (url, init) => globalThis.fetch(url, init as RequestInit);

watchErrors(fetch);

/** Background work starts once the first screen has had a few seconds to draw (QuietStart on Android). */
const quietStart = () => new Promise<void>((resolve) => setTimeout(resolve, 3000));

/** Mirror AsyncStorage into /data/tuned so Task Manager's headless run can refresh while the UI is closed. */
const tasks = getPeriodicTasks();
const store = mirrorStore(deviceStore, tasks ? headlessStore(tasks) : null);

export const App = makeApp(
    {
        store,
        http: xhrHttp(),
        fetch,
        random,
        player,
        deviceName: "Fire TV (Vega OS)",
        quietStart,
        tmdbKey: KEYS.tmdb,
        mdblistKey: KEYS.mdblist,
        simklId: KEYS.simkl,
        traktId: KEYS.trakt,
        opensubtitlesKey: KEYS.opensubtitles,
        language: locale(),
    },
    player,
);
