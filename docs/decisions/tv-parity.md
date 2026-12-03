# TV parity (Samsung Tizen and Vega OS beside Android TV)

Where the TV apps match Android TV, and the hard gaps that stay. The living checklist is the table in [AGENTS.md](../../AGENTS.md#the-tv-apps-beside-android-melvin-2026-11-27); this file holds the decisions behind rows that are close but not identical.

## Trakt and Simkl history import (2026-12-02)

Android TV imports watched history from Trakt and Simkl into Room's history (finished rows = watched marks). Both TV apps now do the same from Settings once connected, through `@tuned/shared/history-import` into `@tuned/shared/progress` (finished entries kept as watched marks, same 92% rule as Android's badges work). Matching uses cleaned title and year, films and episodes only; live TV is never imported; nothing is sent back to the service. Named steps, a count and ETA while marking, then how many were marked or Try again.

**Gap:** episode matching only covers episode rows already on the device. Android often has every episode in Room; on the TVs, Xtream episodes load when a show is opened, and M3U keeps deferred episodes until then. Films match the full Movies catalogue. Unmatched titles are counted as nothing matched for that part of the history (logged; the Settings line says when nothing matched at all).

**Watched store:** import writes finished progress entries (and pushes history into the Tuned account backup when signed in) so badges and Continue watching stay coherent with Android's model. Poster/episode badge UI may land in a parallel change; the store is shared.
