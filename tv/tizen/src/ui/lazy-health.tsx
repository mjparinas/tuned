// Channel health (and ScanEngine) load only when Settings opens that screen, so the first-paint chunk stays under
// the Chromium 69 budget (scripts/check-build.mjs).
import { lazy, screenFrame } from "./lazy.tsx";

export const LazyHealth = lazy(() => import("./health.tsx").then((m) => m.HealthScreen), screenFrame("settings health"));
