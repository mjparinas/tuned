package com.tunedplayer.app.ui.onboarding

import com.tunedplayer.app.ui.settings.canBackUpAccount
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class RestoreFromAccountTest {
    @Test
    fun backupStaysPremium() {
        // Website Premium is unknown until the Tuned account signs in, so sign-in itself is never locked.
        assertFalse(canBackUpAccount(premiumUnlocked = false))
        assertTrue(canBackUpAccount(premiumUnlocked = true))
    }
}
