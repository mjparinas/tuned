package com.tunedplayer.app.ui.onboarding

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class RestoreFromAccountTest {
    @Test
    fun fireTvCanSignInBeforeItKnowsAboutPremium() {
        assertTrue(canStartRestore(soldInApp = false) { error("Unexpected purchase prompt") })
    }

    @Test
    fun storePurchaseStillGatesRestore() {
        assertFalse(canStartRestore(soldInApp = true) { false })
        assertTrue(canStartRestore(soldInApp = true) { true })
    }
}
