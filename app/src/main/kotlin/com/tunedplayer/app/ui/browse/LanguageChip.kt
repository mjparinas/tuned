package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.paging.LoadState
import androidx.paging.compose.LazyPagingItems
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.RegionLanguages
import com.tunedplayer.app.data.db.QuickLists
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.ui.settings.languageName

/**
 * Movies' and Shows' language chip: first-class beside Sort. One language at a time from the tags already on each
 * title ([RegionLanguages]), sticky per profile like the other browse filters. Hidden when the playlist has only one
 * language (or none).
 */
@Composable
internal fun LanguageChip(
    vm: BrowseViewModel,
    kind: ContentKind,
) {
    val chosen by vm.titleLanguage(kind).collectAsStateWithLifecycle()
    val regions by vm.titleRegions(kind).collectAsStateWithLifecycle()
    val languages = remember(regions) { RegionLanguages.group(regions.map { it.region }) }
    if (languages.size <= 1 && chosen == null) return
    var open by rememberSaveable { mutableStateOf(false) }
    val clearLabel = stringResource(R.string.live_filters_clear)
    val clear = { vm.titleLanguage(kind).value = null }
    val label =
        chosen?.let { languageName(it.code) } ?: stringResource(R.string.live_filters_language)
    val a11y = stringResource(R.string.title_language_chip_a11y, label)
    FilterChip(
        selected = chosen != null,
        onClick = { open = true },
        leadingIcon = { Icon(Icons.Filled.Translate, contentDescription = null, modifier = Modifier.size(16.dp)) },
        label = { Text(label) },
        modifier =
            Modifier
                .semantics { contentDescription = a11y }
                .then(
                    if (chosen == null) {
                        Modifier
                    } else {
                        Modifier.semantics {
                            customActions =
                                listOf(
                                    CustomAccessibilityAction(clearLabel) {
                                        clear()
                                        true
                                    },
                                )
                        }
                    },
                ),
        trailingIcon =
            if (chosen == null) {
                null
            } else {
                { Icon(Icons.Filled.Close, contentDescription = clearLabel, modifier = Modifier.size(18.dp).clickable(onClick = clear)) }
            },
    )
    if (open) {
        TitleLanguageSheet(kind, chosen, languages, onPick = { vm.titleLanguage(kind).value = it }, onClose = { open = false })
    }
}

/** Keys [TITLE_LANG] / [TITLE_LANG_S] read: the language's tags, or `any` when nothing is chosen. */
internal fun titleLanguageKeys(language: LivePlace.Language?): List<String> =
    language?.tags?.takeIf { it.isNotEmpty() } ?: listOf(QuickLists.ANY_LANG)

@Composable
private fun TitleLanguageSheet(
    kind: ContentKind,
    chosen: LivePlace.Language?,
    languages: List<Pair<String, List<String>>>,
    onPick: (LivePlace.Language?) -> Unit,
    onClose: () -> Unit,
) {
    val title =
        stringResource(
            if (kind == ContentKind.MOVIE) R.string.title_language_movies else R.string.title_language_shows,
        )
    // On a TV the remote shows where it is with an outline on each chip, and starts on the first language.
    val ring = Modifier.focusRing(MaterialTheme.shapes.small, MaterialTheme.colorScheme.primary)
    val start = rememberStartFocus()
    TunedSheet(onDismissRequest = onClose) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f).semantics { heading() })
                if (chosen != null) {
                    TextButton(onClick = {
                        onPick(null)
                        onClose()
                    }) { Text(stringResource(R.string.live_filters_clear)) }
                }
                TextButton(onClick = onClose) {
                    Text(stringResource(R.string.live_filters_done))
                }
            }
            LazyColumn(
                contentPadding = PaddingValues(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                item(key = "languages") {
                    Text(
                        stringResource(R.string.live_filters_language),
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp, bottom = 4.dp).semantics { heading() },
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        languages.forEachIndexed { i, (code, tags) ->
                            val on = chosen?.code == code
                            FilterChip(
                                modifier = if (i == 0) Modifier.startFocus(start).then(ring) else ring,
                                selected = on,
                                onClick = {
                                    onPick(if (on) null else LivePlace.Language(code, tags))
                                    onClose()
                                },
                                label = { Text(languageName(code)) },
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * A language chip that leaves Movies or Shows empty isn't a dead end: the list says so and offers to clear it. A search
 * that finds nothing is [NoMatches]'s, so this shows only without one.
 */
@Composable
internal fun NoLanguageMatches(
    items: LazyPagingItems<*>,
    vm: BrowseViewModel,
    kind: ContentKind,
) {
    val language by vm.titleLanguage(kind).collectAsStateWithLifecycle()
    val search by vm.search(kind).collectAsStateWithLifecycle()
    val empty = items.itemCount == 0 && items.loadState.refresh is LoadState.NotLoading
    if (!empty || language == null || search.isNotBlank()) return
    Column(
        Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            stringResource(R.string.title_language_none),
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(16.dp))
        FilledTonalButton(onClick = { vm.titleLanguage(kind).value = null }) {
            Text(stringResource(R.string.live_filters_clear))
        }
    }
}
