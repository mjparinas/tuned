package com.tunedplayer.app.ui.settings

import android.content.Intent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import com.tunedplayer.app.R
import com.tunedplayer.app.diagnostics.startActivitySafely
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.rememberStartFocus

/**
 * Settings › Help (opt-in from Updates and advanced › Troubleshooting): a calm How to… list and short answers for
 * common snags, with deep links into Tuned's existing website guides. Never a first-run tour; nothing is sent unless
 * the person uses Report a problem beside this row.
 */
@Composable
fun HelpScreen(onBack: () -> Unit) {
    val start = rememberStartFocus()
    Scaffold(topBar = { BackTopBar(stringResource(R.string.help_title), onBack) }) { padding ->
        SettingsGroups(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(bottom = 16.dp),
        ) {
            CompositionLocalProvider(LocalRowStartFocus provides start.takeIf { it.enabled }) {
                HelpBody()
            }
        }
    }
}

@Composable
private fun HelpBody() {
    Text(
        stringResource(R.string.help_intro),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier =
            Modifier
                .outsideCards()
                .padding(horizontal = if (LocalInCards.current) 32.dp else 16.dp)
                .padding(top = 8.dp, bottom = 4.dp),
    )
    SectionHeader(stringResource(R.string.help_header_howto))
    HelpGuides.howTo.forEach { link -> GuideRow(link) }
    SectionHeader(stringResource(R.string.help_header_snags))
    HelpGuides.snags.forEach { snag -> SnagRow(snag) }
    SectionHeader(stringResource(R.string.help_header_more))
    GuideOpenRow(
        title = stringResource(R.string.help_all_guides),
        summary = stringResource(R.string.help_all_guides_summary),
        url = HelpGuides.ALL_GUIDES,
    )
}

@Composable
private fun GuideRow(link: HelpGuides.GuideLink) {
    GuideOpenRow(
        title = stringResource(link.title),
        summary = stringResource(link.summary),
        url = link.url,
    )
}

@Composable
private fun GuideOpenRow(
    title: String,
    summary: String,
    url: String,
) {
    val context = LocalContext.current
    SettingRow(
        title,
        summary,
        onClick = {
            context.startActivitySafely(Intent(Intent.ACTION_VIEW, url.toUri()), "Help")
        },
        trailing = { Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null) },
    )
}

@Composable
private fun SnagRow(snag: HelpGuides.Snag) {
    val context = LocalContext.current
    var open by rememberSaveable(snag.slug) { mutableStateOf(false) }
    SettingRow(
        stringResource(snag.title),
        stringResource(snag.summary),
        onClick = { open = true },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null) },
    )
    if (open) {
        val title = stringResource(snag.title)
        val answer = stringResource(snag.answer)
        val url = snag.url
        TunedDialog(
            onDismissRequest = { open = false },
            title = { Text(title) },
            text = {
                Column {
                    Text(answer, style = MaterialTheme.typography.bodyMedium)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        stringResource(R.string.help_snag_open_hint),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        context.startActivitySafely(Intent(Intent.ACTION_VIEW, url.toUri()), "Help")
                        open = false
                    },
                ) { Text(stringResource(R.string.help_open_guide)) }
            },
            dismissButton = {
                TextButton(onClick = { open = false }) { Text(stringResource(R.string.cancel)) }
            },
        )
    }
}
