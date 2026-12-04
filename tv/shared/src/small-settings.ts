// The smaller settings the TV apps share with Android's Settings (docs/decisions/tv-parity.md › Smaller settings):
// recording padding, the reminder lead, how many days of guide to keep and how often the playlist refreshes. Each has
// Android's choices and default, and syncs with the account under Android's own key (`@tuned/shared/settings-sync`).
// A new one is a line in each table here; the apps' save, load and sync code reads the tables.
import { DEFAULT_REMINDER_LEAD, REMINDER_LEADS } from "./reminders.ts";

export interface SmallSettings {
    /** Scheduled recordings start this many minutes early and end this many late (Android `record_padding_minutes`). */
    readonly recordPaddingMin: number;
    /** Minutes before a programme its reminder comes; 0 is at the start (Android `reminder_lead_minutes`). */
    readonly reminderLeadMin: number;
    /** Days of guide kept ahead, and how far the grid scrolls (Android `guide_days`). */
    readonly guideDays: number;
    /** Hours between playlist refreshes; 0 turns them off (Android `playlist_refresh_hours`). */
    readonly playlistRefreshHours: number;
}

export type SmallSetting = keyof SmallSettings;

/** Android's defaults (`AppSettings`). */
export const DEFAULT_SMALL_SETTINGS: SmallSettings = {
    recordPaddingMin: 2,
    reminderLeadMin: DEFAULT_REMINDER_LEAD,
    guideDays: 3,
    playlistRefreshHours: 12,
};

/** The choices Android's rows offer, lowest first. */
export const SMALL_SETTING_CHOICES: Record<SmallSetting, readonly number[]> = {
    recordPaddingMin: [0, 1, 2, 5, 10],
    reminderLeadMin: REMINDER_LEADS,
    guideDays: [1, 2, 3, 5, 7],
    playlistRefreshHours: [0, 3, 6, 12, 24, 48],
};

/** The key each one is stored under in the account backup. These never change (Android pins them with a test). */
export const SMALL_SETTING_KEYS: Record<SmallSetting, string> = {
    recordPaddingMin: "record_padding_minutes",
    reminderLeadMin: "reminder_lead_minutes",
    guideDays: "guide_days",
    playlistRefreshHours: "playlist_refresh_hours",
};

export const SMALL_SETTINGS = Object.keys(SMALL_SETTING_KEYS) as SmallSetting[];

/** Whether `value` is one of the choices the row for `name` offers. */
export function isSmallSetting(name: SmallSetting, value: unknown): value is number {
    return typeof value === "number" && SMALL_SETTING_CHOICES[name].includes(value);
}

/** The small settings in anything saved or joined, with what's missing or not on offer put back to the default. */
export function smallSettings(saved: unknown): SmallSettings {
    const from = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
    const out = { ...DEFAULT_SMALL_SETTINGS } as Record<SmallSetting, number>;
    for (const name of SMALL_SETTINGS) if (isSmallSetting(name, from[name])) out[name] = from[name] as number;
    return out;
}

/** The backup keys of the small settings a change touches, so a sync that began before it keeps the new choice. */
export function smallSettingKeysIn(patch: object): string[] {
    return SMALL_SETTINGS.filter((name) => name in patch).map((name) => SMALL_SETTING_KEYS[name]);
}

/**
 * One step left (`by` -1) or right (+1) through a row's choices, stopping at the ends. A value that isn't on offer
 * (set somewhere else) steps to the nearest choice that way.
 */
export function stepChoice(choices: readonly number[], current: number, by: 1 | -1): number {
    if (!choices.length) return current;
    if (by > 0) return choices.find((x) => x > current) ?? choices[choices.length - 1];
    for (let i = choices.length - 1; i >= 0; i--) if (choices[i] < current) return choices[i];
    return choices[0];
}

/** OK on a row: the next choice up, and round to the first after the last. */
export function cycleChoice(choices: readonly number[], current: number): number {
    return choices.find((x) => x > current) ?? choices[0] ?? current;
}

/** Whether a playlist last refreshed at `refreshedAt` is due again; never when refreshing is off (0 hours). */
export function refreshDue(refreshedAt: number, hours: number, now: number = Date.now()): boolean {
    return hours > 0 && now - refreshedAt > hours * 3_600_000;
}
