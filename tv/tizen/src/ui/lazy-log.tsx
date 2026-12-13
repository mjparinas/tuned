// App log (and Send to Tuned) load only when opened, so diagnostics-report stays out of the first-paint chunk.
import { lazy, screenFrame } from "./lazy.tsx";

export const LazyLog = lazy(() => import("./log.tsx").then((m) => m.LogScreen), screenFrame("settings log"));
