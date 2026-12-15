package com.tunedplayer.app.ui.common

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.diagnostics.attempt

/** Tuned's D-pad keyboard, used on a TV instead of an input method that may only offer typing from a phone. */
private fun interface TvKeyboardController {
    fun show(
        text: String,
        onChange: (String) -> Unit,
    )
}

private val LocalTvKeyboard = compositionLocalOf<TvKeyboardController?> { null }

/** Provides the one keyboard above navigation, so opening it never adds another text box to the current screen. */
@Composable
fun TvKeyboardHost(content: @Composable () -> Unit) {
    var request by remember { mutableStateOf<TvKeyboardRequest?>(null) }
    val controller = remember { TvKeyboardController { text, onChange -> request = TvKeyboardRequest(text, onChange) } }
    CompositionLocalProvider(LocalTvKeyboard provides controller) { content() }
    request?.let { current ->
        TvKeyboard(
            initial = current.text,
            onChange = current.onChange,
            onDismiss = { request = null },
        )
    }
}

@Composable
private fun TvKeyboard(
    initial: String,
    onChange: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var text by remember(initial) { mutableStateOf(initial) }
    val firstKey = remember { FocusRequester() }

    fun update(value: String) {
        text = value
        onChange(value)
    }
    LaunchedEffect(Unit) {
        attempt("TvKeyboard", "Couldn't focus the first key") { firstKey.requestFocus() }
    }
    TunedDialog(
        onDismissRequest = onDismiss,
        maxWidth = DialogWideMaxWidth,
        // The field's current text, so every search and follow box shares one keyboard without a second input.
        title = { Text(text.ifEmpty { "\u00A0" }, maxLines = 1, modifier = Modifier.testTag(TV_KEYBOARD_TITLE_TAG)) },
        text = {
            TvKeyboardPad(
                text = text,
                onChange = ::update,
                onDone = onDismiss,
                firstKey = firstKey,
            )
        },
        confirmButton = {},
    )
}

/**
 * The letter grid and Done row used by the modal keyboard and by Search everything on a TV, where it sits beside
 * the results so live matches stay visible while typing (Melvin, 2026-12-12; denser pad 2026-12-12).
 */
@Composable
fun TvKeyboardPad(
    text: String,
    onChange: (String) -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
    firstKey: FocusRequester? = null,
    /** Tighter keys when the pad shares the screen with search results. */
    compact: Boolean = false,
) {
    val gap = if (compact) 2.dp else 6.dp
    val rowGap = if (compact) 2.dp else 8.dp
    val keyHeight = if (compact) CompactKeyHeight else ComfortableKeyHeight
    Column(modifier, verticalArrangement = Arrangement.spacedBy(rowGap)) {
        KEY_ROWS.forEachIndexed { rowIndex, row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                row.forEachIndexed { index, character ->
                    TvKey(
                        onClick = { onChange(text + character) },
                        compact = compact,
                        height = keyHeight,
                        filled = false,
                        modifier =
                            Modifier
                                .weight(1f)
                                .then(
                                    if (rowIndex == 0 && index == 0 && firstKey != null) {
                                        Modifier.focusRequester(firstKey)
                                    } else {
                                        Modifier
                                    },
                                ).testTag("$TV_KEYBOARD_KEY_TAG$character"),
                    ) {
                        Text(character.uppercase())
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 8.dp)) {
            TvKey(onClick = { onChange(text.dropLast(1)) }, compact = compact, height = keyHeight, filled = false) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back), Modifier.size(18.dp))
            }
            TvKey(onClick = { onChange("") }, compact = compact, height = keyHeight, filled = false) {
                Icon(Icons.Filled.Close, stringResource(R.string.search_clear), Modifier.size(18.dp))
            }
            TvKey(
                onClick = { onChange("$text ") },
                compact = compact,
                height = keyHeight,
                filled = false,
                modifier = Modifier.weight(1f).widthIn(min = if (compact) 72.dp else 120.dp),
            ) {
                Text("\u2423")
            }
            TvKey(
                onClick = onDone,
                compact = compact,
                height = keyHeight,
                filled = true,
                modifier = Modifier.testTag(TV_KEYBOARD_DONE_TAG),
            ) {
                Text(stringResource(R.string.profiles_done))
            }
        }
    }
}

/**
 * Netflix-style alphabet pad for Search everything: Space and Backspace on the first row, then a–z and 0–9 in a
 * 6-column grid (2026-12-15). Lowercase labels match the reference; typing still appends the character as-is.
 */
@Composable
private fun TvSearchKeyboardPad(
    text: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    firstKey: FocusRequester? = null,
) {
    val gap = 2.dp
    val keyHeight = SearchAlphabetKeyHeight
    Column(modifier, verticalArrangement = Arrangement.spacedBy(gap)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(gap)) {
            val spaceLabel = stringResource(R.string.keyboard_space)
            TvKey(
                onClick = { onChange("$text ") },
                compact = true,
                height = keyHeight,
                filled = false,
                modifier =
                    Modifier
                        .weight(4f)
                        .semantics { contentDescription = spaceLabel }
                        .testTag("${TV_KEYBOARD_KEY_TAG}space"),
            ) {
                Text("\u2423")
            }
            TvKey(
                onClick = { onChange(text.dropLast(1)) },
                compact = true,
                height = keyHeight,
                filled = false,
                modifier = Modifier.weight(2f).testTag("${TV_KEYBOARD_KEY_TAG}backspace"),
            ) {
                Icon(
                    Icons.AutoMirrored.Filled.Backspace,
                    stringResource(R.string.keyboard_backspace),
                    Modifier.size(18.dp),
                )
            }
        }
        SEARCH_ALPHABET_ROWS.forEachIndexed { rowIndex, row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                row.forEachIndexed { index, character ->
                    TvKey(
                        onClick = { onChange(text + character) },
                        compact = true,
                        height = keyHeight,
                        filled = false,
                        modifier =
                            Modifier
                                .weight(1f)
                                .then(
                                    if (rowIndex == 0 && index == 0 && firstKey != null) {
                                        Modifier.focusRequester(firstKey)
                                    } else {
                                        Modifier
                                    },
                                ).testTag("$TV_KEYBOARD_KEY_TAG$character"),
                    ) {
                        Text(character)
                    }
                }
            }
        }
    }
}

/**
 * One letter or action key. Compact keys are short Surfaces (not Material buttons) so four rows fit beside search
 * results; the dialog pad keeps OutlinedButton / Button for the roomier centred keyboard.
 */
@Composable
private fun TvKey(
    onClick: () -> Unit,
    compact: Boolean,
    height: Dp,
    filled: Boolean,
    modifier: Modifier = Modifier,
    content: @Composable RowScope.() -> Unit,
) {
    if (!compact) {
        if (filled) {
            Button(onClick = onClick, modifier = modifier, content = content)
        } else {
            OutlinedButton(
                onClick = onClick,
                modifier = modifier.height(height),
                contentPadding = ButtonDefaults.ContentPadding,
                content = content,
            )
        }
        return
    }
    val shape = CompactKeyShape
    val container =
        if (filled) {
            MaterialTheme.colorScheme.primary
        } else {
            MaterialTheme.colorScheme.surface
        }
    val onContainer =
        if (filled) {
            MaterialTheme.colorScheme.onPrimary
        } else {
            MaterialTheme.colorScheme.onSurface
        }
    Surface(
        color = container,
        contentColor = onContainer,
        shape = shape,
        modifier =
            modifier
                .height(height)
                .clip(shape)
                .then(
                    if (filled) {
                        Modifier
                    } else {
                        Modifier.border(1.dp, MaterialTheme.colorScheme.outline, shape)
                    },
                ).focusRing(shape, MaterialTheme.colorScheme.primary)
                .clickable(role = Role.Button, onClick = onClick),
    ) {
        Box(Modifier.fillMaxWidth().fillMaxHeight(), contentAlignment = Alignment.Center) {
            Row(
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
                content = content,
            )
        }
    }
}

/**
 * Beside Search everything on a TV: a narrow column with the alphabet pad and recent searches under it, so the right
 * side keeps the full height for a compact results grid (Melvin, 2026-12-15; Netflix-style layout).
 */
@Composable
fun TvSearchKeyboard(
    text: String,
    onChange: (String) -> Unit,
    firstKey: FocusRequester,
    recent: List<String>,
    onRecent: (String) -> Unit,
    onForgetRecent: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier
            .width(SearchKeyboardWidth)
            .fillMaxHeight(),
        tonalElevation = 2.dp,
    ) {
        Column(
            Modifier
                .fillMaxHeight()
                .padding(horizontal = 8.dp, vertical = 8.dp),
        ) {
            TvSearchKeyboardPad(
                text = text,
                onChange = onChange,
                firstKey = firstKey,
                modifier = Modifier.fillMaxWidth(),
            )
            if (recent.isNotEmpty()) {
                Text(
                    stringResource(R.string.search_recent),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(start = 2.dp, top = 12.dp, bottom = 4.dp),
                )
                LazyColumn(Modifier.fillMaxWidth().weight(1f)) {
                    items(recent, key = { it }) { words ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = 40.dp)
                                .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
                                .clickable(onClickLabel = stringResource(R.string.search_recent_again)) {
                                    onRecent(words)
                                }.padding(start = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                words,
                                style = MaterialTheme.typography.bodyMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            IconButton(onClick = { onForgetRecent(words) }) {
                                Icon(
                                    Icons.Filled.Close,
                                    contentDescription = stringResource(R.string.search_recent_remove, words),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Opens the host keyboard. Kept here so the modifier does not expose the host's implementation. */
@Composable
internal fun rememberTvKeyboardOpener(
    text: String,
    onChange: (String) -> Unit,
): () -> Unit {
    val keyboard = LocalTvKeyboard.current
    return remember(keyboard, text, onChange) { { keyboard?.show(text, onChange) } }
}

private data class TvKeyboardRequest(
    val text: String,
    val onChange: (String) -> Unit,
)

internal const val TV_KEYBOARD_DONE_TAG = "tv_keyboard_done"
internal const val TV_KEYBOARD_TITLE_TAG = "tv_keyboard_title"
internal const val TV_KEYBOARD_KEY_TAG = "tv_keyboard_key_"

/** Narrow enough that a 960 dp TV still shows several result columns beside it. */
private val SearchKeyboardWidth = 280.dp
private val CompactKeyHeight = 30.dp
private val SearchAlphabetKeyHeight = 32.dp
private val ComfortableKeyHeight = 40.dp
private val CompactKeyShape = RoundedCornerShape(6.dp)

private val KEY_ROWS = listOf("qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890").map { it.map(Char::toString) }

/** a–z then 1–0, six columns — Netflix's search pad shape. */
private val SEARCH_ALPHABET_ROWS =
    "abcdefghijklmnopqrstuvwxyz1234567890"
        .map(Char::toString)
        .chunked(6)
