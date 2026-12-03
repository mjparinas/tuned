# TV parity (Samsung Tizen and Vega OS beside Android TV)

Melvin, 2026-11-27: "can you make the vega and the tizen apps feature complete with the android app please", and "can you make a note of these differences please". The overview table lives in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27). This file records gaps that are hard on a given OS, and what the closest workable subset is.

## Account backup, settings sync and shared-catalogue fallback (2026-12-02)

Android TV runs a full Tuned-account backup round-trip (`CloudSyncRepository` / `CopyMerge` / `SettingFields`), uploads the live channel catalogue (`SharedChannels`), and fills Live TV from that copy when a first provider download fails (`AccountChannels`).

**Built on Tizen and Vega** (shared in `@tuned/shared`: `backup-sync`, `copy-merge`, `cloud-sync`, `settings-sync`, `account-channels`):

- **Full backup round-trip** for TV-supported data: pull and join the account backup, push local changes with If-Match retries. Playlists the port can open (Xtream and M3U links) are merged; phone-only kinds in a mixed backup (files, MAC portals, media servers) are **kept in place** and never dropped by a TV push.
- **Settings sync** for keys that exist on TV: `hide_247`, `movie_sort`, `show_sort`, `live_grid` (Tizen `guideGrid` / Vega `liveGrid`), `channel_numbers` (Tizen; Vega keeps channel numbers on and does not expose a switch), `tune_timeout_ms`. Phone-only settings in the backup are left alone. A setting changed during a sync run keeps the newer local choice.
- **Shared-catalogue fallback**: when the first playlist download fails (or the cold-start refresh has never succeeded), Live TV is filled from `GET /api/account/channels` when a copy exists, with feedback and a later provider retry. No second stream is opened.
- **Back up now** in Settings, with a spinner and how it ended (as Android's "Backing up…").

**Hard gaps / closest subset:**

| Android                                                                  | Tizen / Vega                                                                                                                              | Why                                                                                                                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Upload `SharedChannels` / `SharedCatalog` after every successful refresh | Read (fallback) is in; gzipped **upload** of the channel list is available on the account client but not yet wired after every TV refresh | Needs a reliable gzip encoder on each OS in the refresh path; reading the phone's copy is enough for cold-start fallback |
| Every `SettingFields` key                                                | Only TV-meaningful keys above                                                                                                             | Phone/PiP/captions/theme and device-only fields stay on their devices                                                    |
| Prefer account copy **before** the first provider URL on restore         | Prefer on **failure** of the first download (and still run a later refresh)                                                               | Same outcome when the provider is down; avoids blocking first paint when a local cache already exists                    |
| Instant multi-playlist cache switching                                   | Separate thread                                                                                                                           | Backup restore leaves one open playlist coherent; switching caches is not this change                                    |

Profiles, lists, favourites, history, Trakt/Simkl and follows already used the backup; this change adds the CopyMerge-style join, settings, catalogue fallback and Back up now.
