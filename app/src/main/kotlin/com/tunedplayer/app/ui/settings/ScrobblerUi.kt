package com.tunedplayer.app.ui.settings

import android.app.Application
import android.content.Intent
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.tunedplayer.app.data.WatchedHistoryImport
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.diagnostics.startActivitySafely
import com.tunedplayer.app.premium.LockedRow
import com.tunedplayer.app.premium.premiumUnlocked
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.unbreakable
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** A device code shown during sign-in: the short code to type and the page to open. */
data class DeviceCodePrompt(
    val userCode: String,
    val verificationUrl: String,
)

/** Outcome of polling a device-code sign-in flow. */
enum class DeviceCodeResult {
    SIGNED_IN,
    EXPIRED,
    DENIED,
    FAILED,
}

/** Signing in with a device code: asking the server, showing the code, then how it ended. */
sealed interface DeviceCodeSignIn {
    data object Asking : DeviceCodeSignIn

    data class Code(
        val code: DeviceCodePrompt,
    ) : DeviceCodeSignIn

    data class Ended(
        val result: DeviceCodeResult,
    ) : DeviceCodeSignIn
}

/**
 * Shared ViewModel for scrobbler accounts (Trakt, Simkl): device-code sign-in, scrobble toggle, watched-history
 * import, and sign-out.
 */
abstract class ScrobblerViewModel<S, C>(
    app: Application,
    private val historyImport: WatchedHistoryImport,
    internal val tag: String,
) : AndroidViewModel(app) {
    abstract val available: Boolean
    abstract val session: StateFlow<S?>
    abstract val scrobble: StateFlow<Boolean>
    val importProgress = historyImport.progress

    private val signInFlow = MutableStateFlow<DeviceCodeSignIn?>(null)
    val signIn: StateFlow<DeviceCodeSignIn?> = signInFlow.asStateFlow()
    private var job: Job? = null
    private var importJob: Job? = null

    internal abstract fun username(session: S): String?

    protected abstract suspend fun requestCode(): C?

    protected abstract fun promptFor(code: C): DeviceCodePrompt

    protected abstract suspend fun awaitSignIn(code: C): DeviceCodeResult

    protected abstract suspend fun performSignOut()

    abstract fun setScrobble(on: Boolean)

    fun startSignIn() {
        job?.cancel()
        signInFlow.value = DeviceCodeSignIn.Asking
        job =
            viewModelScope.launchSafely(tag, onError = { signInFlow.value = DeviceCodeSignIn.Ended(DeviceCodeResult.FAILED) }) {
                val code = requestCode()
                if (code == null) {
                    signInFlow.value = DeviceCodeSignIn.Ended(DeviceCodeResult.FAILED)
                    return@launchSafely
                }
                signInFlow.value = DeviceCodeSignIn.Code(promptFor(code))
                signInFlow.value = DeviceCodeSignIn.Ended(awaitSignIn(code))
            }
    }

    fun closeSignIn() {
        job?.cancel()
        signInFlow.value = null
    }

    fun signOut() {
        viewModelScope.launchSafely(tag) { performSignOut() }
    }

    fun importHistory() {
        if (importJob?.isActive == true) return
        importJob =
            viewModelScope.launchSafely(tag, onError = { /* progress already Failed or cleared */ }) {
                historyImport.run()
                // Leave Done or Failed on the row for a moment, then idle again (like Back up now).
                delay(RESULT_SHOWN_MS)
                historyImport.clearResult()
            }
    }

    private companion object {
        const val RESULT_SHOWN_MS = 60_000L
    }
}

/** Strings for [DeviceCodeSignInDialog] so Trakt and Simkl share the dialog. */
data class DeviceCodeSignInTexts(
    @param:StringRes val title: Int,
    @param:StringRes val asking: Int,
    @param:StringRes val enterCode: Int,
    @param:StringRes val waiting: Int,
    @param:StringRes val done: Int,
    @param:StringRes val expired: Int,
    @param:StringRes val failed: Int,
    @param:StringRes val openSite: Int,
    @param:StringRes val tryAgain: Int,
    @param:StringRes val denied: Int = failed,
)

/** Strings for [ScrobblerRows] so Trakt and Simkl share the settings section. */
data class ScrobblerTexts(
    @param:StringRes val section: Int,
    @param:StringRes val signInSummary: Int,
    @param:StringRes val unnamed: Int,
    @param:StringRes val signedIn: Int,
    @param:StringRes val signOut: Int,
    @param:StringRes val scrobble: Int,
    @param:StringRes val scrobbleSummary: Int,
    val importTexts: HistoryImportTexts,
    val dialog: DeviceCodeSignInTexts,
)

/**
 * Shared Settings section for a scrobbler service: sign in with a code (behind Premium), see the account, toggle
 * scrobbling, import watched history, and sign out. Hidden in builds without the service's app key.
 */
@Composable
fun <S, C> ScrobblerRows(
    vm: ScrobblerViewModel<S, C>,
    texts: ScrobblerTexts,
) {
    if (!vm.available) return
    val session by vm.session.collectAsStateWithLifecycle()
    val scrobble by vm.scrobble.collectAsStateWithLifecycle()
    val signIn by vm.signIn.collectAsStateWithLifecycle()
    val importProgress by vm.importProgress.collectAsStateWithLifecycle()
    SectionHeader(stringResource(texts.section))
    val signedIn = session
    if (signedIn == null) {
        // Scrobblers are Premium (docs/decisions/premium.md).
        if (premiumUnlocked()) {
            SettingRow(
                stringResource(texts.dialog.title),
                stringResource(texts.signInSummary),
                onClick = vm::startSignIn,
            )
        } else {
            LockedRow(stringResource(texts.dialog.title))
        }
    } else {
        val name = vm.username(signedIn) ?: stringResource(texts.unnamed)
        SettingRow(stringResource(texts.signedIn, name), stringResource(texts.signOut), onClick = vm::signOut)
        SwitchRow(stringResource(texts.scrobble), scrobble, stringResource(texts.scrobbleSummary), vm::setScrobble)
        HistoryImportRow(importProgress, texts.importTexts, onImport = vm::importHistory)
    }
    signIn?.let {
        DeviceCodeSignInDialog(
            state = it,
            texts = texts.dialog,
            logTag = vm.tag,
            onRetry = vm::startSignIn,
            onClose = vm::closeSignIn,
        )
    }
}

@Composable
fun DeviceCodeSignInDialog(
    state: DeviceCodeSignIn,
    texts: DeviceCodeSignInTexts,
    logTag: String,
    onRetry: () -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    val ended = state as? DeviceCodeSignIn.Ended
    TunedDialog(
        onDismissRequest = onClose,
        title = { Text(stringResource(texts.title)) },
        text = {
            when (state) {
                DeviceCodeSignIn.Asking -> {
                    Text(stringResource(texts.asking))
                }

                is DeviceCodeSignIn.Code -> {
                    Column {
                        Text(stringResource(texts.enterCode, unbreakable(state.code.verificationUrl.removePrefix("https://"))))
                        Spacer(Modifier.height(16.dp))
                        SignInCode(state.code.userCode)
                        Spacer(Modifier.height(16.dp))
                        Text(stringResource(texts.waiting), style = MaterialTheme.typography.bodySmall)
                    }
                }

                is DeviceCodeSignIn.Ended -> {
                    Text(
                        stringResource(
                            when (state.result) {
                                DeviceCodeResult.SIGNED_IN -> texts.done
                                DeviceCodeResult.EXPIRED -> texts.expired
                                DeviceCodeResult.DENIED -> texts.denied
                                DeviceCodeResult.FAILED -> texts.failed
                            },
                        ),
                    )
                }
            }
        },
        confirmButton = {
            when {
                state is DeviceCodeSignIn.Code -> {
                    TextButton(onClick = {
                        context.startActivitySafely(Intent(Intent.ACTION_VIEW, state.code.verificationUrl.toUri()), logTag)
                    }) { Text(stringResource(texts.openSite)) }
                }

                ended != null && ended.result != DeviceCodeResult.SIGNED_IN -> {
                    TextButton(onClick = onRetry) { Text(stringResource(texts.tryAgain)) }
                }

                else -> {
                    TextButton(onClick = onClose) { Text(stringResource(android.R.string.ok)) }
                }
            }
        },
        dismissButton = {
            if (ended?.result != DeviceCodeResult.SIGNED_IN) {
                TextButton(onClick = onClose) { Text(stringResource(android.R.string.cancel)) }
            }
        },
    )
}
