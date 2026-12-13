package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.core.PosterLayout
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.PosterLayoutStore
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Movies/Shows poster density and chrome for the profile in use ([PosterLayout], [PosterLayoutStore]). Kept out of
 * [BrowseViewModel] so that class stays under detekt's LargeClass limit.
 */
internal class PosterLayoutModel(
    private val scope: CoroutineScope,
    settings: Flow<AppSettings?>,
    private val store: PosterLayoutStore,
) {
    @OptIn(ExperimentalCoroutinesApi::class)
    val choice: StateFlow<PosterLayout.Choice> =
        settings
            .map { it?.profileId }
            .distinctUntilChanged()
            .flatMapLatest { id ->
                if (id == null) {
                    flowOf(PosterLayout.DEFAULT)
                } else {
                    store.flow(id).map { PosterLayout.decode(it) }
                }
            }.stateIn(scope, SharingStarted.Eagerly, PosterLayout.DEFAULT)

    fun set(
        settings: AppSettings?,
        choice: PosterLayout.Choice,
    ) {
        scope.launchSafely("BrowseViewModel") {
            val profileId = settings?.profileId ?: return@launchSafely
            store.set(profileId, PosterLayout.encode(choice))
        }
    }
}
