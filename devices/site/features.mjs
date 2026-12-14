// Every feature of Tuned, in the words of the website (docs/decisions/website.md). The one list the landing page's
// "Everything in Tuned" section and /features.json are built from, so the account page and anything else can show the
// same list. Built from AGENTS.md and docs/decisions/: when a feature is added or removed there, change it here too.
// `premium: true` marks what Tuned Premium unlocks.

export const FEATURE_GROUPS = [
    {
        id: "playlists",
        title: "Bring your playlist",
        icon: "playlist",
        items: [
            {
                title: "Xtream Codes logins",
                body: "Server, username and password — through the Xtream API when a provider blocks the M3U.",
            },
            {
                title: "M3U links and files",
                body: "Any M3U or M3U8 link, or a file on the device, with its XMLTV guide.",
            },
            {
                title: "MAC portals",
                body: "Sign in to a Stalker portal with the MAC address your provider registered.",
            },
            {
                title: "Plex, Jellyfin and Emby",
                body: "One home media server for Live TV, films and shows, with the server's own guide when it has one.",
            },
            {
                title: "Several playlists",
                body: "Keep as many as you like and switch between them.",
                premium: true,
            },
            {
                title: "Switch back instantly",
                body: "Jump to a recent playlist without waiting on a full download again.",
            },
            {
                title: "Kept fresh in the background",
                body: "Channels and the guide refresh on a schedule, on Wi-Fi only if you like. A quiet Updating cue and Last refreshed show where things stand.",
            },
            {
                title: "Real progress while it loads",
                body: "Numbered steps, bytes when the size is known, and about how much longer once Tuned can tell.",
            },
            {
                title: "Countries and languages",
                body: "Hide the countries, languages and channel groups you never watch.",
            },
            {
                title: "Guide fixes",
                body: "Move a channel's times, add extra guide links, or pick a channel's guide entry.",
            },
            {
                title: "Playlists and settings on the web",
                body: "Manage them at tunedplayer.com; the app joins the backup with its own.",
                premium: true,
            },
            {
                title: "Search all your playlists",
                body: "Opt into searching downloaded playlist copies, with each result naming its source. Tuned switches playlists before playing.",
                premium: true,
            },
            {
                title: "Order your groups",
                body: "Put Live TV, Movies and Shows groups in the order you want, with pinned groups first.",
            },
            {
                title: "Merge duplicate Live TV groups",
                body: "Bring duplicate groups under one name without changing the provider playlist.",
                premium: true,
            },
            {
                title: "Export your playlist",
                body: "Save an M3U from a phone, tablet or the website, with your channel edits and guide fixes. Supported links only; keep the exported login private.",
            },
            {
                title: "Cancel a refresh",
                body: "Coming soon: stop a refresh you started, with a clear cancelled message; scheduled refreshes keep their schedule.",
            },
            {
                title: "A clearer playlist switcher",
                body: "Coming soon: find the active playlist and switch to another with clearer status and progress.",
            },
        ],
    },
    {
        id: "home",
        title: "A home that feels like yours",
        icon: "film",
        items: [
            {
                title: "For you",
                body: "Continue watching, favourite channels, films and shows, live events and popular picks together, with a featured title ready to play.",
            },
            {
                title: "Recommendations from what you watch",
                body: "Because you watched finds related titles in your playlist. On Android, More with brings you more films and shows with familiar cast members.",
            },
            {
                title: "Make room for your favourites",
                body: "Show, hide and reorder Home rows per profile, including Continue watching, Favourites, Recently added and Live events.",
            },
            {
                title: "Build your own carousels",
                body: "On Android, add TMDB Discover feeds, public Trakt lists, title collections with your own covers and filtered Live events shelves. Only playlist matches appear; personal Trakt lists and your own saved lists need Premium.",
            },
            {
                title: "New episodes, quietly",
                body: "New for you gathers shows you have opened that gained episodes. Android can send a quiet notice after refresh while the app is closed.",
            },
            {
                title: "Choose where to start",
                body: "Open on For you, Live TV, Favourites, Movies, Shows or where you left off. Empty movie and show tabs stay out of the way on Android.",
            },
            {
                title: "Favourite genres",
                body: "Coming soon: choose genres per profile on Android for Because you like shelves, with family-safe choices for kids.",
            },
            {
                title: "More detail on Featured",
                body: "Coming soon: genre, year, runtime and age rating when available on Android, plus a quiet glow drawn from the artwork.",
            },
            {
                title: "A quieter Home",
                body: "Coming soon: hide Featured on Android or stop its automatic slide changes while keeping manual browsing.",
            },
            {
                title: "A starting screen for each device",
                body: "Coming soon: let your phone open For you and your TV open Live TV, without account sync changing either choice.",
            },
            {
                title: "Channels for this time of day",
                body: "Coming soon: an Android on-now shelf for morning, afternoon, evening or late night, drawn from your guide, favourites and recent channels.",
            },
        ],
    },
    {
        id: "live",
        title: "Live TV",
        icon: "live",
        items: [
            {
                title: "Channels without the wait",
                body: "Your channels appear from the device cache as soon as you open Live TV — nothing waits on the network.",
            },
            {
                title: "Grid guide",
                body: "A full TV guide, with what's on now on every channel row.",
            },
            {
                title: "Search the whole guide",
                body: "Find a show or team across every channel's programmes.",
            },
            {
                title: "Quick filters that stick",
                body: "Sports, PPV, News, Kids, quality, on now, guide, catch-up and watched — kept per profile until you change them. Coming soon: quality and type chips on Android channel rows make them easier to scan.",
            },
            {
                title: "Channel numbers and flip back",
                body: "Type a number on the remote, and jump back to the last channel.",
            },
            {
                title: "Live events",
                body: "Today's games and fights from the guide and from pay-per-view slots whose guide is empty. Tap Tune and Tuned tries streams one at a time until one plays.",
            },
            {
                title: "Follow teams and get alerts",
                body: "Follow a team, league or fighter and hear when they're on.",
                premium: true,
            },
            {
                title: "Pause and rewind live TV",
                body: "Go back on a live channel, then jump to live.",
                premium: true,
            },
            {
                title: "Record what you're watching",
                body: "Save the channel on screen to the device.",
                premium: true,
            },
            {
                title: "Record from the guide",
                body: "Schedule a programme before it starts, or make a series rule for matching airings. Recordings respect the one-stream limit.",
                premium: true,
            },
            {
                title: "Backup copies",
                body: "When a channel dies, Tuned switches to another copy — one connection at a time, in the player, with no home server.",
            },
            {
                title: "Channel health",
                body: "A scan finds channels that never play and hides them, without blaming your internet.",
            },
            {
                title: "Guide reminders",
                body: "A reminder before a programme starts.",
            },
            {
                title: "Channels and guide on the web",
                body: "Live TV, Movies and Shows from your app's backup: guide, posters, filters and favourites, with a click that opens VLC or copies the link.",
                premium: true,
            },
            {
                title: "Watch in the browser",
                body: "Premium Live TV at tunedplayer.com/watch where browser playback is enabled. Availability is limited; it is not enabled by default.",
                premium: true,
            },
            {
                title: "Swipe through now and next",
                body: "A phone-friendly timeline beside the full grid guide, with programme colours, channel favourites and a tap to watch what is on now.",
            },
            {
                title: "Catch-up TV",
                body: "Replay past programmes when your provider supports catch-up. Coming soon: on Android, switch catch-up channels from a logo strip above programmes grouped by day.",
            },
            {
                title: "Find a match, choose a channel",
                body: "Coming soon: Android sport filters, a match sheet with ranked broadcasts, and team badges and league names when available.",
            },
            {
                title: "Keep the channel Tune found",
                body: "Coming soon: save a working Tune result on Android to Favourites, or to your own list with Premium, for next time.",
            },
            {
                title: "Hide individual channels",
                body: "Coming soon: on Android, hide a channel without hiding its whole group, undo it, or show it again in Settings.",
            },
            {
                title: "When the guide runs out",
                body: "Coming soon: a clear Android message when the cached guide does not cover the time or day, with tips to fill the gap.",
            },
            {
                title: "Radio with a face",
                body: "Coming soon: audio-only live stations on Android show their name and artwork, and radio-named channels stay out of scan hiding.",
            },
        ],
    },
    {
        id: "library",
        title: "Movies and shows",
        icon: "film",
        items: [
            {
                title: "Posters, ratings and details",
                body: "Summaries, cast and trailers, TMDB ratings on covers, and IMDb, Tomatometer, Popcornmeter and age ratings on Android title pages when available.",
            },
            {
                title: "Real episode names",
                body: "Episode names and pictures instead of S1 E1.",
            },
            {
                title: "Sort your way",
                body: "Newest, year, rating as the poster shows it, or A to Z.",
            },
            {
                title: "Actor pages",
                body: "Tap an actor to see their films and shows, with what's in your playlist marked.",
            },
            {
                title: "Continue watching",
                body: "Pick up films and episodes where you left off. Recent live channels stay in Live TV.",
            },
            {
                title: "Favourites and watched",
                body: "Heart channels, films and whole shows, and mark films, episodes, seasons or whole shows watched.",
            },
            {
                title: "Skip intro and credits",
                body: "Buttons that learn each show’s intro and credits. Coming soon: the remote lands on each button when it appears, so OK alone skips.",
            },
            {
                title: "Downloads",
                body: "Save films, episodes or a whole season on phones and tablets, and play saved copies offline. Up to three downloads at a time free; more with Premium.",
            },
            {
                title: "Trakt",
                body: "Scrobble films and episodes, and import your watched history into Tuned.",
                premium: true,
            },
            {
                title: "Simkl",
                body: "Your history and watching now on Simkl, from every device.",
                premium: true,
            },
            {
                title: "Genres and languages",
                body: "Combine genres to match every choice, or filter the provider's language tags, with choices kept per profile on this device.",
            },
            {
                title: "Posters your way",
                body: "Choose poster density and layout on Android, from compact grids to more spacious browsing.",
            },
            {
                title: "One title, your choice of source",
                body: "Duplicate film and show entries share a card on Android; choose the available source when you play.",
            },
            {
                title: "Similar titles",
                body: "Coming soon: related films and shows below Cast on Android, matched to titles in your playlist.",
            },
            {
                title: "Download speed at a glance",
                body: "Coming soon: live speed, percentage and clearer pause and resume controls on download posters on phones and tablets.",
            },
            {
                title: "Skip recap",
                body: "Coming soon: skip a show’s recap with its own button and adjustable skip length, learning from your manual skips.",
            },
        ],
    },
    {
        id: "player",
        title: "The player",
        icon: "play",
        items: [
            {
                title: "Fast start",
                body: "Media3 with fast-start buffering; controls stay out of the way until you tap.",
            },
            {
                title: "Captions your way",
                body: "Size, font, colours and edges, timing in tenths of a second, and subtitle search.",
            },
            {
                title: "Audio language and sound delay",
                body: "Pick the language, and line the sound up with the picture.",
            },
            {
                title: "Dolby and DTS where the device can't",
                body: "Surround sound plays on phones and boxes that lack those decoders.",
            },
            {
                title: "Cast to your TV",
                body: "Chromecast and DLNA, with the phone as the remote while it plays.",
            },
            {
                title: "Mini player, picture-in-picture and background play",
                body: "Back shrinks live TV, films and episodes so you can browse; leave the app for a small window, or keep listening with the screen off.",
            },
            {
                title: "Gestures",
                body: "Swipe for brightness and volume, double-tap to skip, swipe sideways to change channel.",
            },
            {
                title: "Reconnects on its own",
                body: "A dropped stream comes back by itself.",
            },
            {
                title: "Fit, zoom and lock",
                body: "Fit, fill or stretch the picture, and lock the screen against pockets.",
            },
            {
                title: "Quality button",
                body: "Switch between a channel's 4K, FHD, HD and SD copies.",
            },
            {
                title: "Sleep timer",
                body: "Stop after a set time or when the current programme, episode or film ends.",
            },
            {
                title: "Playback speed",
                body: "Faster or slower films and episodes.",
            },
            {
                title: "Image-based captions",
                body: "PGS, VobSub and DVB subtitle pictures display in the Android player alongside ordinary text captions.",
            },
            {
                title: "Caption presets",
                body: "Coming soon: choose a ready-made caption style on Android or save your own style to use again.",
            },
            {
                title: "Remember subtitle picks",
                body: "Coming soon: a subtitle you choose for a show on Android helps find a matching OpenSubtitles file for its next episode when in-stream captions are missing.",
            },
            {
                title: "Languages in your order",
                body: "Coming soon: rank preferred audio and caption languages, and let the first available match win.",
            },
            {
                title: "Preview while seeking",
                body: "Coming soon: Android film and episode thumbnails above the seek bar, using the same player and connection. No live-TV or casting previews.",
            },
            {
                title: "Choose how live TV starts",
                body: "Coming soon: on Android, wait for the buffer, or start sooner and briefly slow playback while it fills, on the same connection.",
            },
            {
                title: "Clearer playback failures",
                body: "Coming soon: plain-language Android errors and Try again, with retries stopped when the provider refuses a stream or the format cannot play.",
            },
            {
                title: "Channel changes your way",
                body: "Set an optional pause between live channels and a subtle phone vibration; a brief channel card confirms the change.",
            },
        ],
    },
    {
        id: "screens",
        title: "Every screen",
        icon: "tv",
        items: [
            {
                title: "Android TV and Google TV",
                body: "Clear focus, Tuned's mark up top, dark by default, and layouts that use the big screen.",
            },
            {
                title: "Calibrate the TV screen",
                body: "Move and stretch the overscan margin so nothing is cropped on your set.",
            },
            {
                title: "Cinematic show pages on TV",
                body: "Full-screen hero, season tabs and episode stills — not a narrow side pane.",
            },
            {
                title: "Cinematic title pages",
                body: "TV browsing pairs posters with details. Coming soon: every film and show opens its full cinematic page across Android phones, tablets and TVs.",
            },
            {
                title: "Search with the remote",
                body: 'Tuned\'s own D-pad keyboard and inline voice, with no "use a keyboard on your device" strip.',
            },
            {
                title: "Sign in on the TV with your phone",
                body: "Scan a code and type your playlist on the phone, not with the remote.",
            },
            {
                title: "Tablets",
                body: "A side rail, list and details side by side, and the guide beside the player.",
            },
            {
                title: "Match frame rate",
                body: "The TV switches to the video's frame rate for smooth motion.",
            },
            {
                title: "Lighter mode",
                body: "A lighter look for slow TV boxes.",
            },
            {
                title: "Widgets",
                body: "Favourite channels and Continue watching on the home screen.",
            },
            {
                title: "Your remote, your shortcuts",
                body: "Coming soon: on Android TV and Fire OS, remap double-press Play/Pause and live D-pad actions, with a separate map for each device.",
            },
        ],
    },
    {
        id: "family",
        title: "For the whole home",
        icon: "people",
        items: [
            {
                title: "Profiles",
                body: "Up to six, each with its own favourites, history and picture.",
                premium: true,
            },
            {
                title: "Kids profiles and PINs",
                body: "Kids profiles, profile PINs and a parental PIN for adult categories.",
                premium: true,
            },
            {
                title: "Channel locks",
                body: "Lock individual channels or Live TV groups behind the parental PIN; locks sync with the Tuned account.",
            },
            {
                title: "Your own lists",
                body: "Keep channels and films in your own lists, managed in Settings or on the website. Favourites remain free.",
                premium: true,
            },
            {
                title: "Rename channels",
                body: "Give a channel a better name or logo on a phone, tablet or the website.",
                premium: true,
            },
            {
                title: "Tidy channel names",
                body: "Review suggested names from country tags and quality marks in the playlist — rules only, no AI.",
                premium: true,
            },
            {
                title: "Themes and accent colours",
                body: "Light, dark and pure black, with your choice of accent colour.",
                premium: true,
            },
            {
                title: "Eleven languages",
                body: "Spanish, Portuguese, French, German, Italian, Turkish, Russian, Polish, Arabic, Hindi and Chinese, from the device's language.",
            },
            {
                title: "A quicker list picker",
                body: "Coming soon: choose Favourites or a Premium list on Android with the last-used list first; optional double-tap to favourite on phones and tablets.",
            },
            {
                title: "Tidy channel names",
                body: "Coming soon: review local rename suggestions on phones and tablets, approve one or apply the set. No AI service needed.",
                premium: true,
            },
            {
                title: "Save several channels together",
                body: "Coming soon: select several channels in the phone channel list to favourite at once, or add them to a Premium list.",
            },
            {
                title: "Profile shortcuts and Incognito",
                body: "Coming soon: the Android profile menu brings switching and refresh together, with a session mode that skips watch history and Trakt or Simkl scrobbles. Kids profiles only offer profile switching.",
            },
        ],
    },
    {
        id: "trust",
        title: "Private and dependable",
        icon: "lock",
        items: [
            {
                title: "Your login stays encrypted",
                body: "Kept encrypted on the device until you sign out, and never logged.",
            },
            {
                title: "Bring your own VPN",
                body: "See when a VPN is connected, open Android's VPN settings, and optionally play only while your VPN app is up. Tuned never embeds a VPN client.",
            },
            {
                title: "One stream at a time",
                body: "Never a second connection — your provider's limit stays safe.",
            },
            {
                title: "Watching comes first",
                body: "Downloads and scans wait while anything plays.",
            },
            {
                title: "Tuned account",
                body: "Sign in with Google or Apple and every device keeps the same playlists and settings. If a first download fails, Live TV can fill from the account's copy.",
                premium: true,
            },
            {
                title: "No ads",
                body: "None. Ever.",
            },
            {
                title: "Updates itself",
                body: "The direct download offers updates with real progress. Store builds use their store’s update path.",
            },
            {
                title: "Accessible",
                body: "Works with TalkBack and large text.",
            },
            {
                title: "Help where you need it",
                body: "Optional Help in Android Settings offers How to guides and answers to common snags.",
            },
        ],
    },
];
