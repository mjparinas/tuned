package com.tunedplayer.app.player

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Simkl
import com.tunedplayer.app.data.SimklAccount
import com.tunedplayer.app.data.db.ItemEntity
import kotlinx.coroutines.CoroutineScope

/**
 * Tells Simkl what's playing ([SimklAccount.scrobble]): start when a film or episode plays, pause when the person
 * pauses, stop when it ends, another starts or the player closes. Simkl marks it watched from 80%. Live TV, catch-up
 * and recordings aren't sent, and nothing is when no Simkl account is signed in. The shared timing lives in
 * [PlaybackScrobbler]. A pause past 80% stays a pause.
 */
internal class SimklScrobbler(
    signedIn: () -> Boolean,
    scrobble: suspend (action: String, target: Simkl.Target, progress: Double) -> Unit,
    scope: CoroutineScope,
    current: () -> ItemEntity?,
    elsewhere: () -> Pair<Long, Long>? = { null },
) : PlaybackScrobbler<Simkl.Target>(
        signedIn = signedIn,
        targetOf = { item ->
            Simkl.target(ContentKind.fromCode(item.kind), item.name, item.showName, item.season, item.episode)
        },
        progressOf = Simkl::progress,
        sendsSpot = Simkl::sendsSpot,
        pauseBecomesStop = { false },
        scrobble = scrobble,
        scope = scope,
        current = current,
        elsewhere = elsewhere,
        tag = "SimklScrobbler",
    ) {
    constructor(
        account: SimklAccount,
        scope: CoroutineScope,
        current: () -> ItemEntity?,
        elsewhere: () -> Pair<Long, Long>? = { null },
    ) : this({ account.available && account.session.value != null }, account::scrobble, scope, current, elsewhere)
}
