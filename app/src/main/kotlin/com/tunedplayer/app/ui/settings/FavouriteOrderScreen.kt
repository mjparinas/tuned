package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.data.db.FavouriteRow
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.ReorderableList
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class FavouriteOrderViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val library = app.container.db.library()

    val favourites: StateFlow<List<FavouriteRow>> =
        library.favouriteChannels().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** Moves the favourite at [from] by [by] places (−1 up, +1 down) and saves the whole order. */
    fun move(
        from: Int,
        by: Int,
    ) {
        val list = favourites.value.toMutableList()
        val to = from + by
        if (from !in list.indices || to !in list.indices) return
        list.add(to, list.removeAt(from))
        viewModelScope.launchSafely("FavouriteOrder") { library.reorderFavourites(list.map { it.id }) }
    }
}

/** Settings › Order favourites: the Favourites list on Live TV, top to bottom, with arrows that work on a TV remote too. */
@Composable
fun FavouriteOrderScreen(
    onBack: () -> Unit,
    vm: FavouriteOrderViewModel = viewModel(),
) {
    val favourites by vm.favourites.collectAsStateWithLifecycle()
    Scaffold(topBar = { BackTopBar(stringResource(R.string.settings_favourite_order), onBack) }) { padding ->
        if (favourites.isEmpty()) {
            Text(
                stringResource(R.string.favourite_order_empty),
                modifier = Modifier.padding(padding).padding(24.dp),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Scaffold
        }
        FavouriteOrderList(favourites, vm::move, Modifier.padding(padding).fillMaxSize())
    }
}

/**
 * The favourites with their arrows. On a TV the remote stays with the channel being moved (Melvin, 2026-11-21: Settings
 * should work with "up, down, left, right, OK, and back"): after a move, focus goes to the same arrow on the channel's new
 * row, or to the other arrow once it reaches the top or bottom, so OK pressed again keeps moving it. Before, focus stayed
 * on the old row, now another channel, and was dropped altogether when the arrow under it turned off.
 */
@Composable
internal fun FavouriteOrderList(
    favourites: List<FavouriteRow>,
    onMove: (from: Int, by: Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    ReorderableList(
        items = favourites,
        key = { it.id },
        label = { it.name },
        onMove = onMove,
        modifier = modifier,
        rowPadding = PaddingValues(start = 16.dp, end = 4.dp),
        logTag = "FavouriteOrder",
    ) { f, _ ->
        Logo(f.logo, Modifier.size(40.dp), name = f.name)
        Spacer(Modifier.width(16.dp))
        Text(
            f.name,
            style = MaterialTheme.typography.bodyLarge,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
    }
}
