// Which titles For you's hero carousel shows (docs/decisions/home.md), as core/HeroPicks.kt picks them: taken in turn
// from each source (what's being watched, favourites, what's popular), so one source never fills the carousel, each
// title once. Titles with a wide picture come first; ones without only fill the carousel up to HERO_MIN.
// `@tuned/shared/hero-picks`, with no tv/core.

export const HERO_MIN = 4;
export const HERO_MAX = 8;
/** How long a hero page shows before the next, as on Android (HeroCarousel). */
export const HERO_ADVANCE_MS = 6_000;

export function heroPicks<T>(
    sources: readonly (readonly T[])[],
    key: (item: T) => string,
    hasArt: (item: T) => boolean,
    max: number = HERO_MAX,
): T[] {
    const seen = new Set<string>();
    const turns: T[] = [];
    const longest = sources.reduce((n, s) => Math.max(n, s.length), 0);
    for (let i = 0; i < longest; i++) {
        for (const source of sources) {
            if (i >= source.length) continue;
            const item = source[i]!;
            const k = key(item);
            if (seen.has(k)) continue;
            seen.add(k);
            turns.push(item);
        }
    }
    const art = turns.filter(hasArt);
    const plain = turns.filter((t) => !hasArt(t));
    const picked = art.slice(0, max);
    return picked.length >= HERO_MIN ? picked : [...picked, ...plain.slice(0, HERO_MIN - picked.length)];
}
