# Live events

Melvin, 2026-11-17, from the app audit: a list of today's games, fights and pay-per-views, so a live event is one tap away instead of a scroll through dozens of "PPV 1 … PPV 50" channels. Each event has a Tune button, and you can follow teams and leagues to get alerts.

## How it works

- **Built from the guide** (`core/Events.kt`, with tests), and from channel names where the guide is empty (below). The window is at least 36 hours ahead, and grows with Settings › Guide days (so ISO-dated slot names two days out still show). A programme counts as an event when:
  - its channel's name or category marks it as sport or pay-per-view (Sports, PPV, ESPN, TSN, DAZN, UFC and so on);
  - its title names a match ("Leafs vs. Canucks", "Arsenal v Chelsea", "Lakers @ Celtics") or an event ("UFC 312", "Grand Prix", "Final");
  - it isn't filler ("Highlights", "Countdown", "SportsCenter", "Paid Programming").
- **One row per event.** The same title on several channels, starting within 30 minutes of each other, is one event, and the row says how many channels show it. A replay hours later is a separate row.
- **Tune** hands the title to [auto-tune](auto-tune.md). Auto-tune finds a working English stream for it, one connection at a time. Tune shows when the event is live or starts within the hour. Before that, the row has a bell instead. The bell pops when a reminder is set or cancelled, like the guide's bell ([branding](branding.md)).
- **Follow** a team, league or fighter by typing it ("Canucks", "UFC", "Premier League"). It has to match a whole word, so "Can" doesn't match "Canucks". Events you follow come first. After each guide refresh, an alert is set before each followed event, using the guide's reminder lead time (Settings › Guide). Tapping the alert auto-tunes that event, even when another alert is on the same channel. Unfollowing takes away the alerts it set, except those another followed name still covers. Alerts are ordinary guide reminders (WorkManager jobs), so they survive restarts. On Android TV the type-to-follow box stays off (phone or website), and chips already followed can still be removed ([TV](tv.md)).
- **From channel names when the guide lists nothing** (Melvin, 2026-11-25: "go ahead and build out the 2 small items"; `core/ChannelEvents.kt`, with tests). Providers rename event slots before each event ("PPV 7: UFC 312 10PM ET", "US| NHL 05: Leafs vs Canucks @ 7:00 PM EST", "DAZN 3 | Canelo vs Crawford Sat 9PM ET") in no one format, so for each sports or pay-per-view channel whose guide has no event in the next 36 hours, Tuned:
  - takes the country ("US|"), a country-plus-tag ("US (Paramount 006)|", "US (P+) " with only a space), platform tags ("(Apple) (MLS) 002|", "(Victory+ 001)|", "(MX) (VIX 01)|"), status chips ("End|", "Next|", "Live|"), language sport labels ("Fotboll:", "Basket:"), and slot labels ("PPV 7:", "NHL 05 -") off the front, but keeps an event's own number ("UFC 312");
  - when pipes remain after the time is removed ("Rockets vs. Nuggets | all | | 8K EXCLUSIVE | FR: …"), keeps the fixture segment and drops metadata tails;
  - reads the time from anywhere in the name ("10PM", "7:00 p.m.", "19:30", "19h30", full ISO/SQL stamps with optional seconds/millis such as `(2026-12-16 15:00:00)` or `2026-11-21T11:50:00.000Z`, and European `21-11-2026 | 00:00 (GMT)`), with a date ("11/26", "2026-11-26", "21-11-2026", "Nov 26"; slash dates month-first as North American providers write them, unless the first number can't be a month; hyphenated four-digit years are day-first), a weekday ("Sat") and a zone (ET, PT, CT, MT, AT, GMT, UTC, UK, BST, CET, AEST) beside it. A time with no zone is in Settings › Guide › Time zone. A time with no date is the next one that hasn't ended, so "1AM" read at noon is tonight's; a second time for another coast ("10PM ET / 7PM PT") comes off too;
  - keeps what is left only if the same rules as the guide's titles call it an event, and the name was written as "slot: event", gives a time, or names a match ("Lakers @ Celtics"). So "PPV 7", "NFL 01 -- No Event --", "Sky Sports Main Event" and "Sky Sports Golf Open" are no event.
  - An event from a name lasts 3 hours, since the name only says when it starts. It joins the guide's event of the same title starting within 30 minutes (or any one, when the name gives no time), so the row counts both channels.
  - A name with no time is listed under Later today with "No time" where the time would be, and Tune instead of a bell, since it may be on now. It never sets an alert.
  - A name the rules can't read (a date that doesn't exist, "2/30") is skipped, and anything else that goes wrong reading names is logged and leaves the guide's events as they were.
  - Character classes in the name parser must not start with `[:` (write `[.:]` / `[h:]`, not `[:.]` / `[:h]`): Android's ICU reads `[:` as a POSIX class and throws `PatternSyntaxException: Incorrect Unicode property`, which on 2.25.1 took down Live Events on open (Melvin, 2026-11-29).
- Hidden countries and groups are left out. "No event" placeholders and channels a scan found dead stay in, because an empty slot can carry the next event once the guide lists one.

## Times

Melvin, 2026-11-18: "it's not clear what timezone these are in, it should be adjusted based on the users current timezone. Can we add timezone in our settings and have it default to the device", and "truncate the day of the week to just 3 letters". So:

- Times show in the zone from Settings › Guide › Time zone, which follows the phone unless a zone is picked. "Later today" and "Tomorrow" split at midnight in that zone.
- A line under the follow box says which zone ("Times in PST"). The guide grid's corner ("Today · PST") and a channel's guide day headers say it too.
- Events after today read "Wed 9:00 p.m.", with the weekday cut to three letters.
- Guide times are stored as moments, converted from each programme's own XMLTV offset (a time with none is UTC, as XMLTV says), then moved by any `tvg-shift` and guide fix. The zone setting only changes how they read.

## Where

The Live events chip, first in the Live TV tab's row of categories, opens it (it was a trophy button beside search until Melvin's UI review on 2026-11-18 moved it, to give the search box its width). On a Samsung TV the same chip leads the group row when the playlist has a sports or pay-per-view channel, and auto-tune and reminders use `@tuned/shared/events` and `@tuned/shared/reminders` while the app is open ([Samsung TVs](tizen.md)).

## For you glyphs (2026-12-13)

Live events on For you (Android, Samsung, Vega) show a **coloured** soft tile with a matching sport glyph inferred from the event title (`Events.sportKind` / `@tuned/shared/events` `sportKind` + `SPORT_COLOURS` / `Events.Sport.palette`): each kind gets its own glyph and tile colour so the shelf isn't a wall of one accent. Material sport icons for soccer, basketball, hockey and the rest; **boxing** uses closed gloves (`ic_sport_boxing` / Tuned path); **other combat** (UFC, MMA, wrestling, …) uses open MMA gloves (`SportsMma`). Unknown titles get a trophy. Channel logos stay off that shelf (one stream rule — no live previews). Team badges on the Live events list come from ESPN when matched (below).

**Custom Home Live events carousels** (2026-12-13, Chillio UX borrow). Beside the built-in Live events shelf on For you, Settings › Custom Home can add several carousels that each filter today's events with a whole-word query (`Events.matching`, the same rules as Follow — "hockey", "boxing"; blank keeps every event). They share the guide-built list; nothing opens a stream until Tune. Definitions ride with the other custom shelves (`homeCarousels`); see [For you](home.md#build-your-own-carousels-melvin-2026-12-12).

## Marketing (Melvin, 2026-12-05)

Sell the combination, not uniqueness of name parsing alone: Live events from the guide **and** empty pay-per-view slot names, then **Tune** tries streams one at a time until one plays. OTT Navigator's Sports Center (from 1.7.6.1) also reads event-channel names when the guide is a placeholder and lists channels for the user to pick — that is discovery, not Tuned's Tune loop ([website](website.md)). Sports hubs that jump from a fixture to a mapped channel are the same kind of near-miss. Store **listings and screenshots** stay behavioural and name no sports brand; the running app may show team badges ([premium](premium.md)).

## Sports Hub polish (2026-12-13)

Borrowed the **fixture-first** clarity of GridStreamr's Sports Hub (pick the match → see matching broadcasts → watch), without MultiView or live previews ([scope](scope.md), [auto-tune](auto-tune.md)).

- The screen keeps the title **Live events** (not "Sports Hub"). A short hub hint (pick a match → matching channels → Tune one at a time) shows with the **empty** state; when fixtures are on screen, the list and match sheet carry that job so the first viewport stays fixtures.
- **Chrome distilled (2026-12-14):** timezone line is quiet metadata at the top; sport chips and fixture sections follow; **Follow** is a chip that expands the type field (phone) or TV phone/website hint, with followed names as chips — never a full text field above the list.
- **Fixture row layout (2026-12-14):** each row stacks Live/time above the title (For you hierarchy), with a fixed leading slot — team badges when matched, otherwise the same coloured soft sport tile + glyph as For you — so the list scans as a sports hub before Tune. Once a game has started, the line under the title leads with the score (home–away, same order as the badges). Row opens matching channels (TalkBack: “See matching channels”); the radar still Tunes. On a TV, start focus lands on the first fixture (or Follow when the list is empty); the match sheet’s Tune button takes start focus and dismisses with Back (no Cancel after Tune). Type roles: fixture **titleMedium**, Live/time **label**, score·league·channels **bodySmall**, section **labelLarge** — Roboto/Material only.
- **Width classes (2026-12-14):** `ScreenLayout` drives the list — compact phones stay full-bleed; medium caps at 720 dp and slightly larger badges; expanded (tablet/TV) caps at 840 dp with larger sport art and a touch more row padding on TV. Match sheet body caps at 560 dp on phone/tablet and stays full-bleed inside `TvSafeArea` on TV ([large screens](large-screens.md)).
- **Copy clarify (2026-12-14):** helper text uses the same name as the button (`Auto-tune` / local `tune_button`), not a shorthand “Tune”; empty/match-empty states name the recovery; nameless start times read **Time unknown**; sport-filter empty points at All / another sport; loading spinners announce for TalkBack.
- Sport filter chips (All + kinds present on screen) use `Events.sportKind` labels — Soccer, Boxing, Combat sports, and so on.
- Tapping a tunable row opens a **match sheet**: ranked playlist channels (guide hits and health first, quality labels when known). **Tune** still walks the full ranked list one connection at a time; tapping a row plays that channel alone. The radar button on the row still starts Tune immediately with the event's known channel ids preferred (same seed as the TV apps' `tuneEvent(title, channels)`).
- After Tune lands on a working channel, the player offers **Save for next time?** — Add to favourites or Add to list — opt-in only, never auto-star.
- TV shared parity for the match sheet / post-Tune save can follow; Android ships first. Samsung/Vega already seed Tune with known channels.

## Schedules, scores and team badges from ESPN (2026-12-18)

Melvin, 2026-12-13: drop the in-app ban on sports brands / team logos (that rule stays for **store screenshots and listings only**), and ship schedules + badges. TheSportsDB's free day list was the first source. Melvin, 2026-12-18: it isn't reliable enough — switch to ESPN.

The free day list returned three events for a sport, and on 16–18 December 2026 those were other leagues (NBL, EuroLeague, the Swedish league) while ESPN's NBA and NHL boards had the full slate. ESPN's site scoreboard needs no key. It is undocumented and Disney's terms forbid scripted collection, so Tuned caches it the same way as TMDB and does not poll per fixture.

- Devices ask Tuned's shared cache first (`POST /api/sports/lookup`, flag `sportsdb_cache` — the flag id is unchanged), keyed `event|<normalized title>|<yyyy-MM-dd>` — the same fill-on-miss + contribute pattern as TMDB / MDBList ([player](player.md)).
- On a miss or a stale row Tuned fills from `site.api.espn.com` league scoreboards (`basketball/nba`, `hockey/nhl`, `football/nfl`, `baseball/mlb`, `mma/ufc`, and soccer by league — `eng.1`, `esp.1`, `ger.1`, `ita.1`, `fra.1`, `usa.1`, `uefa.champions`, or the one league named in the title). `soccer/all` is not used; it stops at 50 games. A US evening game is filed on the US date and often starts after midnight UTC, so a miss on the key's date is retried on the day before. An event whose start isn't that UTC day never matches, which keeps an off-season board (it jumps to next season) off today's list.
- Clients that fetched ESPN themselves (Tuned down, overloaded, or signed out) contribute back via `POST /api/sports/contribute`.
- Live events rows show home/away badges when matched, and the league name under the title; otherwise the sport glyph stays. The leading art slot is a fixed width (two badges), so "Live" and titles stay vertically aligned when some rows have logos and others don't (Melvin, 2026-12-14). Once the game has started or finished, that line leads with the score, home then away, the same order as the badges. A 0–0 that hasn't started stays hidden.
- A finished row is kept six hours. A game that hasn't started is refreshed within two minutes so the score shows up after tip-off. A live score is kept 45 seconds, shorter than the screen's one-minute reload. A miss is kept 30 minutes. The same windows apply on the device and on the server, so a stale shared row is filled again instead of being served forever.
- One league board is reused for every fixture that shares it. Each enrich starts at most **16** scoreboard asks. On ESPN **403** or **429**, Android pauses upstream asks for five minutes, stops the current enrich, and does **not** cache the failure as a miss.

## Nickname titles get badges too (2026-12-14)

Melvin, 2026-12-14: IPTV titles often name only nicknames ("Steelers vs. Jaguars", "BULLS VS MIA - HEAT") with no NFL/NBA word, so the list fell back to the trophy glyph.

- `TeamNicknames` (Android `:core`; mirrored in `devices/lib/sportsdb-nicknames.mjs` and `@tuned/shared/team-nicknames`) maps nicknames → sport + full club name; `MIA - HEAT`-style sides strip the city abbrev first.
- Android `Events.sportKind` and server `inferSport` use that map when league keywords are absent, so the ask is the NBA board, the NHL board, and so on.
- Match scoring accepts nickname tokens against the full team name. Shared nicknames across leagues (Panthers, Jets, Giants, …) only resolve when the opponent locks the sport.
- TV `sportKind` stays keyword-only so Tizen's first-paint `index-*` chunk keeps the Chromium 69 budget; `sportKindWithNicknames` is ready for lazy Live events enrichment on TV.

## Fast on a weak TV (2026-12-30)

Melvin, 2026-12-30: "Loading live events on a lower powered Google chromecast device causes the app to stall and eventually crash. Can you please investigate, how to optimize that page for lower cpu and memory". His Chromecast with Google TV has 2 GB, a 32-bit chip and 14,803 channels with 56,303 guide entries. Sentry (TUNED-ANDROID-8) had the freeze: matching fixtures to ESPN's games on the screen thread, splitting every team name again, with newly built regexes, for every fixture and game pair. Android closes an app that doesn't answer for long enough, which was the crash. So:

- **`SportsRepository.enrich` always works off the screen thread**, whoever calls it, with a test that fails when any of it runs on the caller's.
- **A day's games are split into words once** (`SportsDb.Games`), and a title is scored only against games that share a word with it: 600 fixtures against 250 games went from 1,266 ms to 57 ms on a Mac.
- **The title rules never run while drawing.** Each row's sport and cache key are worked out with the lists (`ListedEvent`, `EventSections.of`), off the screen thread. They used to run over every event each time the page changed.
- **The guide is read once, not every minute** (`EventsRepository.events`). One reading serves Live events, For you and the alerts until the guide changes (a refresh, a playlist switch, an offset or a channel's guide fix; `EventDao.guideMark` tells without reading it), what's hidden, Guide days or the time zone changes, or 10 minutes pass; in between only the clock moves events along. Opening Live events from For you reuses its reading.
- **Each programme is read once**, not once for every channel sharing its guide, and each different title and channel goes through the rules once (`Events.fromGuide`).
- **A channel name that can't hold an event** ("Sky Sports 1") is passed over with one look (`ChannelEvents.hint`). A word added to `Events.eventWords` is added there too.
- **ESPN's boards are read as they download**, keeping only the fields shown, instead of being held whole as text and again as a tree.
- **Nothing refreshes while the page is off screen.** It stays alive under the player, where its minute-by-minute reload competed with the video. It catches up as soon as it shows again.

## Not done

- Match sheet and post-Tune save on Samsung/Vega (shared ranking helpers already exist; UI polish is Android-first this cut).
- ESPN enrichment on Samsung/Vega (Android ships the shared cache + client fallback first).
- Tennis, boxing and Formula 1 don't get a crest. College boards are asked only when the title says college or NCAA. Smaller soccer leagues are asked only when the title names them.
