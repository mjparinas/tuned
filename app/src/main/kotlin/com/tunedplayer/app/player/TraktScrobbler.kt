package com.tunedplayer.app.player

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Trakt
import com.tunedplayer.app.data.TraktAccount
import com.tunedplayer.app.data.db.ItemEntity
import kotlinx.coroutines.CoroutineScope

/**
 * Tells Trakt what's playing ([TraktAccount.scrobble]): start when a film or episode plays, pause when the person
 * pauses (a stop from 80%, where Trakt refuses a pause), stop when it ends, another starts or the player closes. Trakt
 * marks it watched from 80%. Live TV, catch-up and recordings aren't sent, and nothing is when no Trakt account is
 * signed in. The shared timing lives in [PlaybackScrobbler].
 */
internal class TraktScrobbler(
    signedIn: () -> Boolean,
    scrobble: suspend (action: String, target: Trakt.Target, progress: Double) -> Unit,
    scope: CoroutineScope,
    current: () -> ItemEntity?,
    elsewhere: () -> Pair<Long, Long>? = { null },
) : PlaybackScrobbler<Trakt.Target>(
        signedIn = signedIn,
        targetOf = { item ->
            Trakt.target(ContentKind.fromCode(item.kind), item.name, item.showName, item.season, item.episode)
        },
        progressOf = Trakt::progress,
        sendsSpot = Trakt::sendsSpot,
        pauseBecomesStop = { Trakt.pauseAction(it) == "stop" },
        scrobble = scrobble,
        scope = scope,
        current = current,
        elsewhere = elsewhere,
        tag = "TraktScrobbler",
    ) {
    constructor(
        account: TraktAccount,
        scope: CoroutineScope,
        current: () -> ItemEntity?,
        elsewhere: () -> Pair<Long, Long>? = { null },
    ) : this({ account.available && account.session.value != null }, account::scrobble, scope, current, elsewhere)
}
