---
version: 1
slug: "m-tunedplayer-app-ui-browse-homescreen-kt-d5a58d1a"
primary_target: "app/src/main/kotlin/com/tunedplayer/app/ui/browse/HomeScreen.kt"
related_targets:
  [
    "app/src/main/kotlin/com/tunedplayer/app/ui/browse/ForYouHome.kt",
    "app/src/main/kotlin/com/tunedplayer/app/ui/browse/HeroCarousel.kt",
    "app/src/main/kotlin/com/tunedplayer/app/ui/browse/HomeLayout.kt",
  ]
---

# For you Home

## Scope

Visitor mode: Operate. Android phone + Android TV Home. Adds a quiet "For you" dashboard as the first browse destination; Live TV, Movies and Shows stay one tap away on the same bar/rail.

## Audience / job

Someone on the couch (TV remote) or phone who just opened Tuned: see what to watch next without picking a catalogue tab first.

## Action

Browse personal rows (continue, events, favourites, Trakt watchlist) and optional TMDB trending matched to the playlist; open play/details; jump to Live/Movies/Shows.

## Constraints

Tuned brand (violet/teal, Material 3) stays. Cache-first first paint from Room. No stream previews. One stream rule unchanged. Canadian English. 11 translations for new strings. TV: overscan, focus rings, start focus on hero CTA. Phone bottom bar stays ≤5 destinations: For you, Live, Movies, Shows, Settings; Downloads stays on tablet rail and reachable from For you.

## Direction contract

THESIS: A cinematic personal Home that leads with the picture and what to watch next — not another catalogue grid — while Live/Movies/Shows remain one tap away.
OWN-WORLD: Living-room ink, Tuned violet/teal accents, soft cards (20dp), pill CTAs; hero is full-bleed backdrop with title/meta/More info and dot pager; rows are quiet horizontal shelves with "view all" where a full tab exists.
STORY: Open app → recognize something to resume or discover → one OK/tap starts or opens details; catalogue tabs untouched for deep browse.
FIRST VIEWPORT: Hero carousel (~55–65% phone / large TV pane) with badge, title, meta, short overview, More info + next; dots; first shelf (Continue watching or Favourite channels) peeking below. Signature interaction: auto-advancing hero with user swipe/D-pad and pause-on-interact.
FORM: UHF-inspired personal Home shelf stack inside Tuned's established world; seed key n/a (precise brief, code-led).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
