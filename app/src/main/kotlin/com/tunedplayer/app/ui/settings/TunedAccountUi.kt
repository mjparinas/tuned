package com.tunedplayer.app.ui.settings

import android.app.Application
import android.content.Intent
import android.text.format.DateUtils
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.CloudSync
import com.tunedplayer.app.core.TvHandoff
import com.tunedplayer.app.data.CloudSyncRepository
import com.tunedplayer.app.data.ServerFlags
import com.tunedplayer.app.data.TunedAccount
import com.tunedplayer.app.data.TvRelay
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.diagnostics.startActivitySafely
import com.tunedplayer.app.premium.LockedRow
import com.tunedplayer.app.premium.premiumUnlocked
import com.tunedplayer.app.ui.common.DialogMaxWidth
import com.tunedplayer.app.ui.common.DialogWideMaxWidth
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.unbreakable
import com.tunedplayer.app.ui.onboarding.Qr
import com.tunedplayer.app.ui.onboarding.QrModules
import com.tunedplayer.app.work.CloudSyncWorker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext

/**
 * Signing this device in to the Tuned account (docs/decisions/accounts.md): a code from the TV sign-in relay, shown with
 * a QR code of the website's page for it; the person signs in with Google there and the relay hands this device a
 * one-time code, which [TunedAccount.signIn] swaps for its own token. The same on a phone and a TV remote, with no
 * Google sign-in in the app. Shared by Settings and the welcome screen's Restore from your Tuned account.
 *
 * On a phone the person leaves for the browser to sign in, and Android 15 cuts a backgrounded app's network seconds
 * later, so nothing is asked of the server until Tuned is back on screen ([onScreen]).
 */
class AccountSignIn(
    private val scope: CoroutineScope,
    private val relay: TvRelay,
    private val account: TunedAccount,
    /** Returns once Tuned is on screen. */
    private val onScreen: suspend () -> Unit = ::awaitOnScreen,
    /** Signed in: the dialog has closed, and Tuned is on screen. */
    private val onSignedIn: suspend () -> Unit,
) {
    sealed interface State {
        data object Asking : State

        data class Code(
            val code: String,
            val page: String,
            val qr: QrModules,
        ) : State

        data object Failed : State
    }

    private val stateFlow = MutableStateFlow<State?>(null)
    val state: StateFlow<State?> = stateFlow.asStateFlow()
    private var job: Job? = null

    fun start() {
        job?.cancel()
        stateFlow.value = State.Asking
        job =
            scope.launchSafely(TAG, onError = { stateFlow.value = State.Failed }) {
                while (true) {
                    // The relay needs a key for its code; nothing is sealed to it here.
                    val keys = withContext(Dispatchers.Default) { TvHandoff.newKeys() }
                    val code = relay.code(keys.publicKey)
                    if (code == null) {
                        stateFlow.value = State.Failed
                        return@launchSafely
                    }
                    val page = account.signInPage(code.code)
                    stateFlow.value =
                        State.Code(TvHandoff.displayCode(code.code), page, withContext(Dispatchers.Default) { QrModules.of(page) })
                    when (val link = waitForLink(code)) {
                        null -> {
                            continue
                        }

                        "" -> {
                            stateFlow.value = State.Failed
                            return@launchSafely
                        }

                        else -> {
                            onScreen()
                            if (account.signIn(link)) {
                                stateFlow.value = null
                                onScreen()
                                onSignedIn()
                            } else {
                                stateFlow.value = State.Failed
                            }
                            return@launchSafely
                        }
                    }
                }
            }
    }

    /** The one-time code once the website sends it; null when the code ran out (make another), "" when unreachable. */
    private suspend fun waitForLink(code: TvRelay.Code): String? {
        val until = System.currentTimeMillis() + (code.seconds - MARGIN_SECONDS) * 1000L
        var misses = 0
        while (System.currentTimeMillis() < until) {
            delay(POLL_MS)
            onScreen()
            when (val taken = relay.take(code)) {
                is TvRelay.Taken.Linked -> return taken.link

                TvRelay.Taken.Waiting -> misses = 0

                TvRelay.Taken.Unreachable -> if (++misses >= MAX_MISSES) return ""

                // A playlist sent to this code by mistake, or the code gone: start over with a new one.
                TvRelay.Taken.Gone, is TvRelay.Taken.Box -> return null
            }
        }
        return null
    }

    fun close() {
        job?.cancel()
        stateFlow.value = null
    }

    private companion object {
        const val TAG = "AccountSignIn"
        const val POLL_MS = 2_000L
        const val MARGIN_SECONDS = 5
        const val MAX_MISSES = 5
    }
}

private suspend fun awaitOnScreen() {
    ProcessLifecycleOwner
        .get()
        .lifecycle.currentStateFlow
        .first { it.isAtLeast(Lifecycle.State.STARTED) }
}

class TunedAccountViewModel(
    private val app: Application,
) : AndroidViewModel(app) {
    private val sync = app.container.cloudSync
    val signedIn = sync.signedIn
    val email = sync.account.email
    val status = sync.status

    // Signed in: the dialog closes. Premium is asked again so a website purchase can turn on, then the first backup.
    private val accountSignIn = AccountSignIn(viewModelScope, app.container.tvRelay, sync.account) { afterSignIn() }
    val signIn: StateFlow<AccountSignIn.State?> = accountSignIn.state

    fun startSignIn() = accountSignIn.start()

    fun closeSignIn() = accountSignIn.close()

    /** How the last Back up now went, shown under the row for a minute; null before a tap. */
    enum class BackupResult { DONE, FAILED, PAUSED }

    private val backupResultFlow = MutableStateFlow<BackupResult?>(null)
    val backupResult: StateFlow<BackupResult?> = backupResultFlow.asStateFlow()

    /**
     * After sign-in: ask the account for Premium (a website purchase is unknown until then), share the channel list,
     * and back up only when Premium is on.
     */
    private suspend fun afterSignIn() {
        val container = app.container
        withContext(Dispatchers.IO) { container.premium.restore() }
        shareAccountCopies()
        if (canBackUpAccount(container.premium.unlockedNow())) backUpNow()
    }

    /**
     * Backs up straight away rather than through WorkManager, which could wait minutes before starting, so the row can
     * say "Backing up…" and then how it went (Melvin, 2026-11-21: "it doesn't seem like anything is happening"). A
     * save that met another device's at the same moment joins it and saves again; a failure is logged, said under the
     * row, and handed to the background run to try again later.
     */
    fun backUpNow() {
        if (sync.status.value.running) return
        backupResultFlow.value = null
        viewModelScope.launchSafely(TAG, onError = { backupResultFlow.value = BackupResult.FAILED }) {
            if (!canBackUpAccount(app.container.premium.unlockedNow())) return@launchSafely
            if (!ServerFlags.now.value.accountBackup) {
                backupResultFlow.value = BackupResult.PAUSED
                return@launchSafely
            }
            val saved = withContext(Dispatchers.IO) { sync.run() || sync.run() }
            backupResultFlow.value = if (saved) BackupResult.DONE else BackupResult.FAILED
            shareAccountCopies()
            if (!saved) CloudSyncWorker.schedule(app)
            delay(RESULT_SHOWN_MS)
            backupResultFlow.value = null
        }
    }

    /** The website's channel list, as the background run does; nobody waits on it. */
    private fun shareAccountCopies() {
        val container = app.container
        container.appScope.launchSafely(TAG) {
            container.sharedChannels.run()
            container.sharedCatalog.run()
        }
    }

    fun signOut() {
        viewModelScope.launchSafely(TAG) { sync.stop() }
    }

    private companion object {
        const val TAG = "TunedAccountSettings"
        const val RESULT_SHOWN_MS = 60_000L
    }
}

/**
 * Settings › Playlists and account › Tuned account: sign in with a code, see when it last backed up, back up now, sign
 * out. Signing in is never locked, on Play or Fire TV: website Premium arrives only after the account signs in
 * (docs/decisions/accounts.md). Backing up between devices stays Premium (docs/decisions/premium.md).
 */
@Composable
fun TunedAccountRows(vm: TunedAccountViewModel = viewModel()) {
    val signedIn by vm.signedIn.collectAsStateWithLifecycle()
    val email by vm.email.collectAsStateWithLifecycle()
    val status by vm.status.collectAsStateWithLifecycle()
    val signIn by vm.signIn.collectAsStateWithLifecycle()
    val backupResult by vm.backupResult.collectAsStateWithLifecycle()
    SectionHeader(stringResource(R.string.tuned_account))
    when {
        !signedIn -> {
            SettingRow(
                stringResource(R.string.tuned_account_sign_in),
                stringResource(R.string.tuned_account_sign_in_summary),
                onClick = vm::startSignIn,
            )
        }

        else -> {
            // Anyone can sign in, since that's how website Premium arrives; backing up stays Premium.
            if (!canBackUpAccount(premiumUnlocked())) {
                LockedRow(stringResource(R.string.tuned_account_backup_now))
            } else {
                SettingRow(
                    // A failed or offline run turns the row into Try again (Melvin feedback rules).
                    stringResource(
                        if (backupResult == TunedAccountViewModel.BackupResult.FAILED ||
                            (!status.running && status.problem == CloudSyncRepository.Problem.OFFLINE)
                        ) {
                            R.string.tuned_account_try_again
                        } else {
                            R.string.tuned_account_backup_now
                        },
                    ),
                    backupText(status, backupResult),
                    onClick = vm::backUpNow,
                    trailing = if (status.running) ({ RowSpinner() }) else null,
                )
            }
            SettingRow(
                stringResource(R.string.tuned_account_sign_out),
                listOfNotNull(
                    email?.let { stringResource(R.string.tuned_account_signed_in, it) },
                    stringResource(R.string.tuned_account_sign_out_summary),
                ).joinToString(" "),
                onClick = vm::signOut,
            )
        }
    }
    signIn?.let {
        AccountSignInDialog(it, stringResource(R.string.tuned_account_sign_in), onRetry = vm::startSignIn, onClose = vm::closeSignIn)
    }
}

/** Backup in the Tuned account is Premium; signing in is how a website purchase turns Premium on. */
internal fun canBackUpAccount(premiumUnlocked: Boolean): Boolean = premiumUnlocked

/** "Backing up…" while it runs, then how Back up now went, then when it last backed up. */
@Composable
private fun backupText(
    status: CloudSyncRepository.Status,
    result: TunedAccountViewModel.BackupResult?,
): String = when {
    status.running -> stringResource(R.string.tuned_account_backing_up)
    result == TunedAccountViewModel.BackupResult.DONE -> stringResource(R.string.tuned_account_backed_up)
    result == TunedAccountViewModel.BackupResult.FAILED -> stringResource(R.string.tuned_account_backup_failed)
    result == TunedAccountViewModel.BackupResult.PAUSED -> stringResource(R.string.tuned_account_backup_paused)
    else -> statusText(status)
}

@Composable
private fun statusText(status: CloudSyncRepository.Status): String = when {
    status.problem == CloudSyncRepository.Problem.OFFLINE -> {
        stringResource(R.string.tuned_account_offline)
    }

    status.lastSyncAt == 0L -> {
        stringResource(R.string.tuned_account_never)
    }

    CloudSync.justNow(status.lastSyncAt, System.currentTimeMillis()) -> {
        stringResource(R.string.tuned_account_backed_up)
    }

    else -> {
        val context = LocalContext.current
        val time =
            DateUtils.getRelativeDateTimeString(context, status.lastSyncAt, DateUtils.MINUTE_IN_MILLIS, DateUtils.WEEK_IN_MILLIS, 0)
        stringResource(R.string.tuned_account_last, time)
    }
}

/** The code and QR code from [AccountSignIn]. A TV shows the QR code; a phone opens the page itself instead. */
@Composable
internal fun AccountSignInDialog(
    state: AccountSignIn.State,
    title: String,
    onRetry: () -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    // The screen's own mode, not the leanback feature, so a TV-sized window draws it as a TV does.
    val tv = isTelevision()
    TunedDialog(
        onDismissRequest = onClose,
        title = { Text(title) },
        text = {
            when (state) {
                AccountSignIn.State.Asking -> {
                    Text(stringResource(R.string.tuned_account_asking))
                }

                is AccountSignIn.State.Code -> {
                    // Kept whole, so the address isn't split after a dot (Melvin's TV, 2026-11-20).
                    val site = unbreakable(state.page.substringAfter("://").substringBefore('?'))
                    val steps: @Composable () -> Unit = {
                        Column(horizontalAlignment = Alignment.Start) {
                            Text(stringResource(if (tv) R.string.tuned_account_enter_code else R.string.tuned_account_open_or_enter, site))
                            Spacer(Modifier.height(16.dp))
                            SignInCode(state.code)
                            Spacer(Modifier.height(16.dp))
                            Text(stringResource(R.string.tuned_account_waiting), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    if (tv) {
                        // Side by side, so the dialog stays inside a TV's 540 dp with the QR code at a size a phone can scan.
                        Row(horizontalArrangement = Arrangement.spacedBy(24.dp), verticalAlignment = Alignment.CenterVertically) {
                            Qr(state.qr, side = 200.dp)
                            Box(Modifier.weight(1f)) { steps() }
                        }
                    } else {
                        steps()
                    }
                }

                AccountSignIn.State.Failed -> {
                    Text(stringResource(R.string.tuned_account_failed))
                }
            }
        },
        confirmButton = {
            when (state) {
                is AccountSignIn.State.Code -> {
                    if (!tv) {
                        TextButton(onClick = {
                            context.startActivitySafely(Intent(Intent.ACTION_VIEW, state.page.toUri()), "TunedAccountSettings")
                        }) { Text(stringResource(R.string.tuned_account_open_site)) }
                    }
                }

                AccountSignIn.State.Failed -> {
                    TextButton(onClick = onRetry) { Text(stringResource(R.string.tuned_account_try_again)) }
                }

                AccountSignIn.State.Asking -> {}
            }
        },
        dismissButton = { TextButton(onClick = onClose) { Text(stringResource(android.R.string.cancel)) } },
        // Wider on a TV, where the QR code sits beside the steps, so the code keeps to one line at full size.
        maxWidth = if (tv) DialogWideMaxWidth else DialogMaxWidth,
    )
}
