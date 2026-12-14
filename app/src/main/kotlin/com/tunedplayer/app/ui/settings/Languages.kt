package com.tunedplayer.app.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.LanguagePriority
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.focusRing
import java.util.Locale

/** Languages offered for audio and captions. "" means the stream's default. Codes are what streams tag tracks with. */
val languageCodes = listOf("", "en", "fr", "es", "de", "it", "pt", "ar", "hi", "zh", "ja", "ko", "tl", "ru", "tr", "pl", "nl")

@Composable
fun languageName(code: String): String = if (code.isBlank()) {
    stringResource(R.string.language_default)
} else {
    // Read through the configuration, so the names follow a change of the device language.
    val locale = LocalConfiguration.current.locales[0]
    Locale.forLanguageTag(code).getDisplayLanguage(locale).replaceFirstChar { it.titlecase(locale) }
}

/**
 * Settings row for an ordered audio or caption language priority list. First match wins in the player. Empty means
 * stream default / any.
 */
@Composable
fun LanguagePriorityRow(
    title: String,
    languages: List<String>,
    onChange: (List<String>) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    val summary =
        if (languages.isEmpty()) {
            languageName("")
        } else {
            languages.map { languageName(it) }.joinToString()
        }
    SettingRow(title = title, summary = summary, onClick = { open = true })
    if (open) {
        LanguagePriorityDialog(
            title = title,
            languages = languages,
            onChange = onChange,
            onDismiss = { open = false },
        )
    }
}

@Composable
private fun LanguagePriorityDialog(
    title: String,
    languages: List<String>,
    onChange: (List<String>) -> Unit,
    onDismiss: () -> Unit,
) {
    var draft by remember(languages) { mutableStateOf(LanguagePriority.normalize(languages)) }
    var adding by remember { mutableStateOf(false) }
    val available = languageCodes.filter { code -> code !in draft || (code.isEmpty() && draft.none { it.isEmpty() }) }
    TunedDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    stringResource(R.string.language_priority_hint),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 12.dp),
                )
                if (draft.isEmpty()) {
                    Text(
                        languageName(""),
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(vertical = 8.dp),
                    )
                } else {
                    draft.forEachIndexed { i, code ->
                        LanguagePriorityItem(
                            label = languageName(code),
                            canUp = i > 0,
                            canDown = i < draft.lastIndex,
                            onUp = {
                                draft = draft.toMutableList().also { it.add(i - 1, it.removeAt(i)) }
                            },
                            onDown = {
                                draft = draft.toMutableList().also { it.add(i + 1, it.removeAt(i)) }
                            },
                            onRemove = { draft = LanguagePriority.normalize(draft.filterIndexed { index, _ -> index != i }) },
                        )
                    }
                }
                if (adding) {
                    Column(Modifier.padding(top = 8.dp)) {
                        available.forEach { code ->
                            TextButton(
                                onClick = {
                                    draft = LanguagePriority.normalize(draft + code)
                                    adding = false
                                },
                                modifier = Modifier.fillMaxWidth().focusRing(RowFocusShape, MaterialTheme.colorScheme.primary),
                            ) {
                                Text(languageName(code), modifier = Modifier.fillMaxWidth())
                            }
                        }
                    }
                } else if (available.isNotEmpty()) {
                    TextButton(
                        onClick = { adding = true },
                        modifier = Modifier.padding(top = 4.dp).focusRing(RowFocusShape, MaterialTheme.colorScheme.primary),
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.language_priority_add))
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    onChange(LanguagePriority.normalize(draft))
                    onDismiss()
                },
            ) { Text(stringResource(R.string.ok)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}

@Composable
private fun LanguagePriorityItem(
    label: String,
    canUp: Boolean,
    canDown: Boolean,
    onUp: () -> Unit,
    onDown: () -> Unit,
    onRemove: () -> Unit,
) {
    val ring = MaterialTheme.colorScheme.primary
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        IconButton(
            onClick = onUp,
            enabled = canUp,
            modifier = Modifier.focusRing(RowFocusShape, ring),
        ) {
            Icon(Icons.Filled.KeyboardArrowUp, contentDescription = stringResource(R.string.language_priority_up))
        }
        IconButton(
            onClick = onDown,
            enabled = canDown,
            modifier = Modifier.focusRing(RowFocusShape, ring),
        ) {
            Icon(Icons.Filled.KeyboardArrowDown, contentDescription = stringResource(R.string.language_priority_down))
        }
        IconButton(
            onClick = onRemove,
            modifier = Modifier.focusRing(RowFocusShape, ring),
        ) {
            Icon(Icons.Filled.Close, contentDescription = stringResource(R.string.language_priority_remove))
        }
    }
}
