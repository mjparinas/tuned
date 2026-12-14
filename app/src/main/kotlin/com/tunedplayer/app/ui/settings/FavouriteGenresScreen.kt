package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.FavouriteGenres
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.browse.genreLabel
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.work.CloudSyncWorker
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Settings › Favourite genres: each profile picks preferred movie/show genres for For you ("Because you like Comedy").
 * Kids profiles only see family-safe genres. Empty means no genre shelves. Synced with the Tuned account backup.
 */
class FavouriteGenresViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container

    data class State(
        val chosen: Set<TitleGenre>,
        val offered: Set<TitleGenre>,
        val kids: Boolean,
    )

    @OptIn(ExperimentalCoroutinesApi::class)
    val state: StateFlow<State> =
        container.settings.settings
            .filterNotNull()
            .map { it.profileId to it.kidsProfile }
            .distinctUntilChanged()
            .flatMapLatest { (id, kids) ->
                container.favouriteGenres.flow(id).map { stored ->
                    State(
                        chosen = FavouriteGenres.decode(stored, kids = kids),
                        offered = FavouriteGenres.offered(kids),
                        kids = kids,
                    )
                }
            }.stateIn(
                viewModelScope,
                SharingStarted.WhileSubscribed(5_000),
                State(emptySet(), FavouriteGenres.offered(false), kids = false),
            )

    fun toggle(genre: TitleGenre) {
        viewModelScope.launchSafely("FavouriteGenres") {
            val profileId =
                container.settings.settings
                    .filterNotNull()
                    .map { it.profileId }
                    .first()
            val kids =
                container.settings.settings
                    .filterNotNull()
                    .map { it.kidsProfile }
                    .first()
            val offered = FavouriteGenres.offered(kids)
            if (genre !in offered) return@launchSafely
            val current = FavouriteGenres.decode(container.favouriteGenres.get(profileId), kids = kids).toMutableSet()
            if (genre in current) current -= genre else current += genre
            container.favouriteGenres.set(profileId, FavouriteGenres.encode(current))
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun clear() {
        viewModelScope.launchSafely("FavouriteGenres") {
            val profileId =
                container.settings.settings
                    .filterNotNull()
                    .map { it.profileId }
                    .first()
            container.favouriteGenres.set(profileId, "")
            CloudSyncWorker.schedule(getApplication())
        }
    }
}

@Composable
fun FavouriteGenresScreen(
    onBack: () -> Unit,
    vm: FavouriteGenresViewModel = viewModel(),
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val ring = Modifier.focusRing(MaterialTheme.shapes.small, MaterialTheme.colorScheme.primary)
    val start = rememberStartFocus()
    Scaffold(topBar = { BackTopBar(stringResource(R.string.settings_favourite_genres), onBack) }) { padding ->
        LazyColumn(
            Modifier.padding(padding).fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item(key = "hint") {
                Column(Modifier.fillMaxWidth()) {
                    Text(
                        stringResource(
                            if (state.kids) R.string.settings_favourite_genres_hint_kids else R.string.settings_favourite_genres_hint,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(vertical = 8.dp),
                    )
                    if (state.chosen.isNotEmpty()) {
                        TextButton(onClick = vm::clear, modifier = Modifier.align(Alignment.End)) {
                            Text(stringResource(R.string.settings_favourite_genres_clear))
                        }
                    }
                }
            }
            item(key = "genres") {
                Text(
                    stringResource(R.string.settings_favourite_genres),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.semantics { heading() }.padding(bottom = 8.dp),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TitleGenre.entries.filter { it in state.offered }.forEachIndexed { i, genre ->
                        val on = genre in state.chosen
                        FilterChip(
                            modifier = if (i == 0) Modifier.startFocus(start).then(ring) else ring,
                            selected = on,
                            onClick = { vm.toggle(genre) },
                            label = { Text(stringResource(genreLabel(genre))) },
                        )
                    }
                }
            }
        }
    }
}
