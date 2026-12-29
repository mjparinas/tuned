# Profiles

Melvin (2026-11-17) asked for "profiles and pin lock". The parental PIN for adult categories already existed ([security](security.md)); profiles are new.

## What a profile keeps

Each profile has its own **favourites, watch history (Continue Watching and watched marks) and seen episodes** ("new episodes"). Everything else is shared: the playlist and guide, settings, downloads, channel health and the saved logins. One household shares one provider account, so splitting the playlist or settings would only add work. The filters chosen on Live TV, Movies and Shows are each profile's own too, kept on the device until changed ([playlist](playlist.md), Melvin, 2026-11-21). **Favourite genres** for For you shelves are per profile as well (Melvin, 2026-12-13: SWIPTV-inspired), encoded beside Home rows in the Tuned account backup — not a household setting.

- The profiles live in Room (`profiles`), and the one in use is a single row in `current_profile`. Every list query reads that row in SQL, so a switch refreshes every list, pager and Continue Watching row at once with no code passing a profile id around. Writes go through DAO methods that stamp the profile in use.
- The profile in use is mirrored into DataStore (`profile_id`, `kids_profile`, `profile_count`) so the first frame knows it without opening the database. `ProfileRepository` writes both and puts the mirror right at start. The mirror is never backed up.
- **Profiles sync between devices** (Melvin, 2026-11-19): every profile, its avatar and PIN hash, and everything it keeps travel in the backup, so a TV restored from the Tuned account has the phone's profiles ([accounts](accounts.md)). Favourite genres ride on each profile as `favouriteGenres` (`FavouriteGenreStore` / `ProfileSync`), blank in older copies meaning none. Movies/Shows Layout rides as `posterLayout` the same way (Melvin, 2026-12-29). When a backup has a layout for only some profiles, each profile missing the field keeps its own local choice. A blank layout resets that profile to Comfortable. Removing a profile clears its layout even with an older backup.
- Upgrading (database version 13) gives everything already saved to the first profile, named "Me" until renamed.

## Kids profiles

- Only kids and family categories show: groups with kid, child, cartoon, family, junior, disney, nick, baby, animation or boomerang in the name, plus live channels whose own name has one of those words (except family and animation, which match grown-up channels such as "Family Guy 24/7"). `core/KidsContent` holds the rule; the SQL in `Daos.kt` applies it, and a test checks the two agree.
- Adult categories never show, even with the parental PIN.
- There's no Settings button on Home, and profiles can't be added, changed or removed from a kids profile.
- **Favourite genres on kids** (2026-12-13): the picker and For you shelves only keep family-safe TMDB genres (`FavouriteGenres.KIDS_SAFE` — Animation, Adventure, Comedy, Documentary, Family, Fantasy, Music). Horror and the rest are never offered; a grown-up copy's unsafe picks are dropped when read for a kids profile.
- **Leaving a kids profile asks for the parental PIN** (or the target profile's own PIN), including from "Who's watching?" at start. So a kids profile can't be made without a parental PIN: saving the first one asks to set it.

## PIN locks

- Any profile can be locked with its own PIN of 4 to 8 digits, stored as a `PinHash` like the parental PIN. Switching to it, or editing it from another profile, asks for it.
- "Forgot PIN" takes the account password (or playlist link) instead.
- One throttle (`PinThrottle`) covers every PIN on the device: five wrong in a row wait 30 seconds.
- Switching profile locks adult categories again, since an unlock belongs to the person who typed the PIN.
- **The player enforces the same rules as the lists** (security audit, 2026-11-18). The quick-settings tile, the favourites widget, Android TV's home screen cards and other apps' play intents open the player without going through a list, so the player itself (`PlayGate`) refuses an adult channel while adult categories are locked, and anything outside kids and family on a kids profile, with a short message. The home screen widgets (favourites and Continue watching) and TV cards leave those out too. Before this, the tile reopened an adult channel after the unlock had ended.

## Channel and group locks (Melvin, 2026-12-05)

Lock individual Live TV channels or whole Live TV groups behind the **existing parental PIN**, free for everyone (like hidden groups and adult categories; [premium](premium.md), [settings](settings.md)).

- **What is locked.** A synced set in settings (`locks`), the same shape as hidden groups: `c:<stable id>` for a channel and `g:0:<group>` for a Live TV group (`core/Locks`, `@tuned/shared/locks`). The id stays text in the key so it stays whole in JavaScript. Films and episodes are never locked this way.
- **Still in the lists.** A locked channel stays visible with a padlock; opening it asks for the parental PIN. That unlock opens every lock until the app closes or the profile switches (in memory only, like adult unlock — never stored). Settings › Profiles and parental controls can lock them again without closing Tuned, or remove every lock after the PIN.
- **Kids profiles.** A kids profile never opens a lock (refused with a short message, no PIN prompt), and isn't offered Lock or Unlock. Adult categories keep their own rule (`PlayGate`); a channel lock is in addition.
- **Where you set them.** On Android: long-press a channel (or Lock channel on its page), and Lock this group beside a chosen Live TV group chip. On Samsung: the Red key on a focused Live channel, and a Lock chip beside Pin / Hide. On Vega: hold OK for Lock channel, and a Lock chip beside Pin / Hide. The first lock on the phone can create the parental PIN; TVs can't create one, so locking there needs a PIN already on the account, and a phone lock still holds on a TV that has none yet (with a line saying to set the PIN on the phone or website).
- **Sync.** `locks` travels with the Tuned account backup like `hidden_groups`, so phone locks hold on Samsung and Vega (`settings-sync`). Channel up and down, dial, flip back, start on the last channel, auto-tune and backup copies skip a locked channel while the locks are shut.
- **Samsung and Vega** match the same session and padlock behaviour from `@tuned/shared/locks` (`LockSession`); adding and clearing stay on the TV once a parental PIN exists on the account ([tv-parity](tv-parity.md)).

## Who's watching

- **Pictures** (Melvin, 2026-11-18: "make this page look more visually appealing … allow people to choose an avatar … special avatars for pro users only"). A profile wears an avatar, an emoji on a soft gradient, or its first letter on its colour as before. Emoji cost nothing to download, stay sharp at every size, and are from Unicode 10 or older so Android 8 draws them. The set is in `core/Avatars.kt`; the stored key (`profiles.avatar`, database version 17) never changes, and an unknown key falls back to the letter.
- Twelve are free (fox, panda, tiger and friends; they take the profile's colour). Twelve are **Premium** (dragon, unicorn, T. rex, rocket, wizard, crown and more), each with its own gradient and a slowly turning gold, rose and cyan ring on the picker, still on Home's small badge. Without Premium they show a lock and open the Premium screen. A profile keeps a Premium picture it already has if Premium ends, since taking it away would only annoy.
- On a TV the picker opens with the remote on the first profile, so OK alone picks it (Melvin, 2026-11-20; [TV](tv.md)).
- The picker is centred on a soft glow of the accent colour, with large rounded-square pictures (104dp), a ring around the profile in use, a Kids pill under kids profiles, a press and focus bounce, and "Manage profiles" as a button under the profiles instead of a pencil in the corner. On Android TV, Manage profiles (add and rename) stays off — those stay on the phone or website — and a line says so; switching and PIN unlock remain ([TV](tv.md)). At start the upper left carries the Tuned mark and name (Melvin, 2026-11-18: "add the tuned logo and name on the upper left side"); opened from Home or Settings it has a back arrow instead, on a see-through title bar so the glow shows behind the title (Melvin, 2026-11-21: the title "has like a white background to it, which is drawn on top of the gradient. I don't want to see that"), and on a TV that bar keeps the mark on the right ([TV](tv.md)).
- **TV focus matches the phone's ring** (Melvin, 2026-11-22: on the TV "the selection box around the currently highlighted users is very thick and prominent. on the mobile, its much more subtle but still obvious"). The remote's highlight is the same 3 dp accent ring on the picture the phone uses for the profile in use, with the focus bounce still lifting it; focus and "in use" never stack into a double frame, and nothing draws a box around the name. Phones are unchanged (touch never focuses).
- **At most six profiles** (Melvin, 2026-11-18: "there should be [a limit] otherwise the ui will be cluttered", then "change that to 6 so it's even"). "Add profile" disappears at six (`ProfileRules.MAX_PROFILES`). A device that somehow has more keeps them all.
- With more than one profile, the app opens on "Who's watching?" (Settings: "Ask who's watching at start", on by default, as most households with profiles share a device). With one profile nothing changes: no picker and no profile button.
- **A tap is never met with nothing** (Melvin, 2026-11-30: after an update, tapping a name did nothing and Settings was unreachable, so he couldn't tell a migration from a hang). Picking a profile shows a spinner at once ("Opening…", then after two seconds that an update can take a minute while Tuned updates the library). While Room hasn't listed the profiles yet (no `profiles_seen` copy, often the first open after an update), the screen says "Updating Tuned…" instead of staying blank. Logs sits on the brand bar at start and on the title bar from Home, so a stuck wait can still open Settings › Updates and advanced › Logs without finishing a pick; a failed open offers Logs too. The database open logs "Opening the database (may migrate after an update)" and "Database ready" ([speed](speed.md), [diagnostics](diagnostics.md)).
- Home shows the profile's badge beside the search box while there is more than one profile; tapping it opens a **quick menu** ([below](#profile-quick-menu-and-incognito-2026-12-13)). It is as tall as the search box (a 56dp button around a 48dp picture) on Live TV, Movies and Shows (Melvin, 2026-11-19: "make the user button bigger"; at 28dp it looked lost beside the tall search box). On a TV it shows the accent outline around the picture when the remote is on it, and the same quick menu opens from the rail. Settings › Profiles adds and manages them.

## Profile quick menu and Incognito (2026-12-13)

SWIPTV-inspired (Melvin likes Incognito). With more than one profile, the Home badge (phone search row; TV rail) opens a `TunedSheet` instead of jumping straight to Who's watching:

1. **Switch profile** → Who's watching (PIN-gated as today).
2. **Switch playlist** → Settings › Playlists.
3. **Refresh now** → `scheduler.refreshNow()` with a spinner on the row.
4. **Settings** → Settings.
5. **Incognito** → session toggle (below).

On a **kids profile** the menu shows only **Switch profile** — no Settings, playlists, refresh or Incognito (leaving kids still asks for the parental PIN via Who's watching).

**Incognito** is a device-local **in-memory session flag** (`data/Incognito`), not a backed-up setting and not per-profile preference: it lasts until turned off or the process ends. A clearer mental model than a sticky preference, and turning it off never rewrites skipped history. While on:

- No Continue watching / watch history writes (`PlaybackProgress`, mark watched).
- No seen-episode marks when a show opens.
- No Trakt or Simkl scrobble.
- Favourites still work.
- The avatar wears a quiet dimmed ring (and TalkBack says Incognito is on).

A kids profile clears Incognito if it was somehow left on. One stream connection is unchanged; nothing previews a second stream.

- **On Samsung TVs** (Melvin, 2026-11-27): the same profiles, read from the Tuned account's backup, with the same PINs, kids rules and "Who's watching?" at start; adding and changing stay on the phone or website, as on Android TV ([Samsung TVs](tizen.md)).
- **On Fire TV sticks on Vega OS** (Melvin, 2026-11-27): the same, with the PIN picked on a pad on screen, each profile's own favourites and Continue watching, and a profile's first time on a playlist starting with the favourites the account keeps for it ([Vega OS](vega.md)).
