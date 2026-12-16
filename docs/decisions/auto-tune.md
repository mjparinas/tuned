# Auto-tune

Melvin, 2026-11-17: finding a live event such as a UFC fight "takes me forever". A search turns up close to a hundred channels across Sports, PPV and country categories, and about half of them don't work. "I really just want to watch the first good quality stream that's in English", found the way a radio's auto-tune finds a station.

## How it works

1. **Search finds events, not only channels.** On Live TV, a search matches channel names and also the guide's programmes on now or within the hour, across every category. "UFC" finds the PPV channel showing tonight's card even when its name is "US| PPV 7". Every word of the search must appear, in any order, and letters and digits count as separate words, so "UFC 335" also finds "UFC335 Main Card" and "PPV 2: 335 UFC" (`Tuner.words`, up to the three longest words).
2. **Auto-tune ranks what the search found** (`core/Tuner.kt`, with tests):
   1. channels that failed in the last 6 hours go last (they get another chance after that);
   2. English first: US and CA tags (Melvin, 2026-11-17: "prioritize US and Canada"), then UK, EN, AU, IE and NZ, then channels with no country tag, unless the name says another language ("Spanish", "Dubbed"); other countries' channels go after;
   3. channels that played in the last week before unknown ones;
   4. a guide match before a name-only match;
   5. sharper first: the height measured last time, or 4K, FHD, HD and SD in the name.
3. **The player tries them one at a time** (`player/AutoTune.kt`). A channel that errors, or shows no picture within 8 seconds (Settings › Auto-tune, 5 to 20 seconds; Melvin found waiting on dead channels the slowest part), is noted as dead and the player moves to the next. The first one that draws a picture is noted as good and plays. Next and previous in the player move through the same list, and a **Next stream** button (bottom right, with the controls and for 5 seconds after a channel is found) moves on when the channel that played is the wrong event (Melvin, 2026-11-17: "a go to the next one button that keeps going just in case it's not the right one"); auto-tune keeps skipping channels that don't play from there. If a tuned channel drops later and its own retries fail, the player moves on to the next one too.
4. **It remembers** (`channel_health` table): when each channel last played or failed, and its picture height. The next search starts on a known-good channel.

Settings › Auto-tune has two choices: how long to wait for a picture, and the lowest picture to accept (any, 540p, 720p or 1080p). A channel below that is remembered as a fallback and played only if nothing sharper works. Playback can start before the picture's height is known; that channel is not accepted until the size arrives, and if the size never does it stays only once the wait runs out.

## One connection at a time

Providers limit how many streams an account may have open, and Melvin doesn't want to risk a ban. Auto-tune never opens two channels at once: moving on releases the current stream before the next starts, and nothing is fetched ahead. For the same reason there is no multi-view.

## Marketing (Melvin, 2026-12-05)

Among listed mobile and TV players, ranked try-until-picture auto-tune with **Next stream** still had no documented peer after the competitor check. Fixture sports hubs and "tap to watch" lists are near-misses, not this feature. Safe claim: tap Tune and Tuned tries streams one at a time until one plays — never "only Tuned finds sports" ([events](events.md), [website](website.md)).

## Live events seed (2026-12-13)

When Tune starts from a Live event (match sheet or the row's radar), Android now passes that event's known channel ids and tries them first — ranked among themselves with the same health / English / quality rules — then any broader title-search hits (`Tuner.preferFirst`, `TuneRepository.candidates(query, preferIds)`). The match sheet shows a capped ranked preview for clarity; auto-tune still walks the full list. One connection only; no preview panes. After the first picture, the player can offer Favourites / Add to list ([events](events.md#sports-hub-polish-2026-12-13)).

## Save channel after Tune (2026-12-13, GridStreamr polish)

When auto-tune settles on a working channel, **Save channel** and **Add to list** flash beside **Next stream** for a few seconds (`TuneSave`): Save favourites the channel; Add to list opens the person's lists (Premium) or creates "Saved from Tune". No second stream — only a bookmark for the next time that fixture is on.

## Not done (yet)

- Checking channels' health in the background. It would open connections while the person is watching something else. A scan started by hand does it instead ([channel scan](channel-scan.md)), and auto-tune skips the channels it hides.
- Matching the guide's language attribute. The real guide rarely sets it, so the country tag is the better signal.
