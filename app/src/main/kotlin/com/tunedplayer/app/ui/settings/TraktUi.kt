package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.runtime.Composable
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Trakt
import com.tunedplayer.app.data.OAuthTokenStore
import com.tunedplayer.app.data.TraktAccount

class TraktViewModel(
    app: Application,
) : ScrobblerViewModel<OAuthTokenStore.Session, TraktAccount.DeviceCode>(
        app = app,
        historyImport = app.container.traktImport,
        tag = "TraktSettings",
    ) {
    private val account = app.container.trakt
    override val available = account.available
    override val session = account.session
    override val scrobble = account.scrobbleOn

    override fun username(session: OAuthTokenStore.Session): String? = session.username

    override suspend fun requestCode(): TraktAccount.DeviceCode? = account.requestCode()

    override fun promptFor(code: TraktAccount.DeviceCode): DeviceCodePrompt = DeviceCodePrompt(code.userCode, code.verificationUrl)

    override suspend fun awaitSignIn(code: TraktAccount.DeviceCode): DeviceCodeResult = when (account.awaitSignIn(code)) {
        Trakt.Poll.SIGNED_IN -> DeviceCodeResult.SIGNED_IN
        Trakt.Poll.EXPIRED -> DeviceCodeResult.EXPIRED
        Trakt.Poll.DENIED -> DeviceCodeResult.DENIED
        else -> DeviceCodeResult.FAILED
    }

    override suspend fun performSignOut() = account.signOut()

    override fun setScrobble(on: Boolean) = account.setScrobble(on)
}

private val TRAKT_TEXTS =
    ScrobblerTexts(
        section = R.string.trakt,
        signInSummary = R.string.trakt_sign_in_summary,
        unnamed = R.string.trakt_account_unnamed,
        signedIn = R.string.trakt_signed_in,
        signOut = R.string.trakt_sign_out,
        scrobble = R.string.trakt_scrobble,
        scrobbleSummary = R.string.trakt_scrobble_summary,
        importTexts = TRAKT_IMPORT_TEXTS,
        dialog =
            DeviceCodeSignInTexts(
                title = R.string.trakt_sign_in,
                asking = R.string.trakt_asking,
                enterCode = R.string.trakt_enter_code,
                waiting = R.string.trakt_waiting,
                done = R.string.trakt_done,
                expired = R.string.trakt_expired,
                denied = R.string.trakt_denied,
                failed = R.string.trakt_failed,
                openSite = R.string.trakt_open_site,
                tryAgain = R.string.trakt_try_again,
            ),
    )

/**
 * Settings › Trakt (from the app audit, item 14): sign in with a code, see the account, choose whether films and
 * episodes are scrobbled, import Trakt's watched history into Tuned's, sign out. Hidden in builds without Trakt's app
 * keys.
 */
@Composable
fun TraktRows(vm: TraktViewModel = viewModel()) = ScrobblerRows(vm, TRAKT_TEXTS)
