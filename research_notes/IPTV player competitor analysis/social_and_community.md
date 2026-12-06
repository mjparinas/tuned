# Social media, community and web presence of IPTV player apps (observed 2026-12-05)

Method notes for the report writer (apply to every section):

- Every count below was read on **2026-12-05** unless a different date is given. Similarweb figures are its **October 2026** estimates.
- Subreddit counts come from the Arctic Shift Reddit archive API (reddit.com itself blocked automated reads). The API link is the source; the subreddit link is given beside it.
- Telegram counts come from the public `t.me/<name>` preview page. Discord counts come from Discord's public invite endpoint (`discord.com/api/v9/invites/<code>?with_counts=true`). YouTube counts were read from the channel page HTML. X counts come from the FxTwitter mirror API, whose "not found"/"suspended" answers proved unreliable (it said `@getchannels` and `@videolan` don't exist although both are linked from the official sites), so **every negative X result is marked unverified**.
- "None linked" means the official website's HTML has no link to that platform. "None found" means none linked and my handle guesses also found nothing. Neither proves absence.
- **Facebook, Instagram, TikTok and Threads follower counts could not be read at all** (login walls). Handles are listed where the official site links them; counts are a gap.
- "Official" means linked from the app's own website or self-described as official by the developer. Anything else is labelled de facto, fan, or unverified.

## 1. Which platforms does each app use officially, with handles and counts?

### Takeaway

Most dedicated IPTV players run almost no owned social media: the typical footprint is a website plus one community (a subreddit, a Telegram chat, or a Discord server), and only the big general media apps (Plex, Kodi, Jellyfin, VLC) run a full set of channels. TiviMate has the largest player-specific community by far (r/TiviMate, 120.5K) while linking no social channel at all from tivimate.com.

### Cited Findings

**Reddit (member counts, 2026-12-05)**

| App                  | Subreddit                                                          | Members                                                | Status                                                             | Source                                                                                                                             |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| TiviMate             | [r/TiviMate](https://www.reddit.com/r/TiviMate/)                   | 120,514 (27,167 posts, 303,462 comments since 2018-12) | De facto; description links tivimate.com; not linked from the site | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=TiviMate)                                             |
| UHF                  | [r/uhf_app](https://www.reddit.com/r/uhf_app/)                     | 10,342 (created 2024-06)                               | Self-described "non-official … not monitored"                      | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=UHF_App)                                              |
| UHF                  | [r/uhfapp](https://www.reddit.com/r/uhfapp/)                       | 2,008 (created 2025-09)                                | Self-described "fan-made"                                          | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=UHFApp)                                               |
| iMPlayer             | [r/iMPlayer](https://www.reddit.com/r/iMPlayer/)                   | 10,187 (3,046 posts)                                   | Official status unverified                                         | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=iMPlayer)                                             |
| Sparkle TV           | [r/SparklePlayer](https://www.reddit.com/r/SparklePlayer/)         | 7,527 (3,835 posts, 30,556 comments)                   | **Official**: "Official Sparkle TV Player community page by HKAB"  | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=SparklePlayer)                                        |
| Chillio              | [r/Chillio](https://www.reddit.com/r/Chillio/)                     | 3,278 (created 2024-10)                                | "Subreddit dedicated to Chillio"; official status unverified       | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=Chillio)                                              |
| OTT Navigator        | [r/OttNavigator](https://www.reddit.com/r/OttNavigator/)           | 2,232 (restricted posting)                             | Unverified                                                         | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=OTTNavigator)                                         |
| Televizo             | [r/Televizo](https://www.reddit.com/r/Televizo/)                   | 1,760                                                  | Unverified                                                         | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=Televizo)                                             |
| IPTVnator            | [r/iptvnator](https://www.reddit.com/r/iptvnator/)                 | 563                                                    | Unverified                                                         | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=iptvnator)                                            |
| XCIPTV               | [r/XCIPTV](https://www.reddit.com/r/XCIPTV/)                       | 400 (17 posts, restricted)                             | Effectively dead                                                   | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=XCIPTV)                                               |
| Opus IPTV            | [r/OpusIPTVPlayer](https://www.reddit.com/r/OpusIPTVPlayer/)       | 55 (created 2026-08)                                   | **Official**, linked from the site                                 | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=OpusIPTVPlayer), [site](https://opusmediaplayer.com/) |
| iPlayTV              | [r/iPlayTV](https://www.reddit.com/r/iPlayTV/)                     | 49 (restricted)                                        | Dead                                                               | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=iPlayTV)                                              |
| Channels DVR         | [r/getchannels](https://www.reddit.com/r/getchannels/)             | 6,759                                                  | **Official**, linked from getchannels.com                          | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=getchannels), [site](https://getchannels.com/)        |
| Kodi                 | [r/kodi](https://www.reddit.com/r/kodi/)                           | 158,198                                                | De facto                                                           | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=kodi)                                                 |
| Kodi (add-ons)       | [r/Addons4Kodi](https://www.reddit.com/r/Addons4Kodi/)             | 231,412                                                | Third-party add-on community                                       | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=Addons4Kodi)                                          |
| Plex                 | [r/PleX](https://www.reddit.com/r/PleX/)                           | 418,936                                                | De facto                                                           | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=PleX)                                                 |
| Jellyfin             | [r/jellyfin](https://www.reddit.com/r/jellyfin/)                   | 140,673                                                | "The Reddit space for the Jellyfin Project"                        | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=jellyfin)                                             |
| Jellyfin (ecosystem) | [r/JellyfinCommunity](https://www.reddit.com/r/JellyfinCommunity/) | 29,399                                                 | Third-party ecosystem                                              | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=JellyfinCommunity)                                    |
| VLC                  | [r/VLC](https://www.reddit.com/r/VLC/)                             | 33,206                                                 | Self-described unofficial                                          | [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=VLC)                                                  |

- No subreddit was found in the archive for IPTV Smarters (`IPTVSmarters`, `IPTVSmartersPro`), IBO Player, Smart IPTV, Purple Player, Snappier IPTV, Flex IPTV, Net IPTV, Duplex, Perfect Player, SS IPTV, Hot IPTV, IPTVX or TubPlayer. A prefix search for "smarters" returned only tiny lookalike subreddits (largest `smartersottplayer`, 41 members; a dozen others with 1–6 members), which look like seller or impersonator pages — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit_prefix=smarters&limit=25&sort=desc)

**Telegram (2026-12-05)**

| App             | Channel / group                                      | Size                      | Status                                                                                 | Source                                                                               |
| --------------- | ---------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| OTT Navigator   | @ottnav "OTT Navigator Changelog"                    | 7,065 subscribers         | Official (cross-links the FAQ site faq.ott-nav.com)                                    | [t.me/ottnav](https://t.me/ottnav)                                                   |
| OTT Navigator   | @ottnavigator chat                                   | 5,476 members, 506 online | Official chat; points to @ottnav_global for English                                    | [t.me/ottnavigator](https://t.me/ottnavigator)                                       |
| TiviMate        | @tivimate channel (Russian description "IPTV плеер") | 17,163 subscribers        | Official status **unverified** (not linked from tivimate.com)                          | [t.me/tivimate](https://t.me/tivimate)                                               |
| TiviMate        | @tivimate_en "TiviMate Chat English"                 | 5,311 members, 279 online | Self-described "Unofficial chat"; lists German, Turkish, Spanish, Russian sister chats | [t.me/tivimate_en](https://t.me/tivimate_en)                                         |
| IPTVnator       | @iptvnator                                           | 8,362 subscribers         | **Official**, linked from the project site                                             | [t.me/iptvnator](https://t.me/iptvnator), [site](https://4gray.github.io/iptvnator/) |
| Purple          | @purplesmarttv                                       | 6 subscribers             | Official (linked from site) but empty                                                  | [t.me/purplesmarttv](https://t.me/purplesmarttv)                                     |
| Sparkle TV      | @sparkle_tv                                          | 73 members                | Unverified, no description                                                             | [t.me/sparkle_tv](https://t.me/sparkle_tv)                                           |
| XCIPTV / OTTRUN | @OTTRUN                                              | 85 members                | Unverified                                                                             | [t.me/OTTRUN](https://t.me/OTTRUN)                                                   |

- Impersonation/seller accounts on Telegram: @iboplayerpro (1,621 subscribers) describes itself as "IBO PLAYER PRO + IPTV SUBSCRIPTION", i.e. a subscription seller using the player's name — [t.me/iboplayerpro](https://t.me/iboplayerpro). @duplexplay is "DuplexPlay_Tuga … PEDE O TEU TESTE DE IPTV" (166 members), a reseller — [t.me/duplexplay](https://t.me/duplexplay). @hotiptv is "Vendo lista iptv" (62 subscribers), a seller — [t.me/hotiptv](https://t.me/hotiptv). @televizo_iptv is an unrelated playlist channel "Telezavr ТВ" (1,076 members) — [t.me/televizo_iptv](https://t.me/televizo_iptv). @iptvsmarters and @xciptv show display names spelled with a lowercase L in place of the capital I ("lPTV Smarters", "lPTV"), a lookalike trick — [t.me/iptvsmarters](https://t.me/iptvsmarters), [t.me/xciptv](https://t.me/xciptv).
- No Telegram presence found by handle guess for UHF, iMPlayer, Chillio, Snappier, Jellyfin (the @jellyfin name is a private user), Kodi or VLC (@videolan is an unrelated 27-subscriber channel) — [t.me/videolan](https://t.me/videolan)

**Discord (2026-12-05)**

| App          | Server                   | Members (online)                  | Status                                         | Source                                                                                                              |
| ------------ | ------------------------ | --------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Jellyfin     | "Jellyfin"               | 17,318 (4,980)                    | **Official**, linked from jellyfin.org/contact | [invite API](https://discord.com/api/v9/invites/zHBxVSXdBV?with_counts=true), [site](https://jellyfin.org/contact/) |
| Plex         | "/r/Plex"                | 16,695 (3,784)                    | Community (subreddit's) server, not Plex Inc.  | [invite API](https://discord.com/api/v9/invites/plex?with_counts=true)                                              |
| iPlayTV      | "iPlayTV App"            | 3,630 (123)                       | **Official**, linked from iplaytv.app          | [invite API](https://discord.com/api/v9/invites/7bDwhzsp5C?with_counts=true), [site](https://iplaytv.app/)          |
| TubPlayer    | "TubPlayer"              | 1,214 (89)                        | **Official**, linked from tubplayer.com        | [invite API](https://discord.com/api/v9/invites/renbSTDGhf?with_counts=true), [site](https://tubplayer.com/)        |
| Channels DVR | "Channels"               | 442 (71)                          | **Official**, linked from getchannels.com      | [invite API](https://discord.com/api/v9/invites/EjSPhubCvS?with_counts=true), [site](https://getchannels.com/)      |
| Purple       | discord.gg/purplesmarttv | Invite is dead ("Unknown Invite") | Linked from the official site but broken       | [invite API](https://discord.com/api/v9/invites/purplesmarttv?with_counts=true), [site](https://purplesmarttv.com/) |

- Snappier IPTV's App Store listing says support is through Discord and that the server address is shown inside the app's Settings; no public invite was found — [App Store](https://apps.apple.com/gb/app/snappier-iptv/id1579702567)
- Similarweb lists Discord among the social sources sending traffic to implayer.tv (with Reddit) and to siptv.app, which suggests Discord communities link to those sites; no invite could be found for either — [Similarweb implayer.tv](https://www.similarweb.com/website/implayer.tv/), [Similarweb siptv.app](https://www.similarweb.com/website/siptv.app/)
- A French App Store reviewer says UHF's developer runs an active Discord group; the official site's support page lists only `support@uhfapp.com` and no Discord link, so the server is unverified — [search summary of App Store listings](https://apps.apple.com/fr/app/id6443751726), [getuhf.com/support](https://getuhf.com/support)

**YouTube (2026-12-05)**

| App             | Channel              | Subscribers / videos | Status                                                                         | Source                                                               |
| --------------- | -------------------- | -------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Plex            | Plex                 | 56.7K / 798 videos   | Official (linked from plex.tv)                                                 | [youtube.com/user/plextvapp](https://www.youtube.com/user/plextvapp) |
| IBO Player Pro  | Ibo Player Pro       | 11.2K / 33 videos    | Official for iboplayer.pro (a different product from iboplayer.com, see below) | [youtube.com/@IboPlayerPro](https://www.youtube.com/@IboPlayerPro)   |
| GSE Smart IPTV  | GSETECH UK           | 9.59K / 6 videos     | Official (linked from gsesmartiptv.com)                                        | [channel](https://www.youtube.com/channel/UCfeh4RXt17gjRVhg5k2-yVw)  |
| XCIPTV / OTTRUN | OTTRUN IPTV Platform | 1.57K / 2 videos     | Official (linked from ottrun.com)                                              | [channel](https://www.youtube.com/channel/UCBSSEPT-zhxSU90k_9QHTiA)  |
| Channels DVR    | Channels             | 1.11K / 21 videos    | Official                                                                       | [youtube.com/@getchannels](https://www.youtube.com/@getchannels)     |
| VLC             | "videolan"           | 614 / 95 videos      | Handle guessed; official status unverified                                     | [youtube.com/@videolan](https://www.youtube.com/@videolan)           |
| IPTV Smarters   | "IPTV Smarters"      | 98 / 4 videos        | Handle guessed; unverified, possibly an impersonator                           | [youtube.com/@iptvsmarters](https://www.youtube.com/@iptvsmarters)   |
| Purple          | "Purple Smart TV"    | 51 / 26 videos       | Handle guessed; not linked from site; unverified                               | [youtube.com/@purplesmarttv](https://www.youtube.com/@purplesmarttv) |

- No YouTube channel is linked from the official sites of TiviMate, UHF, Chillio, Televizo, Opus, TubPlayer, iPlayTV, Hot Player, Net IPTV, SS IPTV or Smart IPTV — [tivimate.com](https://tivimate.com/), [getuhf.com](https://getuhf.com/), [chillio.app](https://chillio.app/), [televizo.net](https://televizo.net/), [opusmediaplayer.com](https://opusmediaplayer.com/), [tubplayer.com](https://tubplayer.com/), [iplaytv.app](https://iplaytv.app/), [hotplayer.app](https://hotplayer.app/), [netiptv.eu](https://netiptv.eu/), [ss-iptv.com](https://ss-iptv.com/en/), [siptv.app](https://siptv.app/news/)

**X / Twitter (2026-12-05, via FxTwitter)**

| App      | Handle           | Followers                          | Source                                                           |
| -------- | ---------------- | ---------------------------------- | ---------------------------------------------------------------- |
| Kodi     | @KodiTV          | 142,080 (5,379 posts, joined 2008) | [api.fxtwitter.com/KodiTV](https://api.fxtwitter.com/KodiTV)     |
| Plex     | @plex (verified) | 80,089 (39,500 posts)              | [api.fxtwitter.com/plex](https://api.fxtwitter.com/plex)         |
| Jellyfin | @jellyfin        | 10,652 (1,337 posts)               | [api.fxtwitter.com/jellyfin](https://api.fxtwitter.com/jellyfin) |

- Handles linked from official sites whose counts could not be read: @getchannels ([getchannels.com](https://getchannels.com/)), @videolan ([videolan.org](https://www.videolan.org/)), @IboPlayerPro ([iboplayer.pro](https://iboplayer.pro/)), @GSETECHNOLOGY ([gsesmartiptv.com](https://gsesmartiptv.com/)), @Ottrun1 ([ottrun.com](https://ottrun.com/)).
- FxTwitter reported @GSETECHNOLOGY, @Ottrun1, @iptvsmarters, @whmcssmarters and @TROYPOINT as "suspended" and @IboPlayerPro as "not found". These are **unverified** because the same tool wrongly reported @getchannels and @videolan as not found — [api.fxtwitter.com/GSETECHNOLOGY](https://api.fxtwitter.com/GSETECHNOLOGY), [api.fxtwitter.com/iptvsmarters](https://api.fxtwitter.com/iptvsmarters)
- The handles @tivimate and @televizo belong to unrelated private individuals (5 and 0 followers), so neither app owns its name on X — [api.fxtwitter.com/tivimate](https://api.fxtwitter.com/tivimate), [api.fxtwitter.com/televizo](https://api.fxtwitter.com/televizo)
- No X link on the official sites of TiviMate, UHF, Chillio, Televizo, Opus, TubPlayer, iPlayTV, Hot Player, Purple, Net IPTV, SS IPTV, Smart IPTV — same site links as the YouTube bullet above.

**Bluesky, Mastodon, Matrix, GitHub (2026-12-05)**

- Plex on Bluesky: 1,708 followers, 135 posts — [bsky API](https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=plex.tv)
- Jellyfin on Bluesky: 1,308 followers, 64 posts — [bsky API](https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=jellyfin.org)
- VideoLAN on Bluesky (`videolan.org` handle, so domain-verified): 34 followers, 4 posts — [bsky API](https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=videolan.org)
- No Bluesky profile exists at `kodi.tv` or `getchannels.com` — [bsky API](https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=kodi.tv)
- IPTVnator's site links its developer's personal Bluesky (`4gray.bsky.social`), not a project account — [site](https://4gray.github.io/iptvnator/)
- Jellyfin links a Mastodon account (`@jellyfin@mastodon.online`) and a set of Matrix rooms (announce, troubleshooting, dev, off-topic and others) from its contact page; follower count could not be read — [jellyfin.org/contact](https://jellyfin.org/contact/)
- GitHub stars: IPTVnator 7,940 (1,110 forks, pushed 2026-12-05); Jellyfin server 60,087; Kodi (xbmc/xbmc) 21,589 — [IPTVnator](https://api.github.com/repos/4gray/iptvnator), [Jellyfin](https://api.github.com/repos/jellyfin/jellyfin), [Kodi](https://api.github.com/repos/xbmc/xbmc)

**Per-app summary of official channels (from each official site's links)**

| App                                | Official site                                                                                                                                              | Channels linked from the site                                                                                | Not linked from the site                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| IPTV Smarters Pro (WHMCS Smarters) | iptvsmarters.com, whmcssmarters.com (both blocked automated reads; unverified)                                                                             | Could not read                                                                                               | All platforms unverified                                                        |
| TiviMate                           | [tivimate.com](https://tivimate.com/)                                                                                                                      | Only `support@tivimate.com`                                                                                  | X, Reddit, Telegram, Discord, YouTube, Facebook, Instagram, TikTok, blog, forum |
| UHF                                | [getuhf.com](https://getuhf.com/) (uhfapp.com redirects here)                                                                                              | Blog at /blog; `support@uhfapp.com`                                                                          | Every social platform                                                           |
| Sparkle TV                         | [sites.google.com/view/sparkletv](https://sites.google.com/view/sparkletv) (per TROYPOINT)                                                                 | Official subreddit r/SparklePlayer                                                                           | Others not checked on that page                                                 |
| iMPlayer                           | implayer.tv (blocked automated reads)                                                                                                                      | Could not read                                                                                               | Unverified                                                                      |
| OTT Navigator                      | [faq.ott-nav.com](https://faq.ott-nav.com/) (FAQ and changelog)                                                                                            | Telegram @ottnav, @ottnavigator, @ottnav_global                                                              | Others none found                                                               |
| Televizo                           | [televizo.net](https://televizo.net/)                                                                                                                      | Patreon (patreon.com/televizo)                                                                               | Every social platform                                                           |
| XCIPTV                             | [ottrun.com](https://ottrun.com/) (xciptv.com blocked)                                                                                                     | X @Ottrun1, YouTube "OTTRUN IPTV Platform"                                                                   | Reddit, Telegram, Discord                                                       |
| iPlayTV                            | [iplaytv.app](https://iplaytv.app/)                                                                                                                        | Discord only                                                                                                 | Everything else                                                                 |
| IPTVX                              | Unverified. `iptvx.one` is an unrelated Russian IPTV forum and EPG site, not the Apple app — [iptvx.one](https://iptvx.one/)                               | —                                                                                                            | All unverified                                                                  |
| GSE Smart IPTV                     | [gsesmartiptv.com](https://gsesmartiptv.com/)                                                                                                              | X @GSETECHNOLOGY, YouTube "GSETECH UK", a bare facebook.com link, `david@gsesmartiptv.com`                   | Reddit, Telegram, Discord                                                       |
| Chillio                            | [chillio.app](https://chillio.app/)                                                                                                                        | Blog with RSS (chillio.app/blog/rss.xml)                                                                     | Social links not present in the static HTML (page is script-rendered)           |
| Snappier IPTV                      | No product site found (privacy policy only, on snappy-code.co.uk) — [App Store](https://apps.apple.com/gb/app/snappier-iptv/id1579702567)                  | Discord (invite only inside the app)                                                                         | Everything else none found                                                      |
| Flex IPTV                          | Unverified. `flexiptv.io` is titled "FlexIPTV - Premium IPTV Service", a subscription seller, not the player — [flexiptv.io](https://www.flexiptv.io/home) | —                                                                                                            | All unverified                                                                  |
| Opus IPTV                          | [opusmediaplayer.com](https://opusmediaplayer.com/) (opusiptv.com redirects)                                                                               | Reddit r/OpusIPTVPlayer, `info@opusiptv.com`                                                                 | Everything else                                                                 |
| IBO Player                         | [iboplayer.com](https://iboplayer.com/)                                                                                                                    | None in its HTML                                                                                             | Everything                                                                      |
| IBO Player Pro (separate product)  | [iboplayer.pro](https://iboplayer.pro/)                                                                                                                    | X @IboPlayerPro, Facebook IboPlayerProOfficial, Instagram @iboplayerpromain, YouTube @IboPlayerPro           | Reddit, Telegram, Discord                                                       |
| Smart IPTV (SIPTV)                 | [siptv.app](https://siptv.app/news/) (siptv.eu redirects)                                                                                                  | News page on the site                                                                                        | Every social platform                                                           |
| SS IPTV                            | [ss-iptv.com](https://ss-iptv.com/en/)                                                                                                                     | Own forum (forum.ss-iptv.com)                                                                                | Every social platform                                                           |
| Duplex IPTV                        | duplexplay.com returned "Not Found" on the home page — [duplexplay.com](https://duplexplay.com/)                                                           | None                                                                                                         | Everything                                                                      |
| Net IPTV                           | [netiptv.eu](https://netiptv.eu/)                                                                                                                          | A blog link                                                                                                  | Every social platform                                                           |
| Hot IPTV                           | [hotplayer.app](https://hotplayer.app/)                                                                                                                    | None                                                                                                         | Everything                                                                      |
| Purple Player                      | [purplesmarttv.com](https://purplesmarttv.com/)                                                                                                            | Discord (dead invite), Instagram @purplesmarttv, LinkedIn, Telegram @purplesmarttv (6 subscribers)           | X, Reddit, YouTube                                                              |
| Perfect Player                     | niklabs.com did not respond                                                                                                                                | Could not read                                                                                               | Unverified                                                                      |
| Kodi                               | kodi.tv (blocked automated reads)                                                                                                                          | X @KodiTV 142K; own forum (forum.kodi.tv, not read)                                                          | Bluesky none at kodi.tv                                                         |
| VLC                                | [videolan.org](https://www.videolan.org/)                                                                                                                  | X @videolan, Facebook vlc.media.player, forum.videolan.org, Bluesky                                          | Reddit is unofficial                                                            |
| Plex                               | [plex.tv](https://www.plex.tv/)                                                                                                                            | X @plex, Facebook plexapp, Instagram @plex.tv, TikTok @plex.tv, YouTube, Bluesky, LinkedIn, forums.plex.tv   | Telegram, Mastodon                                                              |
| Jellyfin                           | [jellyfin.org](https://jellyfin.org/contact/)                                                                                                              | Discord, Matrix, Mastodon, forum.jellyfin.org, X, Bluesky, blog                                              | Facebook, Instagram, TikTok                                                     |
| Channels DVR                       | [getchannels.com](https://getchannels.com/)                                                                                                                | X @getchannels, Instagram @getchannels, Reddit r/getchannels, Discord, YouTube @getchannels, community forum | Telegram, TikTok                                                                |
| IPTVnator                          | [4gray.github.io/iptvnator](https://4gray.github.io/iptvnator/)                                                                                            | Telegram @iptvnator, GitHub                                                                                  | X, Discord, YouTube                                                             |
| TubPlayer                          | [tubplayer.com](https://tubplayer.com/), titled "TubPlayer - Free IPTV Player for Android TV"                                                              | Discord only                                                                                                 | Everything else                                                                 |

### Inferences

- TubPlayer can be identified as an IPTV player: its own site calls it a free IPTV player for Android TV and it runs a 1,214-member Discord.
- "IBO Player" (iboplayer.com) and "Ibo Player Pro" (iboplayer.pro) appear to be different products with different sites; only the Pro one runs social accounts. Treat them separately.
- TiviMate's Telegram channel is probably the developer's (the unofficial English chat names it as "Channel"), but the site doesn't link it, so it stays unverified.
- Name collisions and lookalikes are the norm: three of the 30 apps' obvious domains or handles lead to sellers or unrelated sites (flexiptv.io, iptvx.one, several Telegram names).

### Gaps

- Facebook, Instagram, TikTok and Threads follower counts for every app: login walls blocked all reads.
- IPTV Smarters, iMPlayer, XCIPTV (xciptv.com), Kodi and Perfect Player official sites blocked or failed automated reads, so their footer links were not seen.
- X follower counts for @getchannels, @videolan, @IboPlayerPro, @GSETECHNOLOGY, @Ottrun1.
- Email newsletters: none was seen on any player's site, but sign-up forms rendered by script would not show in the HTML read. Unverified.
- Mastodon follower counts (API calls returned nothing readable).
- Most-viewed video per YouTube channel was not collected.
- Discord invites for UHF, iMPlayer, Sparkle TV, Snappier, Chillio, Smart IPTV were not found.

## 2. How active is each channel?

### Takeaway

Activity was measured only through lifetime post and comment totals for subreddits and online-now counts for Discord and Telegram; r/TiviMate is the only player community with volume comparable to the general media apps. Last-post dates and per-post engagement were not collected.

### Cited Findings

- r/TiviMate: 27,167 posts and 303,462 comments since December 2018, roughly 11 comments per post — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=TiviMate)
- r/SparklePlayer: 3,835 posts and 30,556 comments since February 2022 with 7,527 members, about 8 comments per post — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=SparklePlayer)
- r/uhf_app: 2,300 posts and 17,487 comments since June 2024 — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=UHF_App)
- r/iMPlayer: 3,046 posts and 12,569 comments since September 2019 — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=iMPlayer)
- r/Chillio: 584 posts and 3,004 comments since October 2024 — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=Chillio)
- r/OpusIPTVPlayer: 18 posts and 18 comments since August 2026 — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=OpusIPTVPlayer)
- Discord online share at the time of reading: Jellyfin 4,980 of 17,318; TubPlayer 89 of 1,214; iPlayTV 123 of 3,630; Channels 71 of 442 — [Jellyfin](https://discord.com/api/v9/invites/zHBxVSXdBV?with_counts=true), [TubPlayer](https://discord.com/api/v9/invites/renbSTDGhf?with_counts=true), [iPlayTV](https://discord.com/api/v9/invites/7bDwhzsp5C?with_counts=true), [Channels](https://discord.com/api/v9/invites/EjSPhubCvS?with_counts=true)
- Telegram online at the time of reading: OTT Navigator chat 506 of 5,476; TiviMate English chat 279 of 5,311 — [t.me/ottnavigator](https://t.me/ottnavigator), [t.me/tivimate_en](https://t.me/tivimate_en)
- Low-output official YouTube channels: GSETECH UK has 6 videos, OTTRUN 2, Channels 21, Ibo Player Pro 33 — [GSE](https://www.youtube.com/channel/UCfeh4RXt17gjRVhg5k2-yVw), [OTTRUN](https://www.youtube.com/channel/UCBSSEPT-zhxSU90k_9QHTiA), [Channels](https://www.youtube.com/@getchannels), [Ibo Player Pro](https://www.youtube.com/@IboPlayerPro)
- IPTVnator's repository was pushed to on 2026-12-05, so the project is actively developed — [GitHub API](https://api.github.com/repos/4gray/iptvnator)
- UHF publishes a blog (posts on its VPN integration, macOS appearance, and installing UHF Server on a NAS) — [getuhf.com/blog](https://getuhf.com/blog)

### Inferences

- Player vendors treat YouTube as a place to park a few setup videos, not as a channel: no IPTV player's own channel exceeds about 11K subscribers.
- Since launch, r/uhf_app has averaged about 77 posts a month and r/Chillio about 22, against roughly 280 a month for r/TiviMate over eight years (my arithmetic from the lifetime totals above; recent monthly rates were not measured).

### Gaps

- Posting frequency, last-post date and typical engagement per channel were not collected for any platform.
- Subreddit Stats and Social Blade were not consulted.

## 3. Where does the community actually live, and what is support like?

### Takeaway

Each player has one home: Reddit for TiviMate, Sparkle TV, iMPlayer, UHF and Chillio; Telegram for OTT Navigator and IPTVnator; Discord for iPlayTV, TubPlayer and Snappier; the vendor's own forum for SS IPTV, VLC, Plex, Kodi and Jellyfin. Provider-distributed players (IBO, Smart IPTV, Hot, Net IPTV, Duplex) have no community at all.

### Cited Findings

- Sparkle TV's subreddit is run by the developer ("Official … by HKAB"), and TROYPOINT's September 2026 guide points readers to it and to a Google Sites page as the official site — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=SparklePlayer), [TROYPOINT](https://troypoint.com/sparkle-tv-iptv-player/)
- UHF's larger subreddit states it is non-official and not monitored; the official support route is email — [API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=UHF_App), [getuhf.com/support](https://getuhf.com/support)
- OTT Navigator runs support through Telegram chats plus a FAQ and changelog site — [t.me/ottnavigator](https://t.me/ottnavigator), [faq.ott-nav.com](https://faq.ott-nav.com/)
- TiviMate's site offers only a support email; the English Telegram chat is explicitly unofficial — [tivimate.com](https://tivimate.com/), [t.me/tivimate_en](https://t.me/tivimate_en)
- Snappier's support is a Discord server whose address is only shown in the app — [App Store](https://apps.apple.com/gb/app/snappier-iptv/id1579702567)
- Jellyfin's contact page lists a forum, Discord, a dozen Matrix rooms and Mastodon — [jellyfin.org/contact](https://jellyfin.org/contact/)
- SS IPTV, VLC and Plex link their own forums from their sites — [ss-iptv.com](https://ss-iptv.com/en/), [videolan.org](https://www.videolan.org/), [plex.tv](https://www.plex.tv/)
- Televizo's only outbound community link is a Patreon page; its site traffic is half Russian — [televizo.net](https://televizo.net/), [Similarweb](https://www.similarweb.com/website/televizo.net/)

### Inferences

- A developer who answers in a subreddit they own (Sparkle TV's model) is unusual in this niche and is a cheap way to stand out; TiviMate and UHF both leave their largest communities unmoderated by the developer.
- Players sold through providers have no community because the provider, not the app, handles the user's questions.

### Gaps

- Quality and speed of support in each community (developer reply rates, tone) were not assessed; no threads were read.
- iMPlayer's and Chillio's subreddits could not be confirmed as developer-run.

## 4. Website traffic

### Takeaway

Among dedicated IPTV players, the provider-distributed apps get the most site traffic, mostly direct visits from Brazil, Morocco and Germany (IBO Player 1.8M, Hot Player 768K, SS IPTV 291K, Smart IPTV 282K a month), because users must visit the site to activate a TV. Consumer-chosen players get far less, mostly from search and from the US and Canada (TiviMate 394K, iMPlayer 112K, Chillio 36K, UHF 30K).

### Cited Findings

Similarweb estimates, October 2026, read 2026-12-05. Only the top traffic channel's share is shown on the free page.

| Domain            | Monthly visits | Global rank | Top countries                                  | Top source           | Social sources named      | Source                                                        |
| ----------------- | -------------- | ----------- | ---------------------------------------------- | -------------------- | ------------------------- | ------------------------------------------------------------- |
| plex.tv           | 34.4M          | 1,254       | US 43.1%, CA 7.7%, UK 5.8%                     | Direct 55.8%         | YouTube, Reddit, Facebook | [link](https://www.similarweb.com/website/plex.tv/)           |
| videolan.org      | 4.7M           | 12,878      | US 14.8%, IN 12.0%, RU 4.1%                    | Organic search 76.5% | YouTube, Reddit, Facebook | [link](https://www.similarweb.com/website/videolan.org/)      |
| iboplayer.com     | 1.8M           | 21,790      | BR 27.0%, MA 17.8%, DE 10.6%, US 7.6%, FR 6.6% | Direct 63.2%         | WhatsApp, YouTube         | [link](https://www.similarweb.com/website/iboplayer.com/)     |
| jellyfin.org      | 1.6M           | 32,069      | US 33.7%, CN 6.1%, DE 5.7%                     | Organic search 56.4% | Reddit, YouTube, Facebook | [link](https://www.similarweb.com/website/jellyfin.org/)      |
| kodi.tv           | 1.1M           | 49,836      | US 21.1%, CN 8.5%, DE 7.9%                     | Organic search 61.2% | Reddit, YouTube, Facebook | [link](https://www.similarweb.com/website/kodi.tv/)           |
| hotplayer.app     | 768.4K         | 59,605      | MA 34.6%, FR 7.6%, ES 7.0%, US 5.4%            | Direct 58.2%         | YouTube, WhatsApp         | [link](https://www.similarweb.com/website/hotplayer.app/)     |
| tivimate.com      | 394.4K         | 116,719     | US 36.7%, CA 14.7%, DE 8.1%, UK 4.7%, FR 3.8%  | Organic search 68.2% | YouTube, Reddit           | [link](https://www.similarweb.com/website/tivimate.com/)      |
| ss-iptv.com       | 290.9K         | 153,461     | BR 25.1%, TR 22.2%, RU 11.4%                   | Direct 56.8%         | Reddit                    | [link](https://www.similarweb.com/website/ss-iptv.com/)       |
| siptv.app         | 282.2K         | 162,384     | DE 43.7%, US 12.0%, AT 9.5%                    | Direct 68.8%         | Discord, YouTube, Reddit  | [link](https://www.similarweb.com/website/siptv.app/)         |
| getchannels.com   | 139.8K         | 250,078     | US 58.2%, CA 6.0%                              | Direct 54.7%         | Reddit, Facebook          | [link](https://www.similarweb.com/website/getchannels.com/)   |
| iptvsmarters.com  | 123.3K         | not shown   | BR 22.2%, US 21.0%, FR 13.9%, SA 8.5%, CA 6.5% | Direct 57.8%         | Reddit, WhatsApp, YouTube | [link](https://www.similarweb.com/website/iptvsmarters.com/)  |
| implayer.tv       | 112.4K         | 305,537     | US 34.6%, DE 23.2%, UK 15.6%, CA 9.6%          | Direct 52.0%         | Reddit, Discord           | [link](https://www.similarweb.com/website/implayer.tv/)       |
| whmcssmarters.com | 84.9K          | 334,461     | US 15.0%, UK 12.4%, DE 8.2%, BR 7.5%           | Organic search 49.2% | WhatsApp                  | [link](https://www.similarweb.com/website/whmcssmarters.com/) |
| chillio.app       | 36.1K          | 584,895     | US 34.9%, ES 18.5%, NL 9.6%, UK 9.5%           | Organic search 55.8% | Reddit                    | [link](https://www.similarweb.com/website/chillio.app/)       |
| getuhf.com        | 30.4K          | 899,113     | US 51.7%, DE 18.9%, CA 12.1%, UK 5.9%          | Organic search 75.4% | none shown                | [link](https://www.similarweb.com/website/getuhf.com/)        |
| netiptv.eu        | 25.8K          | 813,869     | no data                                        | Direct 61.7%         | none shown                | [link](https://www.similarweb.com/website/netiptv.eu/)        |
| televizo.net      | ~24K           | 1,145,316   | RU 50.9%, GE 18.5%, TR 12.6%, DE 12.5%         | Direct 40.6%         | Reddit                    | [link](https://www.similarweb.com/website/televizo.net/)      |
| duplexplay.com    | 12.1K          | 1,908,649   | BR 90.5%                                       | Direct 57.1%         | none shown                | [link](https://www.similarweb.com/website/duplexplay.com/)    |
| purplesmarttv.com | 8.2K           | 2,079,209   | BR 53%, US 29.2%, IN 15.0%                     | Direct 39.6%         | none shown                | [link](https://www.similarweb.com/website/purplesmarttv.com/) |

- Similarweb describes tivimate.com, jellyfin.org, videolan.org, getchannels.com, chillio.app, televizo.net and duplexplay.com as down month on month in October 2026, and plex.tv (+7.4%), ss-iptv.com (+9.1%) and purplesmarttv.com (+23.8%) as up — same links as the table.

### Inferences

- Direct-dominated traffic with WhatsApp as the top social source (IBO Player, Hot Player, Smarters) is the signature of reseller distribution: a seller messages the customer a link and the customer types in a device code.
- Search-dominated traffic (TiviMate 68%, UHF 75%, Chillio 56%) means those apps are found by people searching the app's name after hearing about it elsewhere, which fits Reddit and YouTube being their top social sources.
- For a Canada-first launch, TiviMate is the benchmark: Canada is 14.7% of its site traffic, the highest Canadian share in the set.

### Gaps

- Semrush and Ahrefs figures were not obtained (the Semrush overview page returned 404).
- No Similarweb data was pulled for xciptv.com, ottrun.com, gsesmartiptv.com, opusmediaplayer.com, tubplayer.com, iplaytv.app, iboplayer.pro, the Sparkle TV Google Sites page, faq.ott-nav.com, or the IPTVnator GitHub page.
- Full channel breakdowns (search vs. social vs. referral shares) sit behind Similarweb's paywall.
- App-store traffic is not visible in any of this; for store-distributed apps the website understates reach.

## 5. Earned media, influencers and provider-driven distribution

### Takeaway

TROYPOINT is the single most visible ranking of IPTV players (about 2M site visits a month) and puts TiviMate first; beyond it, discovery runs through large general YouTube tech channels, device subreddits, and above all through IPTV sellers telling customers which app to install. Search results for "best IPTV players" are now saturated with seller-written spam.

### Cited Findings

- TROYPOINT's "Best IPTV Players" list (dated 2026-09-25, marked last updated 2026-12-05) ranks: 1 TiviMate, 2 IPTV Smarters, 3 MYTVOnline3, 4 XCIPTV, 5 StreamVault, 6 Chillio, 7 TiviGlass, 8 Sparkle TV, 9 iMPlayer, 10 Waveo, 11 NexTV, 12 OwnTV, 13 Max IPTV Player, 14 Perfect Player, 15 Televizo, 16 Kodi, 17 IPTV Extreme Pro, 18 Smart IPTV — [TROYPOINT](https://troypoint.com/best-iptv-players/)
- The same article says IPTV Smarters was its number one pick for many years, calls XCIPTV the best free player for Fire TV and Android TV, and states its criteria: interface, popularity, M3U and Xtream support, external players, guide, favourites, recording, VOD, multi-screen — [TROYPOINT](https://troypoint.com/best-iptv-players/)
- TROYPOINT discloses affiliate links and repeatedly promotes a VPN on the page — [TROYPOINT](https://troypoint.com/best-iptv-players/)
- troypoint.com: about 2M visits in October 2026 (down 14.5% on the month), 52% US, 10% UK, 6.2% Canada, 53.3% from organic search; top social sources YouTube, Reddit, Facebook — [Similarweb](https://www.similarweb.com/website/troypoint.com/)
- aftvnews.com: 1.2M visits in October 2026, 59.3% direct; AFTVnews has 7,724 X followers and 6.19K YouTube subscribers — [Similarweb](https://www.similarweb.com/website/aftvnews.com/), [FxTwitter](https://api.fxtwitter.com/AFTVnews), [YouTube](https://www.youtube.com/@AFTVnews)
- YouTube audience sizes read 2026-12-05: TechDoctorUK 508K subscribers (964 videos); Doc Squiffy 160K (827 videos); The Streaming Advisor 10,000 (200 videos) — [TechDoctorUK](https://www.youtube.com/@TechDoctorUK), [Doc Squiffy](https://www.youtube.com/@DocSquiffy), [The Streaming Advisor](https://www.youtube.com/@TheStreamingAdvisor)
- TROYPOINT's YouTube channel shows 83 videos; its subscriber count was not readable — [YouTube](https://www.youtube.com/@TROYPOINT)
- Device subreddits where player recommendations circulate: r/cordcutters 611,840; r/appletv 602,229; r/ShieldAndroidTV 247,711; r/AndroidTV 202,480; r/fireTV 91,455 — [cordcutters](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=cordcutters), [appletv](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=appletv), [ShieldAndroidTV](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=ShieldAndroidTV), [AndroidTV](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=AndroidTV), [fireTV](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=fireTV)
- r/IPTV and r/IPTVReviews do not appear in the Reddit archive under those names; the largest "iptv"-prefixed subreddits it lists are IPTV_ZONENEW (23,927), IPTV_Help_Desk (21,245) and iptvPlayerStream (5,923), which by name look seller-run — [prefix search](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit_prefix=iptv&limit=25&sort=desc)
- A web search for "best IPTV players 2026" returned almost only mass-produced posts on Indie Hackers, Gitea, SlideShare and a hijacked ESA document path, most naming IPTV Smarters Pro, TiviMate and GSE and pushing subscriptions — [example 1](https://www.indiehackers.com/post/best-iptv-player-apps-in-2026-iptv-smarters-pro-vs-tivimate-vs-gse-ed1721f32e), [example 2](https://gitea.com/iptv-smarters-pro-2027/best-iptv-apps), [example 3](https://www.cosmos.esa.int/documents/344502/344540/best-iptv-26.pdf)
- Evidence of seller-led distribution: IBO Player's site draws 1.8M visits a month, 63% direct, with WhatsApp its top social source, while the app has no subreddit and its site links no social accounts — [Similarweb](https://www.similarweb.com/website/iboplayer.com/), [iboplayer.com](https://iboplayer.com/)
- Sellers trade on player names: Telegram channels named after IBO Player Pro, Duplex and Hot IPTV all advertise subscriptions — [t.me/iboplayerpro](https://t.me/iboplayerpro), [t.me/duplexplay](https://t.me/duplexplay), [t.me/hotiptv](https://t.me/hotiptv)
- WHMCS Smarters and Purple sell to providers, not viewers: Purple's site title is "Custom OTT Apps for Your Global Customers" and OTTRUN's is "OTT/IPTV Solutions provider" — [purplesmarttv.com](https://purplesmarttv.com/), [ottrun.com](https://ottrun.com/)

### Inferences

- Two distribution models exist. Provider-pushed players (Smarters, IBO, Smart IPTV, Hot, Duplex, Net IPTV, XCIPTV, Purple) reach users because the seller's instructions name them or ship a rebranded copy; they need no consumer marketing. Enthusiast-chosen players (TiviMate, Sparkle, iMPlayer, UHF, Chillio, OTT Navigator) spread through TROYPOINT, YouTube and Reddit word of mouth.
- The share of installs driven by providers could not be measured, but the traffic pattern suggests it is the majority for the first group and small for the second.
- Getting onto TROYPOINT's list is realistic for a new app: newcomers such as Chillio (6th), StreamVault, TiviGlass, Waveo and NexTV are ranked above long-established players.
- The ordinary search results for "best IPTV player" are not a usable earned-media channel; they are owned by sellers.

### Gaps

- Electrical MD's channel was not found at the handle tried; subscriber count unverified.
- Which players the big YouTube channels recommend most was not established (no videos were reviewed).
- No direct evidence (seller setup pages) was collected showing which player providers name by default; by design no provider sites were researched.
- r/IPTV's and r/IPTVReviews' existence and size remain unverified (they may be banned, renamed or missing from the archive).

## 6. Search demand

### Takeaway

Only one data point was obtained: a Semrush snapshot from 2025 putting "tivimate" at about 127,100 searches a month and "iptv smarters" anywhere from 114,800 to 427,100 depending on the snapshot. No Google Trends data and no 2026 keyword volumes were obtained, so rising and falling apps cannot be stated from search data.

### Cited Findings

- Semrush website-overview snapshots (2025, country database not stated in the search summary) list "tivimate" at about 127,100 monthly searches — [Semrush tivimate.com](https://www.semrush.com/website/tivimate.com/overview/) (page returned 404 when fetched directly; figure is from the search engine's summary of it)
- The same family of Semrush pages gives "iptv smarters" 114,800 in an August 2025 snapshot and 427,100 in a November 2025 snapshot, and "iptv smarters pro" 127,100 and 233,100 in those snapshots — [Semrush iptvsmarters.com (Aug 2025)](https://nl.semrush.com/website/iptvsmarters.com/overview), [Semrush iptvsmarters.com (Nov 2025)](https://cw.semrush.com/website/iptvsmarters.com/overview)

### Inferences

- Indirect signals of momentum from this research: UHF's two subreddits (12.3K combined) and Chillio's (3.3K) were created in 2024–2025 and are still small but growing from zero; Opus (August 2026) and TubPlayer are newer still. XCIPTV's and iPlayTV's subreddits are dormant.
- Smarters' name demand is at least on the order of TiviMate's and possibly several times larger, consistent with provider-driven installs.

### Gaps

- Google Trends relative interest for every app name and for "iptv player", "m3u player", "xtream player": not obtained.
- Keyword volumes split by US, Canada, UK and global: not obtained. This needs Google Keyword Planner, Semrush or Ahrefs access.
- The Semrush figures are a year old, internally inconsistent, and were not seen first-hand.

## 7. Marketing tactics

### Takeaway

Almost no dedicated IPTV player does visible consumer marketing: the observed tactics are a support community, a blog (UHF, Chillio), a developer-run subreddit (Sparkle TV, Opus), affiliate-driven review sites, and for the biggest-traffic apps, distribution through sellers. Evidence on paid ads, ASO keywords and referral programmes was not found.

### Cited Findings

- Content marketing: UHF runs a blog with how-to posts (VPN integration, NAS install, macOS styling); Chillio publishes a blog with an RSS feed — [getuhf.com/blog](https://getuhf.com/blog), [chillio.app](https://chillio.app/)
- Owned community as marketing: Sparkle TV and Opus each run an official subreddit; iPlayTV and TubPlayer make Discord their only outbound link; iPlayTV's home page promotes a TestFlight beta of "AIO 2.0" — [r/SparklePlayer API](https://arctic-shift.photon-reddit.com/api/subreddits/search?subreddit=SparklePlayer), [opusmediaplayer.com](https://opusmediaplayer.com/), [iplaytv.app](https://iplaytv.app/), [tubplayer.com](https://tubplayer.com/)
- Positioning in page titles (a proxy for search keywords): UHF "The Best IPTV Player for iPhone, iPad, Apple TV & Mac"; Opus "M3U & Xtream Codes Player"; TubPlayer "Free IPTV Player for Android TV"; Net IPTV "Smart TV Media Player (Software Only)"; IBO "Premium media player"; Chillio "Smart Player" — [getuhf.com](https://getuhf.com/), [opusmediaplayer.com](https://opusmediaplayer.com/), [tubplayer.com](https://tubplayer.com/), [netiptv.eu](https://netiptv.eu/), [iboplayer.com](https://iboplayer.com/), [chillio.app](https://chillio.app/)
- Patronage: Televizo links a Patreon page as its only outbound link — [televizo.net](https://televizo.net/)
- Business-to-provider selling: Purple and OTTRUN/XCIPTV market branded apps to IPTV providers — [purplesmarttv.com](https://purplesmarttv.com/), [ottrun.com](https://ottrun.com/)
- Affiliate-funded review media: TROYPOINT discloses affiliate links on its player ranking — [TROYPOINT](https://troypoint.com/best-iptv-players/)
- Paid advertising: Similarweb lists Display as duplexplay.com's third traffic channel, the only paid-style channel seen in any player's top three — [Similarweb](https://www.similarweb.com/website/duplexplay.com/)
- Ad-platform policy: a search of Google's advertising policies found no rule naming IPTV; the general policies bar ads that use copyrighted content without authorization and ads that try to get around review — [Google Ads policies](https://support.google.com/adspolicy/answer/6008942?hl=en)

### Inferences

- Net IPTV's "Software Only" and Chillio's and IBO's avoidance of the word "IPTV" in their titles suggest vendors deliberately distance themselves from content to stay clear of store and ad policies.
- The field is open on owned social: TiviMate, the category leader, owns neither its X handle nor any linked channel, and no dedicated player has a meaningful YouTube, newsletter, Bluesky or Threads presence. A new entrant that runs an official, answered subreddit plus a changelog channel would already match the best in the niche.

### Gaps

- ASO keywords, referral or affiliate programmes run by the players themselves, sponsorships of YouTube channels, and actual paid-ad activity (Google Ads Transparency Center, Meta Ad Library) were not researched.
- Whether Google, Meta, Reddit or TikTok in practice reject ads containing "IPTV" was not established; only Google's general policy text was seen.
- Email newsletters: none observed, unverified.
