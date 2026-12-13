// Person pages open from cast credits, so TMDB credit search stays out of the first-paint chunk (check-build.mjs).
import { lazy, screenFrame } from "./lazy.tsx";

export const LazyPerson = lazy(() => import("./person.tsx").then((m) => m.PersonPageScreen), screenFrame("details"));
