// Settings › Countries and languages loads only when that row is opened, so it stays out of the first-paint JS budget
// (scripts/check-build.mjs).
import { lazy, screenFrame } from "./lazy.tsx";

export const LazyRegions = lazy(() => import("./regions.tsx").then((m) => m.RegionsScreen), screenFrame("settings"));
