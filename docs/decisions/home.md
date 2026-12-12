# For you

The first thing Home shows (2026-12-12). For you is a quiet dashboard — a hero and personal shelves — so opening Tuned offers something to watch without picking Live TV, Movies or Shows first. Those three stay one tap away on the same bar or rail. Nothing on For you previews a stream. The one-connection rule is unchanged.

**Where it sits.** For you is tab 0, then Live TV, Movies and Shows. The phone bar is For you, Live TV, Movies, Shows and Settings. Downloads left that bar so it stays at five: it stays on the tablet rail, and For you has its own way in. A TV has no Downloads. Search on For you opens Search everything; For you has no category chips.

**What opens.** Settings › Channels and lists › Open on defaults to For you. Live TV, Movies, Shows and Where I left off are still there. A last tab saved before For you existed (when 0 was Live TV) is read one step higher until the next save, so Where I left off still lands on the tab it was.

**What it shows, from the device first.** Continue watching, live events today, favourite channels, favourite movies and favourite shows, then popular movies and shows (the highest TMDB ratings already on the device). Each shelf keeps twenty. View all opens Live TV, Movies, Shows or Live events. The hero takes turns through what's being watched, favourites and what's popular (`core/HeroPicks`), prefers a wide picture, and advances about every six seconds until a finger or the remote moves it. More info opens the film or the show. After the first screen has settled (`QuietStart`), a signed-in Trakt watchlist and TMDB's trending list are matched into the playlist by cleaned title and year (`core/TitleMatch`) and shown only when the playlist has that title. Cache and Room paint first. A build without a TMDB key, or a person who isn't signed in to Trakt, simply leaves those shelves out.

**On a TV.** The same screen, inside the overscan margin. The remote starts on More info. Left and right move the hero. The accent ring shows on the hero and on each card.

**Not on Samsung or Vega yet.** For you is Android first (the phone, Android TV and the Fire OS build, which is the same app). Samsung and Vega still open on Live TV, Movies and Shows ([tv-parity](tv-parity.md)).
