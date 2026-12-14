// Live events and auto-tune on the Samsung app (docs/decisions/events.md, auto-tune.md). The guide already on the TV
// supplies the rows; auto-tune tries matching channels one at a time through the player's one connection.
import type { Item } from "@tuned/shared";
import {
    ChannelHealth,
    eventsAheadMs,
    eventsInNames,
    groupEvents,
    hasWords,
    healthKey,
    rankForTune,
    regionTag,
    sportyChannel,
    tuneWords,
    withNamed,
    type LiveEvent,
    type TuneCandidate,
} from "@tuned/shared/events";
import type { Programme } from "@tuned/shared";
import { ReminderClock, remindersKey, Reminders, type Reminder } from "@tuned/shared/reminders";
import { currentId, guideByChannel, kindItems, refused, settings, visibleItems } from "./app.ts";
import { kv } from "./db.ts";
import { log } from "./log.ts";
import { notice } from "./my-lists.ts";
import { onLiveEnded, onStopped, play, playback, stop } from "./player/controller.ts";
import { backupSearching, useChannelHealth } from "./player/reconnect.ts";
import { store } from "./state.ts";
import { t } from "./strings.ts";

export interface TuneSession {
    readonly title: string;
    readonly ids: readonly string[];
    /** The channel being tried. */
    readonly at: number;
    /** It has opened. */
    readonly found: boolean;
}

export const tune = store<TuneSession | null>(null);
export const liveEvents = store<LiveEvent[]>([]);
/** Every reminder set on this playlist: live events' and guide programmes' (playlist.md › Guide reminders). */
export const reminders = store<readonly Reminder[]>([]);
export const dueReminder = store<Reminder | null>(null);

let health: ChannelHealth | null = null;
let reminderBox: Reminders | null = null;
let bound = "";
let generation = 0;
let waitTimer: ReturnType<typeof setTimeout> | undefined;
/** Waits for the next reminder, its lead before it starts (Android's Remind me before a programme). */
const reminderClock = new ReminderClock({
    box: () => reminderBox,
    lead: () => settings.get().reminderLeadMin * 60_000,
    onDue: (due) => {
        reminders.set([...(reminderBox?.all ?? [])]);
        dueReminder.set(due);
    },
    onError: (error) => log("Reminders", String(error)),
});
// The lead changed on the phone and came with the account: wait for the right moment again.
let lead = -1;
settings.subscribe((s) => {
    if (s.reminderLeadMin === lead) return;
    lead = s.reminderLeadMin;
    if (reminderBox) reminderClock.restart();
});

export async function bindPlaylist(id: string | null): Promise<void> {
    if (!id || id === bound) return;
    bound = id;
    health = new ChannelHealth(kv, healthKey(id));
    reminderBox = new Reminders(kv, remindersKey(id));
    await health.load().catch((error: unknown) => log("Events", String(error)));
    const list = await reminderBox.load().catch(() => []);
    reminders.set([...list]);
    reminderClock.restart();
}

/** The sports and pay-per-view channels that aren't hidden. */
export async function sportsChannels(): Promise<Item[]> {
    return visibleItems(await kindItems("live")).filter((channel) => sportyChannel(channel.name, channel.group));
}

/** Events from the guide on the TV, plus channel names whose guide lists none. */
export async function buildEvents(): Promise<void> {
    const sports = await sportsChannels();
    const guide = await guideByChannel();
    const now = Date.now();
    const until = now + eventsAheadMs(settings.get().guideDays);
    const rows: { channelId: string; title: string; start: number; stop: number }[] = [];
    for (const channel of sports) {
        if (!channel.tvgId) continue;
        for (const programme of guide.get(channel.tvgId) ?? []) {
            if (programme.stop > now && programme.start < until) {
                rows.push({ channelId: channel.id, title: programme.title, start: programme.start, stop: programme.stop });
            }
        }
    }
    const fromGuide = groupEvents(rows, now);
    const covered = new Set(fromGuide.flatMap((event) => event.channels));
    let named: { channelId: string; event: { title: string; start: number | null } }[] = [];
    try {
        named = eventsInNames(
            sports.filter((channel) => !covered.has(channel.id)).map((channel) => ({ id: channel.id, name: channel.name })),
            now,
            until,
        );
    } catch (error) {
        log("Events", String((error as Error)?.message ?? error));
    }
    liveEvents.set(withNamed(fromGuide, named, now));
}

function clearWait(): void {
    clearTimeout(waitTimer);
    waitTimer = undefined;
}

/** Tries the channels that might show `title`, best first. One connection: the previous closes before the next opens. */
export async function tuneEvent(title: string, channelIds: readonly string[] = []): Promise<void> {
    const mine = ++generation;
    clearWait();
    const channels = visibleItems(await kindItems("live"));
    const guide = await guideByChannel();
    const now = Date.now();
    const words = tuneWords(title);
    const listed = new Set(channelIds);
    const soon = now + 3600_000;
    const candidates: TuneCandidate[] = [];
    for (const channel of channels) {
        // Auto-tune tries channels unattended, so it never stops on a locked one to ask for the PIN.
        if (refused(channel)) continue;
        const programmes = channel.tvgId ? (guide.get(channel.tvgId) ?? []) : [];
        const nameMatch = hasWords(channel.name, words);
        const guideMatch =
            listed.has(channel.id) ||
            programmes.some((programme) => programme.start < soon && programme.stop > now && hasWords(programme.title, words));
        if (!nameMatch && !guideMatch) continue;
        const remembered = health?.of(channel.id) ?? { okAt: 0, deadAt: 0 };
        candidates.push({
            id: channel.id,
            name: channel.name,
            group: channel.group,
            region: channel.region ?? regionTag(channel.name, channel.group),
            nameMatch,
            guideMatch,
            okAt: remembered.okAt,
            deadAt: remembered.deadAt,
        });
    }
    const ids = rankForTune(candidates, now).map((candidate) => candidate.id);
    if (!ids.length) {
        tune.set(null);
        notice.set(t.tuneNothing(title));
        return;
    }
    tune.set({ title, ids, at: 0, found: false });
    await tryAt(0, mine);
}

async function tryAt(at: number, mine: number): Promise<void> {
    if (mine !== generation) return;
    const session = tune.get();
    if (!session) return;
    clearWait();
    if (at >= session.ids.length) {
        const name = session.title;
        generation++;
        tune.set(null);
        notice.set(t.tuneNone(name));
        await stop();
        return;
    }
    const channels = visibleItems(await kindItems("live"));
    const channel = channels.find((item) => item.id === session.ids[at]);
    // Locked since the list was made (another profile, Lock channels again): passed over, not counted as dead.
    if (channel && refused(channel)) {
        tune.set({ ...session, at: at + 1, found: false });
        await tryAt(at + 1, mine);
        return;
    }
    if (!channel) {
        moveOn(at, mine);
        return;
    }
    if (session.at !== at || session.found) tune.set({ ...session, at, found: false });
    waitTimer = setTimeout(() => moveOn(at, mine), Math.max(5, settings.get().tuneWaitS) * 1000);
    await play(channel, [channel]);
}

/** The channel at `from` didn't play, or waited too long. A second call for the same index does nothing. */
function moveOn(from: number, mine: number): void {
    const session = tune.get();
    if (mine !== generation || !session || session.at !== from) return;
    clearWait();
    const id = session.ids[from];
    if (id) void health?.failed(id);
    tune.set({ ...session, at: from + 1, found: false });
    void tryAt(from + 1, mine);
}

/** Another channel in the tune list. Past the last one, none of them played. */
export function stepTune(by: 1 | -1): void {
    const session = tune.get();
    if (!session) return;
    const next = session.at + by;
    if (next < 0) return;
    clearWait();
    if (next >= session.ids.length) {
        void tryAt(next, generation);
        return;
    }
    tune.set({ ...session, at: next, found: false });
    void tryAt(next, generation);
}

/** The picture is the wrong event: try the next channel, without calling this one dead. */
export function skipTune(): void {
    stepTune(1);
}

export function cancelTune(): void {
    generation++;
    clearWait();
    if (tune.get()) tune.set(null);
}

export function reminderOn(channelId: string, start: number): boolean {
    return reminders.get().some((reminder) => reminder.channelId === channelId && reminder.start === start);
}

/** Sets or clears a reminder and says which, over whatever is on screen. */
async function toggleReminder(reminder: Reminder): Promise<void> {
    const box = reminderBox;
    if (!box) return;
    const on = await box.toggle(reminder);
    reminders.set([...box.all]);
    notice.set(on ? t.reminderAdded(reminder.title) : t.reminderRemoved(reminder.title));
    reminderClock.restart();
}

export async function toggleEventReminder(event: LiveEvent): Promise<void> {
    const channelId = event.channels[0];
    if (!channelId || !event.timeKnown) return;
    const channel = (await kindItems("live")).find((item) => item.id === channelId);
    await toggleReminder({
        channelId,
        channelName: channel?.name ?? "",
        title: event.title,
        start: event.start,
        stop: event.stop,
        tune: true,
    });
}

/** The guide grid's OK on a programme that hasn't started: Watch on its reminder plays the channel. */
export async function toggleProgrammeReminder(
    channel: Item,
    programme: Pick<Programme, "start" | "stop"> & { title: string | null },
): Promise<void> {
    await toggleReminder({
        channelId: channel.id,
        channelName: channel.name,
        title: programme.title ?? channel.name,
        start: programme.start,
        stop: programme.stop,
    });
}

export async function watchDue(): Promise<void> {
    const due = dueReminder.get();
    dueReminder.set(null);
    if (!due) return;
    if (due.tune) {
        await tuneEvent(due.title, [due.channelId]);
        return;
    }
    const channel = (await kindItems("live")).find((item) => item.id === due.channelId);
    if (channel) await play(channel, [channel]);
}

export function dismissDue(): void {
    dueReminder.set(null);
}

/** Hears the player: a picture keeps this channel, an error or a dropped stream tries the next. */
export function attachTune(): void {
    useChannelHealth({
        of: (id) => health?.of(id) ?? { okAt: 0, deadAt: 0 },
        failed: (id) => void health?.failed(id),
        played: (id) => void health?.played(id),
    });
    onStopped(cancelTune);
    onLiveEnded(() => {
        const session = tune.get();
        if (!session || session.found) return false;
        moveOn(session.at, generation);
        return true;
    });
    playback.subscribe((state) => {
        const session = tune.get();
        if (!session) return;
        const id = session.ids[session.at];
        if (!id || state.item?.id !== id) return;
        if (state.state === "playing" && !session.found) {
            clearWait();
            tune.set({ ...session, found: true });
            void health?.played(id);
        } else if (state.state === "failed" && !backupSearching()) {
            moveOn(session.at, generation);
        }
    });
    currentId.subscribe((id) => void bindPlaylist(id));
}
