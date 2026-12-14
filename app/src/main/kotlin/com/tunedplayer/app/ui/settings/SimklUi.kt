package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.runtime.Composable
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Simkl
import com.tunedplayer.app.data.OAuthTokenStore
import com.tunedplayer.app.data.SimklAccount

class SimklViewModel(
    app: Application,
) : ScrobblerViewModel<OAuthTokenStore.Session, SimklAccount.DeviceCode>(
        app = app,
        historyImport = app.container.simklImport,
        tag = "SimklSettings",
    ) {
    private val account = app.container.simkl
    override val available = account.available
    override val session = account.session
    override val scrobble = account.scrobbleOn

    override fun username(session: OAuthTokenStore.Session): String? = session.username

    override suspend fun requestCode(): SimklAccount.DeviceCode? = account.requestCode()

    override fun promptFor(code: SimklAccount.DeviceCode): DeviceCodePrompt = DeviceCodePrompt(code.userCode, code.verificationUrl)

    override suspend fun awaitSignIn(code: SimklAccount.DeviceCode): DeviceCodeResult = when (account.awaitSignIn(code)) {
        Simkl.Poll.SIGNED_IN -> DeviceCodeResult.SIGNED_IN
        Simkl.Poll.EXPIRED -> DeviceCodeResult.EXPIRED
        else -> DeviceCodeResult.FAILED
    }

    override suspend fun performSignOut() = account.signOut()

    override fun setScrobble(on: Boolean) = account.setScrobble(on)
}

private val SIMKL_TEXTS =
    ScrobblerTexts(
        section = R.string.simkl,
        signInSummary = R.string.simkl_sign_in_summary,
        unnamed = R.string.simkl_account_unnamed,
        signedIn = R.string.simkl_signed_in,
        signOut = R.string.simkl_sign_out,
        scrobble = R.string.simkl_scrobble,
        scrobbleSummary = R.string.simkl_scrobble_summary,
        importTexts = SIMKL_IMPORT_TEXTS,
        dialog =
            DeviceCodeSignInTexts(
                title = R.string.simkl_sign_in,
                asking = R.string.simkl_asking,
                enterCode = R.string.simkl_enter_code,
                waiting = R.string.simkl_waiting,
                done = R.string.simkl_done,
                expired = R.string.simkl_expired,
                failed = R.string.simkl_failed,
                openSite = R.string.simkl_open_site,
                tryAgain = R.string.simkl_try_again,
            ),
    )

/**
 * Settings › Simkl: sign in with a code, see the account, choose whether films and episodes are scrobbled, import
 * Simkl's watched history into Tuned's, sign out. Hidden in builds without Simkl's app key.
 */
@Composable
fun SimklRows(vm: SimklViewModel = viewModel()) = ScrobblerRows(vm, SIMKL_TEXTS)
