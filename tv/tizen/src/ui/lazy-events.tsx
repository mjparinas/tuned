// Live events opens from the Sports chip, so its screen stays out of the first-paint Live TV list chunk
// (scripts/check-build.mjs).
import { lazy, screenFrame } from "./lazy.tsx";

export const LazyEvents = lazy(() => import("./events.tsx").then((m) => m.EventsScreen), screenFrame("events"));
