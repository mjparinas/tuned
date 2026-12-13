// Settings › Order favourites loads only when that row is opened, so it stays out of the first-paint JS budget
// (scripts/check-build.mjs).
import { lazy, screenFrame } from "./lazy.tsx";

export const LazyFavouriteOrder = lazy(() => import("./favourite-order.tsx").then((m) => m.FavouriteOrderScreen), screenFrame("settings"));
