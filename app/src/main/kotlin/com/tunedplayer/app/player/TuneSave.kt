package com.tunedplayer.app.player

import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.lifecycleScope
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.browse.rememberListPicker
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.theme.TunedTheme
import kotlinx.coroutines.flow.first

/**
 * After auto-tune lands on a working channel: one-tap Add to favourites / Add to list for the next game.
 * Lives in its own file so [PlayerActivity] stays under detekt's LargeClass limit. Opt-in only — never auto-stars.
 */
internal class TuneSave(
    private val activity: ComponentActivity,
    private val container: AppContainer,
    private val settings: () -> AppSettings,
    private val currentItem: () -> ItemEntity?,
) {
    private var root: FrameLayout? = null
    private var offer by mutableStateOf<Offer?>(null)
    private var shownForId: Long? = null

    private data class Offer(
        val id: Long,
        val name: String,
    )

    private val composeHost by lazy {
        val parent = requireNotNull(root)
        ComposeView(activity).apply {
            parent.addView(this, FrameLayout.LayoutParams(0, 0))
            setContent {
                val look = settings()
                TunedTheme(ThemeMode.DARK, look.dynamicColour, look.pureBlack, look.accent) {
                    // Always composed so "Add to list" can open after the save dialog closes.
                    val lists = rememberListPicker()
                    offer?.let { ui ->
                        TuneSaveDialog(
                            channelName = ui.name,
                            onFavourite = {
                                container.picks.setFavourite(ui.id, true)
                                offer = null
                            },
                            onAddToList = {
                                val id = ui.id
                                offer = null
                                lists.open(id)
                            },
                            onDismiss = { offer = null },
                        )
                    }
                }
            }
        }
    }

    fun attach(root: FrameLayout) {
        this.root = root
        composeHost
    }

    /**
     * Auto-tune found a picture: offer save when this channel isn't already a favourite. Skips repeating for the same
     * channel in one session; "Next stream" onto another channel can offer again.
     */
    fun offerAfterTune() {
        val item = currentItem() ?: return
        if (shownForId == item.id) return
        activity.lifecycleScope.launchSafely("TuneSave") {
            val favs =
                container.picks.favourites.value
                    .first()
            if (item.id in favs) return@launchSafely
            shownForId = item.id
            composeHost
            offer = Offer(item.id, item.name)
        }
    }

    fun release() {
        offer = null
    }
}

@Composable
private fun TuneSaveDialog(
    channelName: String,
    onFavourite: () -> Unit,
    onAddToList: () -> Unit,
    onDismiss: () -> Unit,
) {
    TunedDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.tune_save_title)) },
        text = { Text(stringResource(R.string.tune_save_body, channelName)) },
        confirmButton = {
            TextButton(onClick = onFavourite) { Text(stringResource(R.string.favourite_add)) }
        },
        dismissButton = {
            Row {
                TextButton(onClick = onDismiss) { Text(stringResource(R.string.tune_save_not_now)) }
                TextButton(onClick = onAddToList) { Text(stringResource(R.string.list_add)) }
            }
        },
    )
}
