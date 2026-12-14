package com.tunedplayer.app.ui.common

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

/**
 * Every panel that slides up from the bottom (Live TV's Filters, What's new): Material's bottom sheet on a phone or
 * tablet, and the whole screen on a TV (Melvin, 2026-11-21: "Dragging handles shouldn't really be on the TV app", and
 * of Filters: "I can't click to any of these selections"). A sheet opened half way with a drag handle a remote can't
 * drag, and the remote's focus slipped out of it into the guide behind, which scrolled under it. On a TV the panel is
 * its own full-screen window inside the overscan margin, so focus stays inside it, every option is a press of the
 * arrows away, the list scrolls as focus moves, and Back closes it. On a phone or tablet the sheet skips Material's
 * half-height stop, so a long list (What's new) opens as tall as the content needs and stays there instead of
 * expanding then settling halfway (Melvin, 2026-11-29). Use this rather than Material's [ModalBottomSheet]; detekt's
 * ForbiddenImport rule enforces it.
 *
 * [frosted] softens the phone sheet with a translucent surface (playlist switcher and similar pickers); a TV keeps the
 * solid full-screen panel so the remote stays readable over the lists behind.
 */
@Composable
fun TunedSheet(
    onDismissRequest: () -> Unit,
    frosted: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) {
    if (isTelevision()) {
        TvFullScreen(onDismissRequest) { Column(Modifier.fillMaxSize(), content = content) }
    } else {
        // skipPartiallyExpanded: tall content stays fully open; Material's default settles at half height a moment later.
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = onDismissRequest,
            sheetState = sheetState,
            containerColor =
                if (frosted) {
                    MaterialTheme.colorScheme.surface.copy(alpha = 0.92f)
                } else {
                    BottomSheetDefaults.ContainerColor
                },
            tonalElevation = if (frosted) 0.dp else BottomSheetDefaults.Elevation,
            content = content,
        )
    }
}

/** A TV's full-screen window for a panel: the theme's background, the overscan margin, and Back to close. */
@Composable
fun TvFullScreen(
    onDismissRequest: () -> Unit,
    content: @Composable () -> Unit,
) {
    Dialog(
        onDismissRequest = onDismissRequest,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            TvSafeArea(content)
        }
    }
}
